"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { connection } from "./wallet-context";
import type { Interest, OracleQuote } from "@/lib/market-snapshot";
import { MARKETS, FEEDS } from "@/lib/feeds";

type Prices = Record<string, OracleQuote>;
type PriceStreamStatus = "connecting" | "live" | "polling";
const PYTH_STREAM_RECONNECT_MS = 23 * 60 * 60 * 1000;
const PYTH_POLL_INTERVAL_MS = 15000;

const MarketContext = createContext<{
  prices: Prices;
  snapshotLoading: boolean;
  interest: Record<string, Interest>;
  priceStreamStatus: PriceStreamStatus;
  favorites: string[];
  toggleFavorite: (key: string) => void;
} | null>(null);

export function useMarketClock() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 3000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function useMarketData() {
  const context = useContext(MarketContext);
  if (!context) throw new Error("Market data provider required");
  return context;
}

export function MarketDataProvider({ children }: { children: ReactNode }) {
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [interest, setInterest] = useState<Record<string, Interest>>({});
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { fetchMarketSnapshot } = await import("@/lib/market-snapshot");
        const snapshot = await fetchMarketSnapshot(connection);
        if (disposed) return;
        setInterest(snapshot.interest);
        setPrices((previous) => {
          const next = { ...previous };
          for (const [key, quote] of Object.entries(snapshot.prices)) {
            if (!next[key] || next[key].publishTime < quote.publishTime)
              next[key] = quote;
          }
          return next;
        });
      } catch {
        if (!disposed) setInterest({});
      } finally {
        if (!disposed) {
          setSnapshotLoading(false);
          timer = setTimeout(refresh, 12000);
        }
      }
    }
    refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, []);
  const [prices, setPrices] = useState<Prices>({});
  const [priceStreamStatus, setPriceStreamStatus] =
    useState<PriceStreamStatus>("connecting");
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => {
    function restore() {
      try {
        const saved: unknown = JSON.parse(
          localStorage.getItem("brute.watchlist") || "[]",
        );
        if (Array.isArray(saved))
          setFavorites(
            saved.filter((key) => MARKETS.some((m) => m.key === key)),
          );
      } catch {
        setFavorites([]);
      }
    }
    restore();
    window.addEventListener("storage", restore);
    return () => window.removeEventListener("storage", restore);
  }, []);
  function toggleFavorite(key: string) {
    const next = favorites.includes(key)
      ? favorites.filter((item) => item !== key)
      : [...favorites, key];
    setFavorites(next);
    try {
      localStorage.setItem("brute.watchlist", JSON.stringify(next));
    } catch {}
  }

  useEffect(() => {
    const feeds = new Map(
      MARKETS.map((market) => [FEEDS[market.feedKey].slice(2), market.key]),
    );
    const params = new URLSearchParams();
    feeds.forEach((_, id) => params.append("ids[]", id));
    const host = process.env.NEXT_PUBLIC_PYTH_HERMES_URL;
    if (!host) {
      setPriceStreamStatus("polling");
      return;
    }
    const base = host.replace(/\/$/, "") + "/v2/updates/price/";
    const streamUrl = base + "stream?" + params;
    let es: EventSource | null = null;
    let fallbackInterval: number | null = null;
    let reconnectTimer: number | null = null;
    let lifecycleTimer: number | null = null;
    let disposed = false;

    type Update = {
      id: string;
      price: {
        price: string;
        expo: number;
        publish_time: number;
        conf: string;
      };
    };
    function apply(updates: Update[]) {
      if (disposed || !Array.isArray(updates)) return;
      setPrices((previous) => {
        let next = previous;
        for (const update of updates) {
          const key = feeds.get(update.id?.replace(/^0x/, ""));
          if (!key || !update.price) continue;
          const { expo, publish_time: publishTime } = update.price;
          const price = Number(update.price.price) * 10 ** expo;
          const conf = Number(update.price.conf) * 10 ** expo;
          if (
            !Number.isFinite(price) ||
            price <= 0 ||
            !Number.isFinite(conf) || conf < 0 ||
            !Number.isFinite(publishTime) || publishTime > Date.now() / 1000 + 2 ||
            next[key]?.publishTime >= publishTime
          )
            continue;
          if (next === previous) next = { ...previous };
          next[key] = {
            price,
            conf,
            publishTime,
            priceMicroUsd: Math.round(price * 1000000),
          };
        }
        return next;
      });
    }
    async function bootstrapPrices() {
      try {
        const response = await fetch(base + "latest?" + params, {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) apply((await response.json()).parsed);
      } catch {}
    }
    const updateFromHermesMessage = (event: MessageEvent<string>) => {
      try {
        apply(JSON.parse(event.data).parsed);
      } catch {}
    };
    bootstrapPrices();
    const stopPolling = () => {
      if (fallbackInterval) {
        window.clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
    };

    const startPolling = () => {
      if (fallbackInterval || disposed) return;
      setPriceStreamStatus("polling");
      fallbackInterval = window.setInterval(() => {
        bootstrapPrices().catch(() => undefined);
      }, PYTH_POLL_INTERVAL_MS);
    };

    const scheduleReconnect = (delayMs: number) => {
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => {
        if (!disposed) connectStream();
      }, delayMs);
    };

    const connectStream = () => {
      if (disposed) return;

      if (es) {
        es.close();
        es = null;
      }

      if (lifecycleTimer) {
        window.clearTimeout(lifecycleTimer);
        lifecycleTimer = null;
      }

      setPriceStreamStatus("connecting");

      try {
        es = new EventSource(streamUrl);

        es.onopen = () => {
          setPriceStreamStatus("live");
          stopPolling();
        };

        es.onmessage = updateFromHermesMessage;

        es.onerror = () => {
          console.warn(
            "Pyth Hermes stream dropped. Polling latest prices while reconnecting...",
          );
          if (es) {
            es.close();
            es = null;
          }
          startPolling();
          scheduleReconnect(30000);
        };

        lifecycleTimer = window.setTimeout(() => {
          scheduleReconnect(0);
        }, PYTH_STREAM_RECONNECT_MS);
      } catch (err) {
        console.error("Failed to start Pyth Hermes stream client:", err);
        startPolling();
        scheduleReconnect(30000);
      }
    };

    connectStream();

    return () => {
      disposed = true;
      if (es) es.close();
      stopPolling();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (lifecycleTimer) window.clearTimeout(lifecycleTimer);
    };
  }, []);

  return (
    <MarketContext.Provider
      value={{ prices, snapshotLoading, interest, priceStreamStatus, favorites, toggleFavorite }}
    >
      {children}
    </MarketContext.Provider>
  );
}
