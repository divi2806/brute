import type { MarketConfig } from "./feeds";

const symbols: Record<string, string> = {
  BTCUSD: "BTC",
  ETHUSD: "ETH",
  SOLUSD: "SOL",
  XAUUSD: "xyz:GOLD",
  XAGUSD: "xyz:SILVER",
  EURUSD: "xyz:EUR",
  AAPLUSD: "xyz:AAPL",
  TSLAUSD: "xyz:TSLA",
};

export function referenceSymbol(market: MarketConfig) {
  return symbols[market.key];
}

export async function referenceInfo<T>(
  body: object,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Reference market unavailable");
  return response.json();
}
