import { BorshCoder, type Idl } from "@coral-xyz/anchor";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import idl from "@/lib/brute-idl.json";
import { deployedProgramId, devnetConnection, requireDevnet } from "@/lib/server-rpc";

import { healthyWorker } from "@/lib/worker-status";

export const dynamic = "force-dynamic";

async function protocolReady() {
  const connection = devnetConnection();
  const program = deployedProgramId();
  const mint = new PublicKey(process.env.NEXT_PUBLIC_BRUTE_MINT ?? "");
  const protocol = PublicKey.findProgramAddressSync([Buffer.from("protocol")], program)[0];
  const [, [executable, account, token]] = await Promise.all([
    requireDevnet(connection),
    connection.getMultipleAccountsInfo([program, protocol, mint]),
  ]);
  if (!executable?.executable || !account?.owner.equals(program) || !token?.owner.equals(TOKEN_PROGRAM_ID)) return false;
  const config = new BorshCoder(idl as Idl).accounts.decode("Protocol", account.data);
  return config.collateral_mint.equals(mint) && !config.paused;
}

async function indexReady() {
  const [progress] = await prisma.$transaction([
    prisma.indexerProgress.findUnique({ where: { programId: deployedProgramId().toBase58() } }),
    prisma.tradeEvent.findFirst({ select: { signature: true } }),
    prisma.triggerOrder.findFirst({ select: { id: true } }),
  ]);
  return Boolean(progress && Date.now() - progress.checkedAt.getTime() <= 600_000);
}

export async function GET() {
  const triggersEnabled = process.env.BRUTE_TRIGGER_ORDERS_ENABLED === "true";
  const [protocol, indexer, liquidator, keeper] = await Promise.all([
    protocolReady().catch(() => false),
    indexReady().catch(() => false),
    healthyWorker("liquidator").catch(() => false),
    triggersEnabled ? healthyWorker("keeper").catch(() => false) : Promise.resolve(null),
  ]);
  const ok = protocol && indexer && liquidator && keeper !== false;
  return NextResponse.json({ ok, cluster: "devnet", protocol, indexer, liquidator, keeper }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
