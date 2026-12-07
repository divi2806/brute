"use client";

import { LandingQuotes } from "@/features/landing/hooks";
import Link from "next/link";
import { Primer } from "@/features/landing/Primer";
import { MarketStory } from "@/features/landing/MarketStory";
import { Outcomes } from "@/features/landing/Outcomes";
import { PriceFormation } from "@/features/landing/PriceFormation";
import { Lifecycle } from "@/features/landing/Lifecycle";
import { Terms } from "@/features/landing/Terms";
import { Sessions } from "@/features/landing/Sessions";
import { Faq } from "@/features/landing/Faq";
import { Close } from "@/features/landing/Close";
import "@/features/landing/landing.css";

export function FieldGuide() {
  return (
    <LandingQuotes>
      <main className="br-landing">
        <header className="br-intro">
          <div className="br-label">Brute field guide</div>
          <h1>Trading on Brute.</h1>
          <p>
            Explore how margin, market prices and settlement work on Solana
            devnet.
          </p>
          <Link className="br-source" href="/">
            Back to Brute ↗
          </Link>
        </header>
        <Primer />
        <MarketStory />
        <Outcomes />
        <PriceFormation />
        <Lifecycle />
        <Terms />
        <Sessions />
        <Faq />
        <Close />
      </main>
    </LandingQuotes>
  );
}
