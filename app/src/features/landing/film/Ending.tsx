import { AsciiLens } from "./AsciiLens";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { useSolHistory } from "../hooks";
import { FilmButton, MarketWindow } from "./MarketWindow";
import { Loom } from "./Visuals";

export function Ending({
  history,
}: {
  history: ReturnType<typeof useSolHistory>;
}) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [38, -45]);
  return (
    <section ref={ref} className="bf-ending" id="field-guide">
      <div className="bf-ending-text">
        <div className="bf-tag">Field guide</div>
        <h2>Let’s talk trading.</h2>
        <p>
          Explore Brute’s markets, trace a position from entry to settlement
          and see what happens when a trade runs low on margin.
        </p>
        <FilmButton href="#primer">Read the guide</FilmButton>
      </div>
      <div className="bf-end-window">
        <MarketWindow history={history} />
      </div>
      <motion.div className="bf-terrain" style={{ y }}>
        <Loom landscape />
      </motion.div>
      <AsciiLens />
    </section>
  );
}
