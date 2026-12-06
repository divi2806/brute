import * as anchor from "@coral-xyz/anchor";
import { Program, Wallet, type Idl } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { authorizedTrigger } from "../src/lib/verify-trigger";
import { PrismaClient, TriggerOrderStatus } from "@prisma/client";
import { Buffer } from "node:buffer";
import { workerSigner } from "./worker-signer";
import idl from "../src/lib/brute-idl.json";
import { fetchMarketSnapshot } from "../src/lib/market-snapshot";
import { FEEDS, MARKETS, symbolBytes, type FeedKey } from "../src/lib/feeds";

import { devnetConnection, deployedProgramId, requireDevnet } from "../src/lib/server-rpc";
const PROGRAM_ID = deployedProgramId();
const PYTH_PUSH_ORACLE_PROGRAM_ID = new PublicKey(
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT",
);

const prisma = new PrismaClient();

function getPythPriceFeedAccount(feedKey: FeedKey) {
  const shard = Buffer.alloc(2);
  shard.writeUint16LE(0, 0);
  return PublicKey.findProgramAddressSync(
    [shard, Buffer.from(FEEDS[feedKey].replace("0x", ""), "hex")],
    PYTH_PUSH_ORACLE_PROGRAM_ID,
  )[0];
}

function userPda(owner: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("user"), owner.toBuffer()],
    PROGRAM_ID,
  )[0];
}

function marketPda(marketKey: string) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), Buffer.from(symbolBytes(marketKey))],
    PROGRAM_ID,
  )[0];
}

function positionPda(owner: PublicKey, market: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), owner.toBuffer(), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

function shouldTrigger(order: any, price: number) {
  const trigger = Number(order.triggerPrice);
  if (order.type === "TAKE_PROFIT" && order.side === "LONG")
    return price >= trigger;
  if (order.type === "TAKE_PROFIT" && order.side === "SHORT")
    return price <= trigger;
  if (order.type === "STOP_LOSS" && order.side === "LONG")
    return price <= trigger;
  if (order.type === "STOP_LOSS" && order.side === "SHORT")
    return price >= trigger;
  return false;
}

async function main() {
  if (process.env.BRUTE_TRIGGER_ORDERS_ENABLED !== "true") throw new Error("Trigger orders are disabled.");
  const keeper = workerSigner();
  const connection = devnetConnection();
  await requireDevnet(connection);
  const provider = new anchor.AnchorProvider(connection, new Wallet(keeper), {
    commitment: "confirmed",
  });
  const program = new Program(
    { ...idl, address: PROGRAM_ID.toBase58() } as Idl,
    provider,
  );
  const protocol = PublicKey.findProgramAddressSync(
    [Buffer.from("protocol")],
    PROGRAM_ID,
  )[0];

  const config = await (program.account as any).protocol.fetch(protocol);
  if (!config.triggerKeeper.equals(keeper.publicKey))
    throw new Error("The keeper signer does not match the registered trigger keeper.");
  const batchSize = Math.max(
    1,
    Math.min(Number(process.env.ORDER_KEEPER_LIMIT) || 25, 100),
  );
  let cursor = "";
  let executed = 0;

  let failures = 0;
  let checked = 0;
  while (true) {
    const orders = await prisma.triggerOrder.findMany({
      where: { status: TriggerOrderStatus.ACTIVE, id: { gt: cursor } },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (!orders.length) break;
    cursor = orders[orders.length - 1].id;
    checked += orders.length;
    const snapshot = await fetchMarketSnapshot(connection);
    for (const order of orders) {
      const market = MARKETS.find((item) => item.key === order.marketKey);
      if (!market) continue;

      try {
        const price = snapshot.prices[market.key];
        if (!price || price.conf == null) continue;
        if (
          !Number.isFinite(price.conf) ||
          !Number.isFinite(price.publishTime) ||
          price.price <= 0 ||
          price.conf > price.price * 0.005 ||
          Math.abs(Date.now() / 1000 - price.publishTime) > 60
        )
          continue;
        if (!shouldTrigger(order, price.price)) continue;

        const owner = new PublicKey(order.owner);
        const marketAccount = marketPda(market.key);
        const position = positionPda(owner, marketAccount);

        const [opened, issued, proof] = (order.createdSignature ?? "").split(
          ".",
        );
        const openedAt = Number(opened);
        const timestamp = Number(issued);
        const intent = {
          action: "create" as const,
          owner: order.owner,
          marketKey: order.marketKey,
          type: order.type,
          side: order.side,
          triggerPrice: Number(order.triggerPrice),
          sizeUsd: Number(order.sizeUsd),
          position: position.toBase58(),
          timestamp,
          openedAt,
        };
        if (!authorizedTrigger(intent, proof, timestamp)) {
          await prisma.triggerOrder.updateMany({
            where: { id: order.id, status: TriggerOrderStatus.ACTIVE },
            data: {
              status: TriggerOrderStatus.FAILED,
              failureReason: "Order requires a wallet signature.",
            },
          });
          continue;
        }
        const current = await (program.account as any).position.fetchNullable(
          position,
        );
        if (
          !current ||
          Number(current.openedAt) !== openedAt ||
          Number(current.sizeUsd) !== Math.round(intent.sizeUsd * 1000000) ||
          Number(current.side) !== (order.side === "LONG" ? 0 : 1)
        ) {
          await prisma.triggerOrder.updateMany({
            where: { id: order.id, status: TriggerOrderStatus.ACTIVE },
            data: {
              status: TriggerOrderStatus.CANCELLED,
              failureReason: "Position has changed.",
            },
          });
          continue;
        }
        const signature = await prisma.$transaction(
          async (tx) => {
            const locked = await tx.$queryRaw<
              { status: string }[]
            >`SELECT status FROM "TriggerOrder" WHERE id = ${order.id} FOR UPDATE SKIP LOCKED`;
            if (locked[0]?.status !== TriggerOrderStatus.ACTIVE) return null;

            const signature = await (program.methods as any)
              .executeTrigger(
                new anchor.BN(openedAt),
                Number(current.side),
                current.sizeUsd,
                new anchor.BN(Math.round(intent.triggerPrice * 1000000)),
                order.type === "TAKE_PROFIT",
              )
              .accounts({
                keeper: keeper.publicKey,
                protocol,
                market: marketAccount,
                user: owner,
                userAccount: userPda(owner),
                position,
                priceUpdate: getPythPriceFeedAccount(market.feedKey),
              })
              .rpc();

            await tx.triggerOrder.update({
              where: { id: order.id },
              data: {
                status: TriggerOrderStatus.TRIGGERED,
                executedSignature: signature,
                triggeredAt: new Date(),
              },
            });
            return signature;
          },
          { timeout: 90000 },
        );
        if (!signature) continue;
        executed += 1;
        console.log(
          `Triggered ${order.type} ${market.symbol} for ${order.owner}: ${signature}`,
        );
      } catch (error: any) {
        failures++;
        console.warn(`Failed order ${order.id}: ${error?.message ?? error}`);
      }
    }
  }
  if (failures) throw new Error(`${failures} order evaluations failed.`);
  console.log(`Keeper checked ${checked} order(s), executed ${executed}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
