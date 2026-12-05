import { NextResponse } from "next/server";
import { deployedProgramId, devnetConnection, requireDevnet } from "@/lib/server-rpc";
import { hasDatabaseUrl, jsonSafe, prisma } from "@/lib/db";

const PROGRAM_ID = deployedProgramId();

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(Math.trunc(Number(url.searchParams.get("limit")) || 25), 100));
  const address = url.searchParams.get("address");
  const market = url.searchParams.get("market");

  if (hasDatabaseUrl()) {
    try {
      const trades = await prisma.tradeEvent.findMany({
        where: {
          ...(address ? { owner: address } : {}),
          ...(market ? { marketSymbol: market } : {}),
        },
        orderBy: [{ blockTime: "desc" }, { createdAt: "desc" }],
        take: limit,
      });

      return NextResponse.json({
        source: "postgres-indexed-anchor-events",
        programId: PROGRAM_ID.toBase58(),
        trades: jsonSafe(trades),
      });
    } catch (error: any) {
      console.warn("Postgres trade query failed, falling back to devnet signatures.", error);
    }
  }

  if (address || market) return NextResponse.json({ source: "unavailable", trades: [], warning: "Indexed history unavailable." }, { status: 503 });

  try {
    const connection = devnetConnection();
    await requireDevnet(connection);
    const signatures = await connection.getSignaturesForAddress(PROGRAM_ID, {
      limit,
    });

    return NextResponse.json({
      source: "solana-devnet-program-signatures",
      programId: PROGRAM_ID.toBase58(),
      trades: signatures.map((item) => ({
        signature: item.signature,
        slot: item.slot,
        blockTime: item.blockTime,
        instruction: "Brute program transaction",
        status: item.err ? "failed" : "confirmed",
      })),
    });
  } catch (error: any) {
    return NextResponse.json({
      source: "unavailable",
      programId: PROGRAM_ID.toBase58(),
      warning: "Trade history temporarily unavailable.",
      trades: [],
    }, { status: 503 });
  }
}
