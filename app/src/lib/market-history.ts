import { type Candle, type MarketConfig } from "./feeds";

import { referenceInfo, referenceSymbol } from "./reference-market";

export type History = {
  candles: Candle[];
  source: "Pyth Benchmarks" | "Hyperliquid perp" | "Coinbase spot";
};
const cache = new Map<string, { expires: number; request: Promise<History> }>();

export function cleanBars(rows: Candle[], requireBars = true) {
  const unique = new Map<number, Candle>();
  for (const row of rows) {
    if (
      Number.isSafeInteger(row.time) &&
      row.time > 0 &&
      [row.low, row.high, row.open, row.close].every(
        Number.isFinite,
      ) &&
      row.low > 0 &&
      (row.volume === null || (Number.isFinite(row.volume) && row.volume >= 0)) &&
      row.low <= Math.min(row.open, row.close) &&
      row.high >= Math.max(row.open, row.close)
    )
      unique.set(row.time, row);
  }
  const bars = Array.from(unique.values()).sort((a, b) => a.time - b.time);
  if (requireBars && !bars.length) throw new Error("No valid market candles");
  return bars;
}

export function referenceInterval(minutes: number) {
  return minutes === 1440 ? "1d" : minutes < 60 ? minutes + "m" : minutes / 60 + "h";
}

export type ReferenceBar = { s: string; i: string; t: number; o: string; h: string; l: string; c: string; v: string };

export function referenceBar(row: ReferenceBar): Candle {
  return {
    time: Math.floor(row.t / 1000), open: Number(row.o), high: Number(row.h),
    low: Number(row.l), close: Number(row.c), volume: Number(row.v),
  };
}

export async function referenceHistory(
  market: MarketConfig,
  minutes: number,
  count: number,
): Promise<History> {
  const interval = referenceInterval(minutes);
  const endTime = Date.now();
  const coin = referenceSymbol(market);
  const rows = await referenceInfo<ReferenceBar[]>(
    {
      type: "candleSnapshot",
      req: {
        coin,
        interval,
        startTime: endTime - count * minutes * 60000,
        endTime,
      },
    },
    AbortSignal.timeout(6500),
  );
  const candles = rows
    .filter((row) => row.s === coin)
    .map(referenceBar)
    .filter((bar) => Object.values(bar).every(Number.isFinite) && bar.low > 0)
    .sort((a, b) => a.time - b.time)
    .slice(-count);
  if (!candles.length) throw new Error("No reference candles");
  return { candles: cleanBars(candles), source: "Hyperliquid perp" };
}

async function readHistory(
  market: MarketConfig,
  minutes: number,
  count: number,
): Promise<History> {
  try {
    const params = new URLSearchParams({
      market: market.key,
      resolution: String(minutes),
      count: String(count),
    });
    const response = await fetch("/api/candles?" + params, {
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("History unavailable");
    const { candles, source } = await response.json();
    if (!Array.isArray(candles) || !candles.length)
      throw new Error("No candles");
    return { candles: cleanBars(candles), source: source === "hyperliquid-perp" ? "Hyperliquid perp" : "Pyth Benchmarks" };
  } catch {}

  try {
    return await referenceHistory(market, minutes, count);
  } catch {}

  if (market.category !== "Crypto")
    throw new Error("Market history unavailable");
  const product = market.symbol.replace("/", "-");
  const interval = minutes === 240 ? 3600 : minutes * 60;
  const response = await fetch(
    "https://api.exchange.coinbase.com/products/" +
      product +
      "/candles?granularity=" +
      interval,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw new Error("Spot history unavailable");
  const rows: number[][] = await response.json();
  const buckets = new Map<number, Candle & { volume: number }>();
  for (const row of rows.sort((a, b) => a[0] - b[0])) {
    if (row.length < 6 || !row.every(Number.isFinite)) continue;
    const [timestamp, low, high, open, close, volume] = row;
    const time = Math.floor(timestamp / (minutes * 60)) * minutes * 60;
    const previous = buckets.get(time);
    buckets.set(
      time,
      previous
        ? {
            time,
            open: previous.open,
            low: Math.min(previous.low, low),
            high: Math.max(previous.high, high),
            close,
            volume: previous.volume + volume,
          }
        : { time, low, high, open, close, volume },
    );
  }
  if (!buckets.size) throw new Error("No spot candles");
  return {
    candles: cleanBars(Array.from(buckets.values())).slice(-count),
    source: "Coinbase spot",
  };
}

export function loadMarketHistory(
  market: MarketConfig,
  minutes: number,
  count: number,
) {
  const key = [market.key, minutes, count].join(".");
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.request;
  const request = readHistory(market, minutes, count).catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { request, expires: Date.now() + 60000 });
  return request;
}
