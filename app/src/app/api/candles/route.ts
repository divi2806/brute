import { NextResponse } from "next/server";
import { referenceHistory } from "@/lib/market-history";
import { referenceSymbol } from "@/lib/reference-market";
import { MARKETS } from "@/lib/feeds";

const BENCHMARKS_URL = "https://benchmarks.pyth.network/v1/shims/tradingview/history";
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

  const now = Math.floor(Date.now() / 1000);
  const resolutionSeconds = Number(resolution) * 60;
  const minimumLookbackSeconds = market.category === "Equities" ? 14 * 24 * 60 * 60 : 3 * 24 * 60 * 60;
  const from = now - Math.max(count * resolutionSeconds, minimumLookbackSeconds);
  const upstream = new URL(BENCHMARKS_URL);
  upstream.searchParams.set("symbol", market.benchmarkSymbol);
  upstream.searchParams.set("resolution", resolution === "1440" ? "D" : resolution);
  upstream.searchParams.set("from", String(from));
  upstream.searchParams.set("to", String(now));

  const response = await fetch(upstream, {
    next: { revalidate: 15 },
    signal: AbortSignal.timeout(4500),
    headers: process.env.PYTH_API_KEY ? { Authorization: "Bearer " + process.env.PYTH_API_KEY } : undefined,
  }).catch(() => null);

  const payload = response?.ok ? await response.json().catch(() => null) : null;
  if (payload?.s !== "ok" || !Array.isArray(payload.t) || !payload.t.length) {
    try {
      const { candles } = await referenceHistory(market, Number(resolution), count);
      return NextResponse.json({ source: "hyperliquid-perp", market: market.key, symbol: referenceSymbol(market), resolution, candles });
    } catch {
      return NextResponse.json({ error: "Market history unavailable." }, { status: 502 });
    }
  }

  const candles = (payload.t ?? []).map((time: number, index: number) => ({
    time,
    open: Number(payload.o[index]),
    high: Number(payload.h[index]),
    low: Number(payload.l[index]),
    close: Number(payload.c[index]),
    volume: payload.v?.[index] == null ? null : Number(payload.v[index]),
  })).slice(-count);

  return NextResponse.json({
    source: "pyth-benchmarks",
    market: market.key,
    symbol: market.benchmarkSymbol,
    resolution,
    candles,
  });
}
