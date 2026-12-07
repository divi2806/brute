import { BorshCoder, EventParser, type Idl } from "@coral-xyz/anchor";
import { PublicKey, type Connection } from "@solana/web3.js";
import { Prisma, PrismaClient, TradeEventType } from "@prisma/client";
import idl from "../src/lib/brute-idl.json";
import { MARKETS, symbolBytes } from "../src/lib/feeds";
import { devnetConnection, deployedProgramId, requireDevnet } from "../src/lib/server-rpc";

const program = deployedProgramId();
const programId = program.toBase58();
const prisma = new PrismaClient();
const parser = new EventParser(program, new BorshCoder(idl as Idl));
const markets = new Map(MARKETS.map(market => [
  PublicKey.findProgramAddressSync([Buffer.from("market"), Buffer.from(symbolBytes(market.key))], program)[0].toBase58(),
  market.symbol,
]));
const types: Record<string, TradeEventType> = {
  PositionOpened: "POSITION_OPENED",
  PositionClosed: "POSITION_CLOSED",
  PositionLiquidated: "POSITION_LIQUIDATED",
  CollateralDeposited: "COLLATERAL_DEPOSITED",
  CollateralWithdrawn: "COLLATERAL_WITHDRAWN",
};

function micro(value: unknown) {
  return value == null ? null : new Prisma.Decimal(String(value)).div(1_000_000);
}

function address(value: unknown) {
  return value instanceof PublicKey ? value.toBase58() : null;
}

async function indexTransaction(connection: Connection, signature: string) {
  const tx = await connection.getTransaction(signature, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
  if (!tx?.meta || (!tx.meta.err && !tx.meta.logMessages)) throw new Error(`Transaction logs unavailable for ${signature}.`);
  const slot = BigInt(tx.slot);
  const blockTime = tx.blockTime == null ? null : new Date(tx.blockTime * 1000);
  const events = tx.meta.err ? [] : Array.from(parser.parseLogs(tx.meta.logMessages!));
  const rows: Prisma.TradeEventCreateManyInput[] = [];
  for (const [logIndex, event] of events.entries()) {
    const eventType = types[event.name];
    if (!eventType) continue;
    const d = event.data;
    const market = address(d.market);
    const raw = Object.fromEntries(Object.entries(d).map(([key, value]) => [
      key, typeof value === "object" && value !== null ? String(value) : value,
    ])) as Prisma.InputJsonObject;
    rows.push({
      signature, logIndex, eventType, slot, blockTime, market, marketSymbol: market && markets.get(market),
      owner: address(d.owner), position: address(d.position), side: d.side == null ? null : d.side === 0 ? "LONG" : "SHORT",
      sizeUsd: micro(d.size_usd), collateralUsd: micro(d.collateral_usd), feeUsd: micro(d.fee_usd),
      entryPrice: micro(d.entry_price_micro_usd), exitPrice: micro(d.exit_price_micro_usd),
      pnlUsd: micro(d.pnl_usd), fundingUsd: micro(d.funding_usd), settlementUsd: micro(d.settlement_usd ?? d.remaining_usd),
      amount: micro(d.amount), keeper: address(d.keeper) ?? (d.keeper === true ? address(d.closed_by) : null),
      closedBy: address(d.closed_by), raw,
    });
  }
  const header = { slot, blockTime, status: tx.meta.err ? "failed" : "finalized" };
  await prisma.$transaction([
    prisma.indexedSignature.upsert({ where: { signature }, create: { signature, ...header }, update: header }),
    prisma.tradeEvent.deleteMany({ where: { signature, logIndex: { notIn: rows.map(row => row.logIndex) } } }),
    ...rows.map(row => prisma.tradeEvent.upsert({
      where: { signature_logIndex: { signature, logIndex: row.logIndex } }, create: row, update: row,
    })),
  ]);
  return rows.length;
}

async function main() {
  const limit = Number(process.env.INDEX_LIMIT ?? 100);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("INDEX_LIMIT must be between 1 and 1000.");
  const connection = devnetConnection({ retryRateLimits: true });
  await requireDevnet(connection);
  const manual = Boolean(process.env.INDEX_BEFORE);
  let before = process.env.INDEX_BEFORE;
  const checkpoint = manual ? null : await prisma.indexerProgress.findUnique({ where: { programId } });
  const pending: string[] = [];
  for (;;) {
    const page = await connection.getSignaturesForAddress(program, { limit, before }, "finalized");
    const boundary = page.findIndex(row => row.signature === checkpoint?.signature);
    pending.push(...page.slice(0, boundary < 0 ? page.length : boundary).map(row => row.signature));
    if (!checkpoint || boundary >= 0) break;
    if (page.length < limit) throw new Error("The RPC cannot reach the stored signature. Restore archival RPC access.");
    before = page[page.length - 1].signature;
  }
  let count = 0;
  let previous = checkpoint?.signature;
  for (const signature of [...pending].reverse()) {
    count += await indexTransaction(connection, signature);
    if (manual) continue;
    if (previous) {
      const advanced = await prisma.indexerProgress.updateMany({ where: { programId, signature: previous }, data: { signature, checkedAt: new Date() } });
      if (!advanced.count) throw new Error("Another indexer advanced this checkpoint.");
    } else {
      await prisma.indexerProgress.create({ data: { programId, signature } });
    }
    previous = signature;
  }
  if (!pending.length && previous) await prisma.indexerProgress.updateMany({ where: { programId, signature: previous }, data: { checkedAt: new Date() } });
  console.log(`Indexed ${count} event(s) from ${pending.length} finalized transaction(s).`);
  if (pending.length) console.log(`Historical backfill can continue with INDEX_BEFORE=${pending[pending.length - 1]}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.name + ": " + error.message.replace(/https?:\/\/\S+/g, "[RPC]") : "Indexer failed.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
