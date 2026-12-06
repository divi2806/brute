import { AnchorError, Wallet } from "@coral-xyz/anchor";
import { SystemProgram } from "@solana/web3.js";
import { getProgram, getPythPriceFeedAccount, pdas } from "../src/lib/brute-client";
import { devnetConnection, deployedProgramId, requireDevnet } from "../src/lib/server-rpc";
import { MARKETS } from "../src/lib/feeds";
import { workerSigner } from "./worker-signer";

async function main() {
  const connection = devnetConnection();
  await requireDevnet(connection);
  deployedProgramId();
  const wallet = new Wallet(workerSigner());
  const program = getProgram(connection, wallet);
  const keeper = wallet.publicKey;
  const keeperUser = pdas.user(keeper);
  const positions = await (program.account as any).position.all();
  if (positions.length && !await connection.getAccountInfo(keeperUser)) {
    await program.methods.createUserAccount().accounts({ user: keeper, userAccount: keeperUser, systemProgram: SystemProgram.programId }).rpc();
  }
  const markets = new Map(MARKETS.map(market => [pdas.market(market).toBase58(), market]));
  let failures = 0;
  for (const { publicKey, account } of positions) {
    const market = markets.get(account.market.toBase58());
    if (!market) {
      failures++;
      continue;
    }
    try {
      const signature = await program.methods.liquidate().accounts({
        keeper, protocol: pdas.protocol(), market: account.market, position: publicKey,
        liquidatedUserAccount: pdas.user(account.owner), keeperUser, priceUpdate: getPythPriceFeedAccount(market.feedKey),
      }).rpc();
      console.log(`Liquidated ${publicKey.toBase58()} in ${signature}`);
    } catch (error) {
      if (error instanceof AnchorError && error.error.errorCode.code === "NotLiquidatable") continue;
      failures++;
      console.warn(`Could not evaluate ${publicKey.toBase58()}.`);
    }
  }
  if (failures) throw new Error(`${failures} liquidation checks failed.`);
  console.log(`Checked ${positions.length} positions.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, "[RPC]") : "Liquidation worker failed.");
  process.exitCode = 1;
});
