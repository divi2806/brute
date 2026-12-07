import { MARKETS } from "@/lib/feeds";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { receipt, move, usd, pct } from "../content/market";
import { FilmButton } from "./MarketWindow";
import { pointerLight } from "./Visuals";

export function Comparison() {
  return (
    <section id="margin" className="bf-comparison bf-pad">
      <div className="bf-tag">Margin study</div>
      <h2>
        One market move.
        <br />
        Two different positions.
      </h2>
      <div className="bf-pair">
        {[2, 5].map((lev, i) => {
          const r = receipt(lev, move);
          return (
            <article
              key={lev}
              className={"bf-plan " + (i ? "bf-plan-lit" : "bf-plan-black")}
              onPointerMove={pointerLight}
            >
              <div className="bf-plan-gloss" aria-hidden="true" />
              <div className="bf-plan-ink">
                <div className="bf-card-label">{lev}× SOL LONG</div>
                <h3>
                  {usd(r.size).replace(".00", "")}
                  <span>exposure</span>
                </h3>
                <p>
                  100 BRUTE of margin at the February 24, 2025 open. SOL fell{" "}
                  {pct(move).slice(1)} to its session low.
                </p>
                <b>At the low</b>
                <ul>
                  {[
                    r.fee.toFixed(2) + " BRUTE opening fee",
                    r.maintenance.toFixed(2) + " BRUTE maintenance",
                    r.equity.toFixed(2) + " BRUTE remaining equity",
                    r.eligible
                      ? "Below the liquidation threshold"
                      : "Above the liquidation threshold",
                  ].map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
                <FilmButton href="/guide#position-sizing">
                  Inspect the numbers
                </FilmButton>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
export function Mechanics() {
  const ref = useRef<HTMLHeadingElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 95%", "end 52%"],
  });
  const fill = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  return (
    <section className="bf-mechanics bf-pad" id="mechanics">
      <div className="bf-tag">Inside Brute</div>
      <motion.h2
        ref={ref}
        style={{ backgroundSize: useTransform(fill, (v) => v + " 100%") }}
      >
        One collateral balance across global markets, with a clear view of the
        price, fees and margin behind every position.
      </motion.h2>
      <div className="bf-matrix">
        <article className="bf-proof bf-textured" onPointerMove={pointerLight}>
          <strong>{MARKETS.length}</strong>
          <p>listed perpetual markets</p>
        </article>
        <article className="bf-proof">
          <strong>4</strong>
          <p>asset classes</p>
          <span aria-hidden="true">⌗</span>
        </article>
        <article className="bf-detail">
          <p>
            Read external bids, asks and trades beside the price chart. Brute
            checks a signed Pyth price when the transaction executes on Solana.
          </p>
          <div>
            <b>Price formation</b>
            <a href="/guide#oracle-pricing">See the reference book ↗</a>
          </div>
        </article>
        <article className="bf-detail">
          <p>
            Set aside BRUTE as margin, choose an exposure and follow the
            position through settlement. Price changes, fees and funding
            determine the result.
          </p>
          <div>
            <b>Position lifecycle</b>
            <a href="/guide#how-it-works">Follow a sample trade ↗</a>
          </div>
        </article>
        <article className="bf-proof">
          <strong>60s</strong>
          <p>maximum oracle age</p>
          <span aria-hidden="true">◷</span>
        </article>
        <article
          className="bf-proof bf-textured bf-textured-end"
          onPointerMove={pointerLight}
        >
          <strong>24/7</strong>
          <p>crypto reference market hours</p>
        </article>
      </div>
    </section>
  );
}
