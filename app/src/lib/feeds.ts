export const FEEDS = {
  XAU_USD: "0x765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2",
  XAG_USD: "0xf2fb02c32b055c805e7238d628e5e9dadef274376114eb1f012337cabe93871e",
  EUR_USD: "0xa995d00bb36a63cef7fd2c287dc105fc8f3d93779f062f09551b0af3e81ec30b",
  GBP_USD: "0x84c2dde9633d93d1bcad84e7dc41c9d56578b7ec52fabedc1f335d673df0a7e1",
  USD_JPY: "0xef2c98c804ba503c6a707e38be4dfbb16683bab87caf4a1dce0fd6a612a21c2",
  AUD_USD: "0x67a6f93030420c1c9e3fe37c1ab6b77966af82f995944a9fefce357a22854a42",
  WTI_USD: "0x0f13c6e89fd6a74dc2b2a1df2efb1bb8457e31a86a5d7bbc7d3f5706a16ae8d",
  BRENT_USD: "0x1790cd4bedf432c6f53062fe8cc9ee72dcaf99f6b3ca0cef5ad4fa51dbddb396",
  AAPL_USD: "0x49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688",
  TSLA_USD: "0x16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1",
  BTC_USD: "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH_USD: "0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
  SOL_USD: "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
} as const;

export type FeedKey = keyof typeof FEEDS;

export type MarketConfig = {
  key: string;
  symbol: string;
  name: string;
  feedKey: FeedKey;
  maxLeverage: number;
  maintMarginBps: number;
  takerFeeBps: number;
  accent: string;
  icon: string;
  category: "Metals" | "Forex" | "Crypto" | "Equities";
  benchmarkSymbol: string;
};

export const MARKETS: MarketConfig[] = [
  {
    key: "XAUUSD",
    symbol: "XAU/USD",
    name: "Gold",
    feedKey: "XAU_USD",
    maxLeverage: 10,
    maintMarginBps: 500,
    takerFeeBps: 10,
    accent: "from-neutral-300 to-neutral-400",
    icon: "/api/market-icon/XAUUSD.svg",
    category: "Metals",
    benchmarkSymbol: "Metal.XAU/USD",
  },
  {
    key: "XAGUSD",
    symbol: "XAG/USD",
    name: "Silver",
    feedKey: "XAG_USD",
    maxLeverage: 10,
    maintMarginBps: 550,
    takerFeeBps: 10,
    accent: "from-neutral-200 to-neutral-400",
    icon: "/api/market-icon/XAGUSD.svg",
    category: "Metals",
    benchmarkSymbol: "Metal.XAG/USD",
  },
  {
    key: "EURUSD",
    symbol: "EUR/USD",
    name: "Euro",
    feedKey: "EUR_USD",
    maxLeverage: 12,
    maintMarginBps: 400,
    takerFeeBps: 8,
    accent: "from-neutral-300 to-neutral-400",
    icon: "/api/market-icon/EURUSD.svg",
    category: "Forex",
    benchmarkSymbol: "FX.EUR/USD",
  },
  {
    key: "AAPLUSD",
    symbol: "AAPL/USD",
    name: "Apple",
    feedKey: "AAPL_USD",
    maxLeverage: 5,
    maintMarginBps: 1000,
    takerFeeBps: 12,
    accent: "from-neutral-100 to-neutral-400",
    icon: "/api/market-icon/AAPLUSD.svg",
    category: "Equities",
    benchmarkSymbol: "Equity.US.AAPL/USD",
  },
  {
    key: "TSLAUSD",
    symbol: "TSLA/USD",
    name: "Tesla",
    feedKey: "TSLA_USD",
    maxLeverage: 5,
    maintMarginBps: 1200,
    takerFeeBps: 14,
    accent: "from-neutral-300 to-neutral-400",
    icon: "/api/market-icon/TSLAUSD.svg",
    category: "Equities",
    benchmarkSymbol: "Equity.US.TSLA/USD",
  },
  {
    key: "BTCUSD",
    symbol: "BTC/USD",
    name: "Bitcoin",
    feedKey: "BTC_USD",
    maxLeverage: 8,
    maintMarginBps: 750,
    takerFeeBps: 12,
    accent: "from-neutral-300 to-neutral-400",
    icon: "/api/market-icon/BTCUSD.svg",
    category: "Crypto",
    benchmarkSymbol: "Crypto.BTC/USD",
  },
  {
    key: "ETHUSD",
    symbol: "ETH/USD",
    name: "Ethereum",
    feedKey: "ETH_USD",
    maxLeverage: 10,
    maintMarginBps: 650,
    takerFeeBps: 10,
    accent: "from-neutral-300 to-neutral-400",
    icon: "/api/market-icon/ETHUSD.svg",
    category: "Crypto",
    benchmarkSymbol: "Crypto.ETH/USD",
  },
  {
    key: "SOLUSD",
    symbol: "SOL/USD",
    name: "Solana",
    feedKey: "SOL_USD",
    maxLeverage: 10,
    maintMarginBps: 600,
    takerFeeBps: 10,
    accent: "from-neutral-300 to-neutral-300",
    icon: "/api/market-icon/SOLUSD.svg",
    category: "Crypto",
    benchmarkSymbol: "Crypto.SOL/USD",
  },
];

export function symbolBytes(symbol: string) {
  const buffer = new Uint8Array(16);
  new TextEncoder().encodeInto(symbol, buffer);
  return Array.from(buffer);
}

export function feedBytes(feedKey: FeedKey) {
  const hex = FEEDS[feedKey].replace("0x", "");
  return Array.from(new TextEncoder().encode(hex.padEnd(64, "0").slice(0, 64)));
}

export async function fetchPythPrice(feedKey: FeedKey) {
  const id = FEEDS[feedKey].replace("0x", "");
  const host = process.env.PYTH_HERMES_URL || process.env.NEXT_PUBLIC_PYTH_HERMES_URL || "https://hermes.pyth.network";
  const response = await fetch(
    host.replace(/\/$/, "") + "/v2/updates/price/latest?ids[]=" + id,
    { cache: "no-store", signal: AbortSignal.timeout(6000), headers: process.env.PYTH_API_KEY ? { Authorization: "Bearer " + process.env.PYTH_API_KEY } : undefined },
  );
  if (!response.ok) {
    throw new Error("Could not fetch Pyth price.");
  }
  const payload = (await response.json()) as {
    parsed?: Array<{
      price?: {
        price?: string | number;
        expo?: string | number;
        publish_time?: string | number;
        conf?: string | number;
      };
    }>;
  };
  const parsed = payload.parsed?.[0]?.price;
  if (!parsed) throw new Error("Pyth response did not contain a price.");
  const rawPrice = Number(parsed.price);
  const exponent = Number(parsed.expo);
  const price = rawPrice * 10 ** exponent;
  if (!Number.isFinite(price) || price <= 0 || parsed.conf == null || !Number.isFinite(Number(parsed.conf)) || !Number.isFinite(Number(parsed.publish_time))) throw new Error("Invalid Pyth quote.");
  return {
    price,
    priceMicroUsd: Math.round(price * 1_000_000),
    publishTime: Number(parsed.publish_time),
    conf: Math.abs(Number(parsed.conf ?? 0) * 10 ** exponent),
  };
}

export function getMarketStatus(
  market: MarketConfig,
  publishTime?: number,
  nowSeconds = Date.now() / 1000,
) {
  const age = publishTime ? nowSeconds - publishTime : Number.POSITIVE_INFINITY;
  const staleAfterSeconds = 60;
  const isFresh = Number.isFinite(age) && age >= -2 && age <= staleAfterSeconds;

  if (isFresh) {
    return {
      isOpen: true,
      label: "Open",
      detail: "Oracle live",
      age,
    };
  }

  if (market.category === "Crypto") {
    return {
      isOpen: false,
      label: "Oracle stale",
      detail: "Waiting for fresh Pyth update",
      age,
    };
  }

  return {
    isOpen: false,
    label: "Oracle stale",
    detail: "Trading resumes when Pyth publishes a fresh session price",
    age,
  };
}

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};
