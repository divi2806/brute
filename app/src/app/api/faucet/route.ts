import { NextResponse } from "next/server";
import { utils } from "@coral-xyz/anchor";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync, unpackAccount } from "@solana/spl-token";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { devnetConnection, requireDevnet } from "@/lib/server-rpc";
import { MICRO } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const day = 86_400_000;
const hour = 3_600_000;
const amount = 10_000;

function walletAddress(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const key = new PublicKey(value);
    return PublicKey.isOnCurve(key.toBytes()) ? key : null;
  } catch {
    return null;
  }
}

async function reconcile(connection: Connection, owner: string) {
  const row = await prisma.faucetClaim.findUnique({ where: { owner } });
  if (!row?.signature || row.lastValidBlockHeight == null) return;
  const where = { owner, signature: row.signature, lastValidBlockHeight: row.lastValidBlockHeight };
  const height = await connection.getBlockHeight("finalized");
  const { value: [status] } = await connection.getSignatureStatuses([row.signature], { searchTransactionHistory: true });
  if (status?.confirmationStatus === "finalized" || status?.confirmationStatus === "confirmed") {
    if (!status.err) {
      await prisma.faucetClaim.updateMany({ where, data: { lastValidBlockHeight: null } });
      return;
    }
  } else if (status || height <= row.lastValidBlockHeight) {
    return;
  }
  await prisma.faucetClaim.updateMany({ where, data: { claimedAt: new Date(0), signature: null, lastValidBlockHeight: null } });
}

async function claimLimit(db: Pick<Prisma.TransactionClient, "faucetClaim">, owner: string, now: number) {
  const claim = await db.faucetClaim.findUnique({ where: { owner } });
  if (claim?.lastValidBlockHeight != null) return { reason: "pending", retryAt: now + 10000 };
  if (claim && +claim.claimedAt + day > now) return { reason: "wallet", retryAt: +claim.claimedAt + day };
  const oldest = await db.faucetClaim.findFirst({ where: { claimedAt: { gt: new Date(now - hour) } }, orderBy: { claimedAt: "desc" }, skip: 29 });
  return oldest ? { reason: "capacity", retryAt: +oldest.claimedAt + hour } : null;
}

export async function GET(request: Request) {
  const owner = walletAddress(new URL(request.url).searchParams.get("address"));
  if (!owner) return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  try {
    const connection = devnetConnection();
    const mint = new PublicKey(process.env.NEXT_PUBLIC_BRUTE_MINT!);
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const address = owner.toBase58();
    const [token] = await Promise.all([connection.getAccountInfo(ata, "confirmed"), reconcile(connection, address)]);
    const limit = await claimLimit(prisma, address, Date.now());
    return NextResponse.json({ amount, walletBalance: token ? Number(unpackAccount(ata, token).amount) / MICRO : 0, ...limit });
  } catch {
    return NextResponse.json({ error: "Could not check the faucet or wallet balance." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const secret = process.env.BRUTE_FAUCET_AUTHORITY;
  const mintAddress = process.env.NEXT_PUBLIC_BRUTE_MINT;
  if (!secret || !mintAddress) return NextResponse.json({ error: "Devnet faucet unavailable." }, { status: 503 });
  const owner = walletAddress((await request.json().catch(() => null))?.address);
  if (!owner) return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  try {
    const address = owner.toBase58();
    const connection = devnetConnection();
    await requireDevnet(connection);
    await reconcile(connection, address);
    const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
    const mint = new PublicKey(mintAddress);
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const block = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ ...block, feePayer: payer.publicKey }).add(
      createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, owner, mint),
      createMintToInstruction(mint, ata, payer.publicKey, amount * MICRO),
    );
    tx.sign(payer);
    const signature = utils.bytes.bs58.encode(tx.signature!);
    const limit = await prisma.$transaction(async db => {
      await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(24491364)`;
      const now = Date.now();
      const limit = await claimLimit(db, address, now);
      if (limit) return limit;
      const data = { claimedAt: new Date(now), signature, lastValidBlockHeight: block.lastValidBlockHeight };
      await db.faucetClaim.upsert({ where: { owner: address }, create: { owner: address, ...data }, update: data });
      return null;
    });
    if (limit) {
      const error = limit.reason === "wallet" ? "This wallet has already claimed today." : limit.reason === "capacity" ? "The hourly faucet allocation has been claimed." : "Your previous mint is being confirmed.";
      return NextResponse.json({ ...limit, error }, { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((limit.retryAt - Date.now()) / 1000))) } });
    }
    await connection.sendRawTransaction(tx.serialize(), { preflightCommitment: "confirmed" });
    const confirmation = await connection.confirmTransaction({ signature, ...block }, "confirmed");
    if (confirmation.value.err) throw new Error("Mint failed");
    await prisma.faucetClaim.updateMany({ where: { owner: address, signature }, data: { lastValidBlockHeight: null } });
    return NextResponse.json({ signature });
  } catch {
    return NextResponse.json({ error: "Mint could not be confirmed. Check your balance and claim status before retrying." }, { status: 503 });
  }
}
