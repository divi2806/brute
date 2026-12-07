import { setTimeout as sleep } from "node:timers/promises";
import { Transaction } from "@solana/web3.js";
import { Wallet } from "@coral-xyz/anchor";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";
import { FEEDS, MARKETS } from "../src/lib/feeds";
import { fetchMarketSnapshot } from "../src/lib/market-snapshot";
import { freshUpdateBatches } from "../src/lib/oracle-updates";
import { devnetConnection, requireDevnet } from "../src/lib/server-rpc";
import { workerSigner } from "./worker-signer";

async function recoverOracleRent(receiver: PythSolanaReceiver) {
  const accounts = await receiver.findOwnedEncodedVaaAccounts();
  for (const address of accounts) {
    const { instruction } = await receiver.buildCloseEncodedVaaInstruction(address);
    await receiver.provider.sendAndConfirm(new Transaction().add(instruction), [], { commitment: "confirmed" });
  }
}

async function signedUpdates(ids: string[], denied: Map<string, number>, signal: AbortSignal): Promise<string[]> {
  const host = process.env.PYTH_HERMES_URL || "https://pyth.dourolabs.app/hermes";
  const url = new URL(host.replace(/\/$/, "") + "/v2/updates/price/latest");
  for (const id of ids) url.searchParams.append("ids[]", id);
  url.searchParams.set("encoding", "base64");
  url.searchParams.set("parsed", "false");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + process.env.PYTH_API_KEY },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (response.status === 403) {
    if (ids.length === 1) {
      denied.set(ids[0], Date.now() + 15 * 60_000);
      console.warn("Hermes denied feed", ids[0]);
      return [];
    }
    const middle = Math.ceil(ids.length / 2);
    const left = await signedUpdates(ids.slice(0, middle), denied, signal);
    const right = await signedUpdates(ids.slice(middle), denied, signal);
    return left.concat(right);
  }
  if (!response.ok) throw new Error("Hermes HTTP " + response.status);
  const { binary } = await response.json();
  if (binary?.encoding !== "base64" || !Array.isArray(binary.data) || !binary.data.length)
    throw new Error("Hermes returned no signed updates");
  return binary.data;
}

async function refresh(receiver: PythSolanaReceiver, denied: Map<string, number>, signal: AbortSignal) {
  const { interest } = await fetchMarketSnapshot(receiver.connection);
  const now = Date.now() / 1000;
  const due = new Map<string, number>();
  for (const market of MARKETS) {
    const id = FEEDS[market.feedKey].slice(2);
    if ((denied.get(id) ?? 0) > Date.now()) continue;
    const state = interest[market.key];
    const last = state?.oracle?.publishTime ?? 0;
    if (state && now - last >= 30 && ((state.active && !state.paused) || state.long + state.short > 0))
      due.set(id, last);
  }
  if (!due.size) return;
  const payloads = await signedUpdates([...due.keys()], denied, signal);
  const batches = freshUpdateBatches(payloads, due, Date.now() / 1000);
  for (const batch of batches) {
    if (signal.aborted) return;
    const balance = await receiver.connection.getBalance(receiver.wallet.publicKey, "confirmed");
    if (balance < 15_000_000) throw new Error("Keeper needs devnet SOL for oracle rent and fees");
    const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
    await builder.addUpdatePriceFeed([batch], 0);
    const transactions = await builder.buildVersionedTransactions({});
    try {
      const signatures = await receiver.provider.sendAll(transactions, { commitment: "confirmed", preflightCommitment: "confirmed" });
      console.log("Updated devnet Pyth accounts", signatures.at(-1));
    } catch (error) {
      await recoverOracleRent(receiver);
      throw error;
    }
  }
}

export async function refreshOracles(signal: AbortSignal) {
  const connection = devnetConnection();
  const denied = new Map<string, number>();
  let verifiedDevnet = false;
  const receiver = new PythSolanaReceiver({ connection, wallet: new Wallet(workerSigner()) });
  while (!signal.aborted) {
    let interval = 15_000;
    try {
      if (!verifiedDevnet) {
        await requireDevnet(connection);
        verifiedDevnet = true;
        await recoverOracleRent(receiver);
      }
      await refresh(receiver, denied, signal);
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : "Unknown error";
      console.warn("Oracle refresh failed:", message.replace(/https?:\/\/\S+/g, "[endpoint]"));
      interval = 30_000;
    }
    await sleep(interval, undefined, { signal }).catch(() => {});
  }
}
