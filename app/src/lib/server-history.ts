import { cleanBars, referenceHistory } from "./market-history";
import { referenceSymbol } from "./reference-market";
import type { MarketConfig } from "./feeds";

const BENCHMARKS_URL = "https://benchmarks.pyth.network/v1/shims/tradingview/history";

export async function marketCandles(market: MarketConfig, resolution: string, count: number) {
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
  if (payload?.s === "ok" && [payload.t, payload.o, payload.h, payload.l, payload.c].every(Array.isArray)) {
    const rows = payload.t.map((time: number, i: number) => ({
      time, open: Number(payload.o[i]), high: Number(payload.h[i]),
      low: Number(payload.l[i]), close: Number(payload.c[i]),
      volume: payload.v?.[i] == null ? null : Number(payload.v[i]),
    }));
    if (rows.length) {
      const candles = cleanBars(rows, false).slice(-count);
      if (candles.length)
        return { source: "pyth-benchmarks", market: market.key, symbol: market.benchmarkSymbol, resolution, candles };
    }
  }
  const { candles } = await referenceHistory(market, Number(resolution), count);
  return { source: "hyperliquid-perp", market: market.key, symbol: referenceSymbol(market), resolution, candles };
}
