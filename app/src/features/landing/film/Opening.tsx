import { AsciiLens } from "./AsciiLens";
import { SiteNav } from "./SiteNav";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { useSolHistory } from "../hooks";
import { Loom } from "./Visuals";
import { MarketWindow, FilmButton } from "./MarketWindow";

export function Opening({
  history,
}: {
  history: ReturnType<typeof useSolHistory>;
}) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], ["0%", "13%"]);
  return (
    <section id="overview" className="bf-opening" ref={ref}>
      <div className="bf-rails">
        <SiteNav />
        <div className="bf-stripe" aria-hidden="true" />
        <div className="bf-hero-text">
          <div>
            <div className="bf-tag">Solana perpetuals</div>
            <h1>
              <span>Trade global markets</span>
              <span>from one Solana wallet.</span>
            </h1>
          </div>
          <div className="bf-lede">
            <p>
              Go long or short on crypto, stocks, metals and currencies. Size
              your position in BRUTE and settle at a verified Pyth price on
              Solana devnet.
            </p>
            <div className="bf-actions">
              <FilmButton href="/trade/sol-usd">Open terminal</FilmButton>
              <FilmButton dark href="#workflow">
                How it works
              </FilmButton>
            </div>
          </div>
        </div>
        <div className="bf-stripe" aria-hidden="true" />
        <div className="bf-hero-stage">
          <motion.div className="bf-hero-art" style={{ y }}>
            <Loom />
          </motion.div>
          <AsciiLens />
          <div className="bf-hero-preview">
            <MarketWindow history={history} />
          </div>
        </div>
      </div>
    </section>
  );
}
