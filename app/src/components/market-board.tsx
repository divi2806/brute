"use client";

import { ChartSkeleton, SkeletonValue } from "./skeleton";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Search, Star } from "lucide-react";
import {
  MARKETS,
  getMarketStatus,
  type Candle,
  type MarketConfig,
} from "@/lib/feeds";
import { loadMarketHistory } from "@/lib/market-history";
import { marketPath } from "@/lib/market-path";
import { formatUsd } from "@/lib/utils";
import { openingStatus } from "@/lib/market-snapshot";
import { useMarketClock, useMarketData } from "./market-data";

const featured = ["BTCUSD", "ETHUSD", "SOLUSD", "XAUUSD"].map((key) =>
  MARKETS.find((market) => market.key === key)!,
);
const categories = ["Crypto", "Metals", "Equities", "Forex"];

function Favorite({ market }: { market: MarketConfig }) {
  const { favorites, toggleFavorite } = useMarketData();
  const saved = favorites.includes(market.key);
  return (
    <button
      className="star-control"
      aria-label={
        (saved ? "Remove " : "Save ") +
        market.name +
        (saved ? " from watchlist" : " to watchlist")
      }
      aria-pressed={saved}
      onClick={() => toggleFavorite(market.key)}
    >
      <Star size={16} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}

function Sparkline({ candles }: { candles: Candle[] }) {
  const values = candles.map((bar) => bar.close);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const points = values
    .map(
      (value, index) =>
        ((index * 200) / Math.max(1, values.length - 1)).toFixed(1) +
        "," +
        (44 - ((value - low) * 38) / range).toFixed(1),
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 200 50"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={
        values[values.length - 1] >= values[0] ? "spark gain" : "spark loss"
      }
    >
      <polygon
        points={"0,50 " + points + " 200,50"}
        fill="currentColor"
        opacity=".07"
      />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function FeaturedCard({ market }: { market: MarketConfig }) {
  const { prices, interest, snapshotLoading } = useMarketData();
  const rules = interest[market.key];
  const [history, setHistory] = useState<Awaited<
    ReturnType<typeof loadMarketHistory>
  > | null>();
  useEffect(() => {
    let active = true;
    loadMarketHistory(market, 60, 24)
      .then((data) => {
        if (active) setHistory(data);
      })
      .catch(() => { if (active) setHistory(null); });
    return () => {
      active = false;
    };
  }, [market]);
  const last = history?.candles.at(-1)?.close;
  const quote = prices[market.key];
  const fresh = quote && getMarketStatus(market, quote.publishTime).isOpen;
  const price = fresh ? quote.price : (last ?? quote?.price);
  return (
    <article className="featured-card">
      <Favorite market={market} />
      <Link href={marketPath(market)}>
        <div className="coin-id">
          <img src={market.icon} alt="" />
          <div>
            <strong>{market.name}</strong>
            <small>{market.symbol}</small>
          </div>
        </div>
        {history ? (
          <Sparkline candles={history.candles} />
        ) : history === undefined ? (
          <ChartSkeleton symbol={market.symbol} compact />
        ) : (
          <div className="contract-term">
            <span>Maintenance margin</span>
            <b>{rules ? rules.maintenanceBps / 100 + "%" : "—"}</b>
          </div>
        )}
        <div className="featured-price">
          <div>
            <small>
              {fresh ? "Oracle price" : history?.source || "Last oracle price"}
            </small>
            <b>{price ? formatUsd(price) : snapshotLoading ? <SkeletonValue /> : "—"}</b>
          </div>
          <em>{rules ? rules.maxLeverage + "×" : snapshotLoading ? <SkeletonValue /> : "—"}</em>
        </div>
      </Link>
    </article>
  );
}

export function FeaturedMarkets({
  directoryLink = true,
}: { directoryLink?: boolean } = {}) {
  return (
    <section className="featured-section">
      <header>
        <h2>Featured markets</h2>
        {directoryLink && (
          <Link href="/markets">
            Market directory <ArrowRight size={15} />
          </Link>
        )}
      </header>
      <div className="featured-grid">
        {featured.map((market) => (
          <FeaturedCard key={market.key} market={market} />
        ))}
      </div>
    </section>
  );
}

export function MarketBoard({
  category,
  watchlist,
}: {
  category?: string;
  watchlist: boolean;
}) {
  const { favorites, prices, interest, snapshotLoading } = useMarketData();
  const now = useMarketClock();
  const [query, setQuery] = useState("");
  const asset = categories.find(
    (value) => value.toLowerCase() === category?.toLowerCase(),
  );
  const markets = MARKETS.filter(
    (m) =>
      (!asset || m.category === asset) &&
      (!watchlist || favorites.includes(m.key)) &&
      (m.symbol + " " + m.name)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="directory-shell">
      <div className="directory-intro">
        <div>
          <span className="cover-network">
            <i /> Solana devnet
          </span>
          <h1>
            Perpetual markets<span>.</span>
          </h1>
          <p>Crypto, metals, equities and forex. All settled in BRUTE.</p>
        </div>
        <Link className="desk-primary" href="/trade">
          Open terminal <ArrowUpRight size={16} />
        </Link>
      </div>
      <FeaturedMarkets directoryLink={false} />
      <section className="directory-table">
        <header>
          <h2>Market directory</h2>
          <label className="board-search">
            <Search size={15} />
            <input
              aria-label="Filter markets"
              placeholder="Filter markets"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </header>
        <nav aria-label="Market categories" className="category-nav">
          <Link
            href="/markets"
            aria-current={!asset && !watchlist ? "page" : undefined}
          >
            All markets
          </Link>
          <Link
            href="/markets?view=watchlist"
            aria-current={watchlist ? "page" : undefined}
          >
            <Star size={13} />
            Watchlist
          </Link>
          {categories.map((value) => (
            <Link
              key={value}
              href={"/markets?asset=" + value.toLowerCase()}
              aria-current={asset === value && !watchlist ? "page" : undefined}
            >
              {value}
            </Link>
          ))}
        </nav>
        <div className="directory-row directory-labels">
          <span>Instrument</span>
          <span>Asset class</span>
          <span>Last oracle price</span>
          <span>Max. leverage</span>
          <span>Taker fee</span>
          <span />
        </div>
        {markets.map((market) => (
          <div key={market.key} className="directory-item">
            <Link href={marketPath(market)} className="directory-row">
              <span className="coin-id">
                <img src={market.icon} alt="" />
                <span>
                  <strong>{market.name}</strong>
                  <small>{market.symbol} · {openingStatus(interest[market.key], now)}</small>
                </span>
              </span>
              <span>{market.category}</span>
              <span>
                {prices[market.key] ? formatUsd(prices[market.key].price) : snapshotLoading ? <SkeletonValue /> : "—"}
              </span>
              <span>{interest[market.key] ? interest[market.key].maxLeverage + "×" : snapshotLoading ? <SkeletonValue /> : "—"}</span>
              <span>{interest[market.key] ? interest[market.key].feeBps / 100 + "%" : snapshotLoading ? <SkeletonValue /> : "—"}</span>
              <ArrowUpRight size={15} />
            </Link>
            <Favorite market={market} />
          </div>
        ))}
        {!markets.length && (
          <p className="board-empty">
            {watchlist && !favorites.length
              ? "Star a market to save it here."
              : "No markets match your filters."}
          </p>
        )}
      </section>
    </main>
  );
}
