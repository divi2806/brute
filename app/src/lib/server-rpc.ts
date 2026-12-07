import { Connection, PublicKey } from "@solana/web3.js";
import idl from "./brute-idl.json";

export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export function devnetConnection({ retryRateLimits = false } = {}) {
  const endpoint = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  return new Connection(endpoint, {
    commitment: "finalized",
    disableRetryOnRateLimit: true,
    fetch: async (url, init) => {
      const request = () => fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(6000) });
      const response = await request();
      if (!retryRateLimits || response.status !== 429) return response;
      const seconds = Number(response.headers.get("retry-after") ?? 10);
      if (!Number.isFinite(seconds) || seconds > 60) return response;
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, Math.max(1, seconds) * 1000));
      return request();
    },
  });
}

export function deployedProgramId() {
  const address = process.env.NEXT_PUBLIC_BRUTE_PROGRAM_ID ?? idl.address;
  if (address !== idl.address) throw new Error("Configured program differs from the Brute IDL.");
  return new PublicKey(address);
}

export async function requireDevnet(connection: Connection) {
  if (await connection.getGenesisHash() !== DEVNET_GENESIS) throw new Error("Expected Solana devnet.");
}
