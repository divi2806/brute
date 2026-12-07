import { FEEDS, MARKETS } from "@/lib/feeds";
import month from "@/lib/sol-february-2025.json";
import savedWindow from "./sol-window.json";

export const sol = MARKETS.find((market) => market.key === "SOLUSD")!;
export const days = month;
export const session = days.reduce((a, b) =>
  b.low / b.open < a.low / a.open ? b : a,
);
export const move = session.low / session.open - 1;
export const savedBars = savedWindow.map(
  ([time, low, high, open, close, volume]) => ({
    time,
    low,
    high,
    open,
    close,
    volume,
  }),
);
export const sources = {
  month:
    "https://api.exchange.coinbase.com/products/SOL-USD/candles?start=2025-02-01T00:00:00Z&end=2025-03-01T00:00:00Z&granularity=86400",
  coinbase: "https://exchange.coinbase.com/trade/SOL-USD",
  pyth:
    "https://hermes.pyth.network/v2/updates/price/latest?ids[]=" +
    FEEDS.SOL_USD,
  benchmarks: "https://benchmarks.pyth.network/",
  depth: "https://app.hyperliquid.xyz/trade/SOL",
  hours: "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule",
  oracle: "https://docs.pyth.network/pro/best-practices",
};
export const usd = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
export const pct = (value: number) =>
  (value < 0 ? "−" : "+") + Math.abs(value * 100).toFixed(2) + "%";
export const utc = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ") +
  " UTC";
export function receipt(leverage: number, change: number, margin = 100) {
  const size = margin * leverage;
  const fee = (size * sol.takerFeeBps) / 10000;
  const maintenance = (size * sol.maintMarginBps) / 10000;
  const pnl = size * change;
  const equity = margin - fee + pnl;
  return {
    size,
    fee,
    maintenance,
    pnl,
    equity,
    eligible: equity < maintenance,
    boundary: (maintenance + fee - margin) / size,
  };
}
