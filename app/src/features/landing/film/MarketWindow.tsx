import Link from "next/link";
import Image from "next/image";
import { useId } from "react";
import { MARKETS } from "@/lib/feeds";
import type { History } from "@/lib/market-history";
import { pct, usd, utc } from "../content/market";
import { ChartSkeleton, SkeletonValue } from "@/components/skeleton";
import { Counter } from "./Visuals";
const figures = (n: number) => usd(n);
const marketLinks = ["SOLUSD", "BTCUSD", "ETHUSD"].map((k) =>
  MARKETS.find((m) => m.key === k)!,
);
export function MarketWindow({
  history,
}: {
  history: History & { archived: boolean; loading: boolean };
}) {
  const id = useId().replace(/:/g, "");
  const bars = history.candles,
    latest = bars[bars.length - 1],
    low = Math.min(...bars.map((b) => b.low)),
    high = Math.max(...bars.map((b) => b.high));
  const line = bars
    .map(
      (bar, i) =>
        (i === 0 ? "M" : "L") +
        ((i * 400) / (bars.length - 1)).toFixed(1) +
        " " +
        (83 - ((bar.close - low) / (high - low || 1)) * 76).toFixed(1),
    )
    .join(" ");
  return (
    <div className="bf-window" role="group" aria-label="SOL market overview">
      <div className="bf-browser" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="bf-screen">
        <div className="bf-dashnav">
          <span className="bf-symbol">
            <Image src="/icons/brute.svg" width={18} height={18} alt="Brute" />
          </span>
          <span>Market overview</span>
          <span>Terminal</span>
          <span>Portfolio</span>
          <small>Solana devnet</small>
        </div>
        <div className="bf-dashhead">
          <strong>Market overview</strong>
          <span>
            SOL / USD <i /> 15 min
          </span>
        </div>
        <div className="bf-paper">
          <div className="bf-dashrow">
            <div>
              <small>
                {!history.loading && history.archived ? "Archived SOL close" : "SOL candle close"}
              </small>
              <div className="bf-quote">
                {history.loading ? <SkeletonValue /> : <Counter value={latest.close} format={figures} />}
                <sub>USD</sub>
              </div>
            </div>
            <div className="bf-statblock">
              <strong>Market statistics</strong>
              <div>
                {[
                  ["Window high", usd(high)],
                  ["Window low", usd(low)],
                  ["Change", pct(latest.close / bars[0].open - 1)],
                ].map(([label, n]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <b>{history.loading ? <SkeletonValue /> : n}</b>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="bf-chartrow">
            <div>
              <strong>Price history</strong>
              <small>15 min closing prices</small>
              {history.loading ? <ChartSkeleton symbol="SOL/USD" compact /> : <svg
                viewBox="0 0 400 88"
                preserveAspectRatio="none"
                role="img"
                aria-label="SOL price history"
              >
                <defs>
                  <linearGradient id={id} x2="0" y2="1">
                    <stop stopColor="#a0a0a0" stopOpacity=".45" />
                    <stop offset="1" stopColor="#aaa" stopOpacity=".05" />
                  </linearGradient>
                </defs>
                <path d={line + " L400 88 L0 88 Z"} fill={"url(#" + id + ")"} />
                <path
                  d={line}
                  fill="none"
                  stroke="#555"
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>}
            </div>
            <div>
              <strong>Listed markets</strong>
              <div className="bf-miniassets">
                {marketLinks.map((m) => (
                  <span key={m.key}>
                    <Image
                      unoptimized
                      src={m.icon}
                      width={13}
                      height={13}
                      alt=""
                    />
                    {m.symbol}
                    <b>{m.maxLeverage}×</b>
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="bf-datafoot">
            <span>{history.loading ? <SkeletonValue /> : history.source}</span>
            <time>{history.loading ? <SkeletonValue /> : utc(latest.time)}</time>
          </div>
        </div>
      </div>
    </div>
  );
}
export function FilmButton({
  href,
  children,
  dark = false,
}: {
  href: string;
  children: string;
  dark?: boolean;
}) {
  const Element = href.startsWith("#") ? "a" : Link;
  return (
    <Element className={"bf-button" + (dark ? " bf-darkbutton" : "")} href={href}>
      {children}
      <span aria-hidden="true">↗</span>
    </Element>
  );
}
