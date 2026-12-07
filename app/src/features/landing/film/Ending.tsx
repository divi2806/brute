import { AsciiLens } from "./AsciiLens";
import Link from "next/link";
import Image from "next/image";
import { useRef, useState } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { useSolHistory } from "../hooks";
import { FilmButton, MarketWindow } from "./MarketWindow";
import { Cipher, Loom } from "./Visuals";

const columns = [
  {
    label: "Exchange",
    links: [
      ["Terminal", "/trade/sol-usd"],
      ["All markets", "/markets"],
      ["Portfolio", "/portfolio"],
      ["Settings", "/settings"],
    ],
  },
  {
    label: "Markets",
    links: [
      ["Solana", "/trade/sol-usd"],
      ["Bitcoin", "/trade/btc-usd"],
      ["Gold", "/trade/xau-usd"],
      ["Apple", "/trade/aapl-usd"],
    ],
  },
  {
    label: "Trader guide",
    links: [
      ["Market study", "/guide#sol-study"],
      ["Position sizing", "/guide#position-sizing"],
      ["Market hours", "/guide#market-hours"],
      ["Questions", "/guide#questions"],
    ],
  },
  {
    label: "Protocol",
    links: [
      ["Architecture", "/architecture"],
      ["Price formation", "/guide#oracle-pricing"],
      ["Trade lifecycle", "/guide#how-it-works"],
      ["Devnet faucet", "/settings"],
    ],
  },
];
function FooterGroup({ group }: { group: (typeof columns)[number] }) {
  const [cycle, setCycle] = useState(0);
  return (
    <nav
      aria-label={group.label}
      onPointerEnter={() => setCycle((n) => n + 1)}
      onFocusCapture={() => setCycle((n) => n + 1)}
    >
      <strong>{group.label}</strong>
      {group.links.map(([label, path]) => (
        <Link key={path} href={path}>
          <Cipher text={label} cycle={cycle} />
        </Link>
      ))}
    </nav>
  );
}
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
    <>
      <section ref={ref} className="bf-ending" id="field-guide">
        <div className="bf-ending-text">
          <div className="bf-tag">Field guide</div>
          <h2>Let’s talk trading.</h2>
          <p>
            Explore Brute’s markets, trace a position from entry to settlement
            and see what happens when a trade runs low on margin.
          </p>
          <FilmButton href="/guide">Read the guide</FilmButton>
        </div>
        <div className="bf-end-window">
          <MarketWindow history={history} />
        </div>
        <motion.div className="bf-terrain" style={{ y }}>
          <Loom landscape />
        </motion.div>
        <AsciiLens />
      </section>
      <footer className="bf-footer">
        <div className="bf-footer-cols">
          <div className="bf-footer-intro">
            <Link href="#overview" className="bf-brand">
              <Image src="/icons/brute.svg" width={34} height={34} alt="" />
              Brute
            </Link>
            <p>
              Trade global markets from a Solana wallet. Crypto, stocks, metals
              and currencies share one devnet collateral balance.
            </p>
          </div>
          {columns.map((group) => (
            <FooterGroup key={group.label} group={group} />
          ))}
        </div>
        <div className="bf-colophon">
          <span>Brute Exchange · Solana devnet</span>
          <a href="#overview">Back to top ↑</a>
        </div>
      </footer>
    </>
  );
}
