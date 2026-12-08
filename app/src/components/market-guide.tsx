"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  AudioLines,
  ScanLine,
} from "lucide-react";
import candles from "@/lib/sol-february-2025.json";
import { MARKETS } from "@/lib/feeds";
import { formatUsd } from "@/lib/utils";
import { SkeletonValue } from "./skeleton";
import { useMarketData } from "./market-data";
import styles from "./market-guide.module.css";

const candleSource =
  "https://api.exchange.coinbase.com/products/SOL-USD/candles?start=2025-02-01T00:00:00Z&end=2025-03-01T00:00:00Z&granularity=86400";
const nasdaqSource = "https://www.nasdaq.com/market-activity";
const oracleSource = "https://docs.pyth.network/pro/best-practices";
const sol = MARKETS.find((m) => m.key === "SOLUSD")!;
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const deepestDay = candles.reduce((a, b) =>
  a.low / a.open < b.low / b.open ? a : b,
);
const chartFloor =
  Math.floor(Math.min(...candles.map((candle) => candle.low)) / 25) * 25;
const chartCeiling =
  Math.ceil(Math.max(...candles.map((candle) => candle.high)) / 25) * 25;
const chartY = (price: number) =>
  169 - ((price - chartFloor) / (chartCeiling - chartFloor)) * 155;

export function GuideContents() {
  return (
    <nav className={styles.contents} aria-label="Explore this page">
      <span>Inside Brute</span>
      {[
        ["Market study", "sol-study"],
        ["Trading hours", "market-hours"],
        ["Pricing", "oracle-pricing"],
        ["Position sizing", "position-sizing"],
        ["Markets", "listed-title"],
      ].map(([label, id]) => (
        <a key={id} href={"#" + id}>
          {label}
          <ArrowDownRight size={12} />
        </a>
      ))}
    </nav>
  );
}

export function SolStudy() {
  const [day, setDay] = useState(deepestDay.day);
  const candle = candles[day - 1];
  const decline = (1 - candle.low / candle.open) * 100;
  return (
    <section
      id="sol-study"
      className={styles.study}
      aria-labelledby="study-title"
    >
      <div className={styles.folio}>
        <span>Market study</span>
        <span>SOL / USD · February 2025</span>
      </div>
      <div className={styles.studyGrid}>
        <div>
          <h2 id="study-title">How far can SOL fall in a day?</h2>
          <p>
            On February {deepestDay.day}, SOL opened at{" "}
            {formatUsd(deepestDay.open)} and traded as low as{" "}
            {formatUsd(deepestDay.low)} on Coinbase. That was the largest drop
            from a daily open that month.
          </p>
          <p>
            A leveraged long can run short of margin well before the daily
            candle closes. Pick a day to see how much of the move a closing
            price can hide.
          </p>
          <a className={styles.source} href={candleSource}>
            Coinbase Exchange · 28 daily candles <ArrowUpRight size={13} />
          </a>
        </div>
        <figure className={styles.instrument}>
          <figcaption>
            <span>SOL spot price</span>
            <span>USD · Daily</span>
          </figcaption>
          <div className={styles.readout}>
            <b>−{decline.toFixed(2)}%</b>
            <span>
              Open to low
              <br />
              Feb {day}, 2025
            </span>
          </div>
          <svg
            viewBox="0 0 500 196"
            role="img"
            aria-label={`SOL daily candles for February 2025. Selected day ${day}, open ${candle.open}, low ${candle.low}, close ${candle.close} US dollars.`}
          >
            {[chartFloor, (chartFloor + chartCeiling) / 2, chartCeiling].map(
              (price) => (
                <g key={price}>
                  <line
                    x1="6"
                    x2="451"
                    y1={chartY(price)}
                    y2={chartY(price)}
                    stroke="#3e3e3e"
                    strokeDasharray="2 4"
                  />
                  <text x="460" y={chartY(price) + 4}>
                    {price}
                  </text>
                </g>
              ),
            )}
            <rect
              x={4 + (day - 1) * 16}
              y="5"
              width="16"
              height="166"
              fill="#ffffff12"
            />
            {candles.map((c) => {
              const x = 12 + (c.day - 1) * 16;
              const color =
                c.day === day
                  ? "#ffffff"
                  : c.close >= c.open
                    ? "#dedede"
                    : "#888888";
              return (
                <g
                  key={c.day}
                  onPointerDown={() => setDay(c.day)}
                  style={{ cursor: "pointer" }}
                >
                  <line
                    x1={x}
                    x2={x}
                    y1={chartY(c.high)}
                    y2={chartY(c.low)}
                    stroke={color}
                  />
                  <rect
                    x={x - 4.2}
                    width="8.4"
                    y={chartY(Math.max(c.open, c.close))}
                    height={Math.max(
                      1.4,
                      Math.abs(chartY(c.open) - chartY(c.close)),
                    )}
                    fill={color}
                  />
                  <rect
                    x={x - 8}
                    y="3"
                    width="16"
                    height="167"
                    fill="transparent"
                  />
                </g>
              );
            })}
            {[1, 7, 14, 21, 28].map((d) => (
              <text key={d} x={12 + (d - 1) * 16} y="191" textAnchor="middle">
                {String(d).padStart(2, "0")}
              </text>
            ))}
          </svg>
          <label className={styles.scrub}>
            <span>Day in February</span>
            <input
              aria-label="Day in February"
              type="range"
              min="1"
              max="28"
              value={day}
              onChange={(event) => setDay(Number(event.target.value))}
            />
            <output>{String(day).padStart(2, "0")} / 28</output>
          </label>
          <dl className={styles.quoteStrip}>
            {[
              ["Open", candle.open],
              ["High", candle.high],
              ["Low", candle.low],
              ["Close", candle.close],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{formatUsd(Number(value))}</dd>
              </div>
            ))}
          </dl>
        </figure>
      </div>
      <div className={styles.replay}>
        <div>
          <h3>Replay the low at two sizes.</h3>
          <p>
            Start both longs with 100 BRUTE at the Feb {day} open. Apply the
            spot move to Brute’s SOL margin rules, including the opening fee and
            assuming zero funding. This models a price shock using historical
            spot trades.
          </p>
        </div>
        <div className={styles.replayCards}>
          {[2, 5].map((leverage) => {
            const size = 100 * leverage;
            const equity =
              100 - (size * sol.takerFeeBps) / 10000 - (size * decline) / 100;
            const required = (size * sol.maintMarginBps) / 10000;
            return (
              <article key={leverage}>
                <h4>{leverage}× long</h4>
                <strong>{formatUsd(Math.round(equity * 100) / 100)}</strong>
                <span>Modeled equity at the low</span>
                <small>{formatUsd(required)} maintenance</small>
                <b>
                  {equity < required
                    ? "Below maintenance"
                    : "Above maintenance"}
                </b>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function SessionStudy() {
  const [crypto, setCrypto] = useState(false);
  return (
    <section
      id="market-hours"
      className={styles.sessions}
      aria-labelledby="session-title"
    >
      <div className={styles.folio}>
        <span>Market hours</span>
        <span>New York time</span>
      </div>
      <div className={styles.sessionGrid}>
        <div>
          <h2 id="session-title">One wallet. Different market clocks.</h2>
          <p>
            Apple and Tesla have an opening bell. Bitcoin trades through the
            weekend. Both sit in the same terminal, but their price feeds follow
            different schedules.
          </p>
          <p>
            Nasdaq’s regular session runs from 9:30 am to 4 pm on trading days.
            Extended sessions also exist. On Brute, a fresh oracle update
            determines whether an order can execute.
          </p>
          <a className={styles.source} href={nasdaqSource}>
            Nasdaq · Regular session hours <ArrowUpRight size={13} />
          </a>
        </div>
        <figure className={styles.clock}>
          <div
            className={styles.controls}
            aria-label="Reference market schedule"
          >
            {["Nasdaq regular", "Crypto spot"].map((label, i) => (
              <button
                key={label}
                type="button"
                aria-pressed={crypto === Boolean(i)}
                onClick={() => setCrypto(Boolean(i))}
              >
                {label}
              </button>
            ))}
          </div>
          <div className={styles.hours}>
            <b>
              {crypto ? "168" : "32.5"}
              <small> h</small>
            </b>
            <span>{crypto ? "100%" : "19.3%"} of a standard week</span>
          </div>
          <div className={styles.timeline} aria-hidden="true">
            <div className={styles.ticks}>
              <span>00h</span>
              <span>06h</span>
              <span>12h</span>
              <span>18h</span>
              <span>24h</span>
            </div>
            {weekdays.map((name, i) => (
              <div className={styles.day} key={name}>
                <span>{name}</span>
                <div>
                  {(crypto || i < 5) && (
                    <i
                      style={{
                        left: crypto ? 0 : "39.58333%",
                        width: crypto ? "100%" : "27.08333%",
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
          <figcaption>
            {crypto
              ? "Crypto spot markets generally trade around the clock. A venue or its feeds can still go offline."
              : "Five full sessions × 6.5 hours. Holidays and early closes shorten the week."}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

export function OracleGuide() {
  const { prices, snapshotLoading } = useMarketData();
  const [key, setKey] = useState("SOLUSD");
  const market = MARKETS.find((m) => m.key === key)!;
  const quote = prices[key];
  const interval = quote?.conf;
  return (
    <section
      className={styles.oracle}
      id="oracle-pricing"
      aria-labelledby="oracle-title"
    >
      <div className={styles.folio}>
        <span>Price formation</span>
        <span>Brute Perpetuals / Solana</span>
      </div>
      <div className={styles.intro}>
        <h2 id="oracle-title">Which price fills your order?</h2>
        <p>
          The terminal shows what is trading on Hyperliquid alongside the Pyth
          price Brute uses on Solana. Follow the two prices from the screen to
          the transaction.
        </p>
      </div>
      <div className={styles.lanes}>
        <article>
          <AudioLines size={27} />
          <h3>The reference book</h3>
          <p>
            Each row groups resting bids or asks at a price on Hyperliquid. The
            Trades tab shows completed transactions there. Its spread tells you
            how far apart that venue’s best bid and ask are.
          </p>
          <Link href="/trade/sol-usd">
            Inspect SOL depth <ArrowUpRight size={13} />
          </Link>
        </article>
        <article>
          <ScanLine size={27} />
          <h3>The execution price</h3>
          <p>
            Brute reads the Pyth account for the instrument you chose. It checks
            the receiver, feed identity, verification level, publication time
            and confidence before it records the entry price.
          </p>
          <a href={oracleSource}>
            Pyth · Using price feeds <ArrowUpRight size={13} />
          </a>
        </article>
      </div>
      <div className={styles.packet}>
        <label>
          Inspect a feed
          <select value={key} onChange={(e) => setKey(e.target.value)}>
            {MARKETS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.symbol}
              </option>
            ))}
          </select>
        </label>
        <dl>
          <div>
            <dt>Last Pyth price</dt>
            <dd>{quote ? formatUsd(quote.price) : snapshotLoading ? <SkeletonValue /> : "Awaiting feed"}</dd>
          </div>
          <div>
            <dt>Confidence ± USD</dt>
            <dd>
              {interval == null
                ? (snapshotLoading ? <SkeletonValue /> : "—")
                : new Intl.NumberFormat("en-US", {
                    maximumSignificantDigits: 4,
                  }).format(interval)}
            </dd>
          </div>
          <div>
            <dt>Published · UTC</dt>
            <dd>
              {quote
                ? new Date(quote.publishTime * 1000)
                    .toISOString()
                    .slice(0, 19)
                    .replace("T", " ")
                : snapshotLoading ? <SkeletonValue /> : "—"}
            </dd>
          </div>
        </dl>
      </div>
      <p className={styles.method}>
        A {market.symbol} update older than 60 seconds fails the program’s
        freshness check. The program also rejects a reported confidence interval
        whose half-width exceeds 50 whole basis points of the quoted price. The
        snapshot above shows the latest feed update this browser has received.
      </p>
      <aside
        className={styles.fxNote}
        aria-label="Foreign exchange market context"
      >
        <div>
          <span>Global FX turnover</span>
          <strong>
            $9.5T <small>/ day</small>
          </strong>
        </div>
        <div>
          <h3>How much of FX does one book show?</h3>
          <p>
            The BIS measured $9.5 trillion in daily turnover across global
            over-the-counter FX markets in April 2025. A EUR/USD order book in
            the terminal shows bids and offers for one perpetual contract on one
            venue. Its depth tells you how much is quoted at each price right
            now.
          </p>
          <a
            className={styles.source}
            href="https://www.bis.org/publications/qr-202512/global-fx-markets-when-hedging-takes-centre-stage"
          >
            BIS Quarterly Review · December 2025 <ArrowUpRight size={13} />
          </a>
        </div>
      </aside>
    </section>
  );
}
