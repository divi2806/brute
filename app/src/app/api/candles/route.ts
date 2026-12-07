import { NextResponse } from "next/server";
import { marketCandles } from "@/lib/server-history";
import { MARKETS } from "@/lib/feeds";

const SUPPORTED_RESOLUTIONS = new Set(["1", "2", "5", "15", "30", "60", "120", "240", "1440"]);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const marketKey = url.searchParams.get("market") ?? "BTCUSD";
  const resolution = url.searchParams.get("resolution") ?? "5";
  const count = Math.min(Math.max(1, Math.trunc(Number(url.searchParams.get("count")) || 500)), 1000);
  const market = MARKETS.find((item) => item.key === marketKey);

  if (!market) {
    return NextResponse.json({ error: "Unknown market." }, { status: 400 });
  }

  if (!SUPPORTED_RESOLUTIONS.has(resolution)) {
    return NextResponse.json({ error: "Unsupported resolution." }, { status: 400 });
  }

  try {
    return NextResponse.json(await marketCandles(market, resolution, count));
  } catch {
    return NextResponse.json({ error: "Market history unavailable." }, { status: 502 });
  }
}
