import { Connection, PublicKey } from "@solana/web3.js";
import idl from "./brute-idl.json";

export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export function devnetConnection() {
  const endpoint = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
  return new Connection(endpoint, {
    commitment: "finalized",
    disableRetryOnRateLimit: true,
    fetch: (url, init) => fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(6000) }),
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
