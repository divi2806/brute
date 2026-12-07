"use client";

import Link from "next/link";
import { LandingQuotes } from "./hooks";
import { Primer } from "./Primer";
import { MarketStory } from "./MarketStory";
import { Outcomes } from "./Outcomes";
import { PriceFormation } from "./PriceFormation";
import { Lifecycle } from "./Lifecycle";
import { Terms } from "./Terms";
import { Sessions } from "./Sessions";
import { Faq } from "./Faq";
import { SiteNav } from "./film/SiteNav";
import "./landing.css";
import "./guide.css";

const chapters = [
  ["primer", "Perpetuals"],
  ["sol-study", "Market study"],
  ["position-sizing", "Position sizing"],
  ["oracle-pricing", "Price formation"],
  ["how-it-works", "Trade lifecycle"],
  ["listed-title", "Market directory"],
  ["market-hours", "Market hours"],
  ["questions", "Questions"],
];

export function GuideChapters({ standalone = false }: { standalone?: boolean }) {
  const Title = standalone ? "h1" : "h2";
  return (
    <div className="br-landing bf-chapters">
      <div className="bf-guide-index" id="guide-index">
        <div className="bf-tag">Trader guide</div>
        <Title>Inside a Brute trade.</Title>
        <nav aria-label="Guide chapters">
          {chapters.map(([id, label]) => <a href={"#" + id} key={id}>{label}<span aria-hidden="true">↗</span></a>)}
        </nav>
      </div>
      <Primer />
      <MarketStory />
      <Outcomes />
      <PriceFormation />
      <Lifecycle />
      <Terms />
      <Sessions />
      <Faq />
      <div className="bf-guide-return" id="open-terminal">
        <a href="#guide-index">↑ All chapters</a>
        <Link className="bf-button" href="/trade/sol-usd">Open terminal ↗</Link>
      </div>
    </div>
  );
}

export function FieldGuide() {
  return (
    <LandingQuotes>
      <main className="bf-film bf-editorial">
        <SiteNav />
        <GuideChapters standalone />
      </main>
    </LandingQuotes>
  );
}
