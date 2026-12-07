import Image from "next/image";
import Link from "next/link";
import { MARKETS } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";
import { ArrowUpRight } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { RevealText } from "@/components/reveal-text";
import { Actions, Ledger, Source } from "./ui";
import { usd, pct, utc, sol, sources } from "./content/market";
import { useSolHistory } from "./hooks";

export function Hero() {
  const { candles, source, archived } = useSolHistory();
  const plot = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(880);
  useEffect(() => {
    if (!plot.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const end = width - 58;
  const last = candles.length - 1;
  const [hover, setHover] = useState<number | null>(null);
  const [progress, setProgress] = useState(1);
  const ref = useRef<HTMLElement>(null);
  const visible = useInView(ref);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!visible || reduced) {
      setProgress(1);
      return;
    }
    let frame = 0;
    let start: number | null = null;
    function draw(now: number) {
      start ??= now;
      const t = Math.min(1, (now - start) / 1550);
      setProgress(t);
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [visible, reduced]);
  const high = Math.max(...candles.map((c) => c.high)),
    low = Math.min(...candles.map((c) => c.low));
  const x = (i: number) => 10 + (i / last) * (end - 10);
  const y = (v: number) => 168 - ((v - low) / (high - low || 1)) * 150;
  const path = candles
    .map((c, i) => (i ? "L" : "M") + x(i) + " " + y(c.close))
    .join(" ");
  const index = Math.min(last, hover ?? Math.floor(progress * last));
  const selected = candles[index];
  const recent = candles[last];
  const dayChange = recent.close / candles[0].open - 1;
  const sourceUrl =
    source === "Coinbase spot"
      ? sources.coinbase
      : source === "Hyperliquid perp"
        ? sources.depth
        : sources.benchmarks;
  return (
    <section className="br-section br-hero" id="overview">
      <header className="br-hero-copy">
        <h1 aria-label="Trade global markets from one Solana wallet.">
          <span aria-hidden="true">
            <RevealText text="Trade global markets" step={110} />
            <br className="br-title-break" />{" "}
            <RevealText text="from one" delay={330} step={110} />{" "}
            <span className="br-title-group">
              <RevealText text="Solana wallet." delay={550} step={110} />
            </span>
          </span>
        </h1>
        <p>
          Go long or short on crypto, metals, currencies and stocks with BRUTE
          collateral on Solana devnet.
        </p>
        <Actions />
      </header>
      <figure ref={ref} className="br-tape">
        <figcaption className="br-strip">
          <span className="br-market">
            <Image unoptimized src={sol.icon} alt="" width="21" height="21" />{" "}
            SOL / USD
          </span>
          <span>15 MIN CANDLES · USD</span>
        </figcaption>
        <div className="br-plot-grid">
          <div
            className="br-price-plot"
            tabIndex={0}
            role="group"
            aria-label="Explore SOL closing prices with the left and right arrow keys"
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                setHover(
                  Math.max(
                    0,
                    Math.min(
                      last,
                      (hover ?? last) + (e.key === "ArrowLeft" ? -1 : 1),
                    ),
                  ),
                );
              }
            }}
          >
            <svg
              ref={plot}
              viewBox={"0 0 " + width + " 200"}
              preserveAspectRatio="none"
              role="img"
              aria-label={
                "SOL closing prices from " +
                utc(candles[0].time) +
                " to " +
                utc(recent.time)
              }
              onPointerLeave={() => setHover(null)}
              onPointerMove={(e) => {
                if (progress < 1) return;
                const r = e.currentTarget.getBoundingClientRect();
                setHover(
                  Math.max(
                    0,
                    Math.min(
                      last,
                      Math.round(
                        ((((e.clientX - r.left) / r.width) * width - 10) /
                          (end - 10)) *
                          last,
                      ),
                    ),
                  ),
                );
              }}
            >
              <defs>
                <clipPath id="br-draw">
                  <rect
                    width={x(hover === null ? index : last) + 1}
                    height="200"
                  />
                </clipPath>
              </defs>
              {[high, (high + low) / 2, low].map((v, i) => (
                <g key={i}>
                  <line
                    x1="12"
                    x2={end}
                    y1={y(v)}
                    y2={y(v)}
                    className="br-gridline"
                  />
                  <text x={end + 8} y={y(v) + 4}>
                    {v.toFixed(2)}
                  </text>
                </g>
              ))}
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                vectorEffect="non-scaling-stroke"
                clipPath="url(#br-draw)"
              />
              {hover !== null && (
                <line
                  x1={x(index)}
                  x2={x(index)}
                  y1="8"
                  y2="176"
                  className="br-cursor"
                />
              )}
              <circle
                cx={x(index)}
                cy={y(selected.close)}
                r="3.2"
                fill="currentColor"
              />
              {(hover !== null || progress < 1) && (
                <text
                  x={Math.min(end - 30, x(index) + 8)}
                  y={Math.max(14, y(selected.close) - 8)}
                >
                  {usd(selected.close)}
                </text>
              )}
            </svg>
            <div className="br-axis">
              <span>{utc(candles[0].time)}</span>
              <span>{utc(recent.time)}</span>
            </div>
          </div>
          <motion.div
            animate={{ opacity: progress < 1 ? 0.55 : 1 }}
            className="br-plot-aside"
          >
            <div className="br-label">
              {hover === null
                ? archived
                  ? "Archived candle close"
                  : "Latest candle close"
                : "Selected candle"}
            </div>
            <strong>
              {usd(hover === null ? recent.close : selected.close)}
            </strong>
            <span className="br-mono">
              {hover === null
                ? pct(dayChange) + " over window"
                : utc(selected.time)}
            </span>
            <Ledger
              rows={[
                ["Window high", usd(high)],
                ["Window low", usd(low)],
              ]}
            />
          </motion.div>
        </div>
        <div className="br-caption">
          <Source href={sourceUrl}>{source}</Source>
          <span>Candle start times in UTC</span>
        </div>
      </figure>
      <nav className="br-instruments" aria-label="Open a market">
        {["SOLUSD", "BTCUSD", "ETHUSD", "AAPLUSD", "TSLAUSD"]
          .map((key) => MARKETS.find((m) => m.key === key)!)
          .map((m) => (
            <Link key={m.key} href={marketPath(m)}>
              <Image unoptimized src={m.icon} width="16" height="16" alt="" />
              {m.name}
              <ArrowUpRight size={12} />
            </Link>
          ))}
      </nav>
    </section>
  );
}
