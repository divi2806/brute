import { NextResponse } from "next/server";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { prisma } from "@/lib/db";
import { devnetConnection, requireDevnet } from "@/lib/server-rpc";
import { MICRO } from "@/lib/utils";

export const runtime = "nodejs";

async function reserveClaim(owner: string) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(24491364)`;
    const now = new Date();
    const latest = await tx.faucetClaim.findUnique({ where: { owner } });
    if (latest && now.getTime() - latest.claimedAt.getTime() < 86_400_000) return false;
    const recent = await tx.faucetClaim.count({ where: { claimedAt: { gt: new Date(now.getTime() - 3_600_000) } } });
    if (recent >= 30) return false;
    await tx.faucetClaim.upsert({ where: { owner }, create: { owner, claimedAt: now }, update: { claimedAt: now } });
    return true;
  });
}

export async function POST(request: Request) {
  const secret = process.env.BRUTE_FAUCET_AUTHORITY;
  const mintAddress = process.env.NEXT_PUBLIC_BRUTE_MINT;
  if (!secret || !mintAddress) return NextResponse.json({ error: "Devnet faucet unavailable." }, { status: 503 });
  const body = await request.json().catch(() => null);
  let owner: PublicKey;
  try {
    owner = new PublicKey(body?.address);
    if (!PublicKey.isOnCurve(owner.toBytes())) throw new Error();
  } catch {
    return NextResponse.json({ error: "Enter a valid wallet address." }, { status: 400 });
  }
  try {
    const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
    const mint = new PublicKey(mintAddress);
    const connection = devnetConnection();
    await requireDevnet(connection);
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, owner, mint),
      createMintToInstruction(mint, ata, payer.publicKey, 10_000 * MICRO),
    );
    if (!await reserveClaim(owner.toBase58())) return NextResponse.json({ error: "Faucet limit reached. Try again later." }, { status: 429 });
    const signature = await sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" });
    return NextResponse.json({ signature });
  } catch {
    return NextResponse.json({ error: "Faucet unavailable. Check your wallet before retrying." }, { status: 503 });
  }
}
