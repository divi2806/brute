import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { Actions } from "./ui";
export function Close() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 90%", "center 53%"],
  });
  const width = useTransform(scrollYProgress, [0, 1], [0, 1000]);
  return (
    <section className="br-section br-close" ref={ref} id="open-terminal">
      <div className="br-close-top">
        <div className="br-label">Solana devnet</div>
        <h2 className="sr-only">Take a position.</h2>
        <svg viewBox="0 0 1000 156" aria-hidden="true">
          <defs>
            <text
              id="br-close-type"
              x="0"
              y="125"
              textLength="996"
              lengthAdjust="spacingAndGlyphs"
            >
              Take a position.
            </text>
            <pattern
              id="br-type-hatch"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(67)"
            >
              <path d="M0 0V6" stroke="#a0a0a0" strokeWidth="1.5" />
            </pattern>
            <filter id="br-edge" x="-2%" width="104%" y="-12%" height="124%">
              <feMorphology
                in="SourceAlpha"
                operator="dilate"
                radius="1"
                result="outer"
              />
              <feComposite
                in="outer"
                in2="SourceAlpha"
                operator="out"
                result="outline"
              />
              <feFlood floodColor="#ddd" />
              <feComposite in2="outline" operator="in" />
            </filter>
            <clipPath id="br-close-fill">
              <motion.rect
                width={width}
                className="br-scroll-fill"
                height="156"
              />
            </clipPath>
          </defs>
          <use href="#br-close-type" filter="url(#br-edge)" />
          <use href="#br-close-type" fill="url(#br-type-hatch)" />
          <use
            href="#br-close-type"
            fill="#f3f3f3"
            clipPath="url(#br-close-fill)"
          />
        </svg>
        <div className="br-close-actions">
          <p>
            Pick a market, inspect the price and size your first trade with
            devnet collateral.
          </p>
          <Actions secondary="Explore markets" href="/markets" />
        </div>
      </div>
      <footer>
        <div className="br-footer-grid">
          <div>
            <Link className="br-brand" href="/">
              <Image
                unoptimized
                width="30"
                height="30"
                src="/icons/brute.svg"
                alt=""
              />
              Brute
            </Link>
            <p>Perpetual markets on Solana.</p>
          </div>
          {[
            [
              "Exchange",
              ["Markets", "/markets"],
              ["Trade SOL", "/trade/sol-usd"],
              ["Portfolio", "/portfolio"],
            ],
            [
              "Field guide",
              ["Market study", "#sol-study"],
              ["Margin comparison", "#position-sizing"],
              ["Trading sessions", "#market-hours"],
            ],
            [
              "Protocol",
              ["Architecture", "/architecture"],
              ["Settings & faucet", "/settings"],
              ["Pyth feeds", "https://www.pyth.network/price-feeds"],
            ],
          ].map(([title, ...links]) => (
            <nav key={String(title)} aria-label={String(title)}>
              <strong>{title}</strong>
              {links.map((link) => (
                <Link key={link[1]} href={link[1]}>
                  {link[0]}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <svg viewBox="0 0 1000 195" className="br-endmark" aria-hidden="true">
          <text
            x="-4"
            y="191"
            textLength="1008"
            lengthAdjust="spacingAndGlyphs"
          >
            BRUTE
          </text>
        </svg>
      </footer>
    </section>
  );
}
