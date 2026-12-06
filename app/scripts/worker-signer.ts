import { Keypair } from "@solana/web3.js";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function workerSigner() {
  const path = process.env.KEEPER_KEYPAIR_PATH ?? "~/keypair.json";
  const file = path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  const secret = process.env.KEEPER_PRIVATE_KEY ?? readFileSync(file, "utf8");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
}
