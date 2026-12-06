import { NextResponse } from "next/server";
import {
  Prisma,
  TriggerOrderSide,
  TriggerOrderStatus,
  TriggerOrderType,
} from "@prisma/client";
import { hasDatabaseUrl, jsonSafe, prisma } from "@/lib/db";
import { MARKETS } from "@/lib/feeds";

import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { authorizedTrigger } from "@/lib/verify-trigger";
import { canCreateTriggers } from "@/lib/worker-status";
import { pdas } from "@/lib/brute-client";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  if (!hasDatabaseUrl())
    return NextResponse.json({
      orders: [],
      warning: "DATABASE_URL is not configured.",
    });
  const url = new URL(request.url);
  const owner = url.searchParams.get("owner");
  const status = url.searchParams.get("status") as TriggerOrderStatus | null;

  if (status && !Object.values(TriggerOrderStatus).includes(status))
    return badRequest("Invalid status.");
  const orders = await prisma.triggerOrder.findMany({
    where: {
      ...(owner ? { owner } : {}),
      ...(status ? { status } : {}),
    },
    select: {
      id: true,
      owner: true,
      marketKey: true,
      marketSymbol: true,
      type: true,
      side: true,
      triggerPrice: true,
      sizeUsd: true,
      status: true,
      executedSignature: true,
      failureReason: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    orders: jsonSafe(orders),
    canCreate: await canCreateTriggers(),
  });
}

export async function POST(request: Request) {
  if (!await canCreateTriggers())
    return badRequest("Auto close is unavailable on this deployment.", 503);
  if (!hasDatabaseUrl())
    return badRequest("DATABASE_URL is not configured.", 503);

  const body = await request.json().catch(() => null);
  if (!body) return badRequest("Invalid request.");
  const owner = String(body.owner ?? "");
  const marketKey = String(body.marketKey ?? "");
  const type = String(body.type ?? "") as TriggerOrderType;
  const side = String(body.side ?? "") as TriggerOrderSide;
  const triggerPrice = Number(body.triggerPrice);
  const position = body.position ? String(body.position) : undefined;
  const sizeUsd = body.sizeUsd ? Number(body.sizeUsd) : undefined;

  const market = MARKETS.find((item) => item.key === marketKey);
  if (!owner || owner.length < 32)
    return badRequest("Owner wallet is required.");
  if (!market) return badRequest("Unknown market.");
  if (!["TAKE_PROFIT", "STOP_LOSS"].includes(type))
    return badRequest("Order type must be TAKE_PROFIT or STOP_LOSS.");
  if (!["LONG", "SHORT"].includes(side))
    return badRequest("Order side must be LONG or SHORT.");
  if (
    !Number.isFinite(triggerPrice) ||
    triggerPrice <= 0 ||
    !Number.isSafeInteger(Math.round(triggerPrice * 1000000)) ||
    Number(triggerPrice.toFixed(6)) !== triggerPrice
  )
    return badRequest("Trigger price must be positive.");

  const intent = {
    action: "create" as const,
    owner,
    marketKey,
    type,
    side,
    triggerPrice,
    sizeUsd,
    position,
    openedAt: body.openedAt,
    timestamp: body.timestamp,
  };
  if (!authorizedTrigger(intent, body.signature))
    return badRequest("Wallet signature expired or invalid.", 401);
  if (
    !Number.isSafeInteger(body.openedAt) ||
    body.openedAt <= 0 ||
    !sizeUsd ||
    !Number.isFinite(sizeUsd) ||
    sizeUsd <= 0 ||
    position !==
      pdas.position(new PublicKey(owner), pdas.market(market)).toBase58()
  )
    return badRequest("Invalid position.");
  const id = createHash("sha256").update(body.signature).digest("hex");
  const order = await prisma.triggerOrder.upsert({
    where: { id },
    update: {},
    create: {
      id,
      owner,
      marketKey,
      marketSymbol: market.symbol,
      type,
      side,
      position,
      createdSignature: [body.openedAt, body.timestamp, body.signature].join(
        ".",
      ),
      triggerPrice: new Prisma.Decimal(triggerPrice),
      sizeUsd: new Prisma.Decimal(sizeUsd),
    },
  });
  return NextResponse.json({ order: { id: order.id } });
}

export async function PATCH(request: Request) {
  if (!hasDatabaseUrl())
    return badRequest("DATABASE_URL is not configured.", 503);

  const body = await request.json().catch(() => null);
  if (!body) return badRequest("Invalid request.");
  const id = String(body.id ?? "");
  const owner = String(body.owner ?? "");
  if (!id || !owner) return badRequest("Order id and owner are required.");

  if (
    !authorizedTrigger(
      { action: "cancel", owner, id, timestamp: body.timestamp },
      body.signature,
    )
  )
    return badRequest("Wallet signature expired or invalid.", 401);
  const result = await prisma.triggerOrder.updateMany({
    where: { id, owner, status: TriggerOrderStatus.ACTIVE },
    data: { status: TriggerOrderStatus.CANCELLED },
  });
  if (!result.count) return badRequest("Active order unavailable.", 409);
  return NextResponse.json({ order: { id } });
}
