"use client";

import Link from "next/link";
import Image from "next/image";
import { Rolling } from "./Visuals";
import { FilmButton } from "./MarketWindow";

export function SiteNav() {
  return (
    <header className="bf-nav">
      <Link className="bf-brand" href="/#overview">
        <Image src="/icons/brute.svg" alt="" width={32} height={32} />
        Brute
      </Link>
      <nav aria-label="Landing navigation">
        {[
          ["Workflow", "/#workflow"],
          ["Margin", "/#margin"],
          ["Markets", "/markets"],
          ["Guide", "/#primer"],
        ].map(([s, h]) => (
          <a href={h} key={h}>
            <Rolling>{s}</Rolling>
          </a>
        ))}
      </nav>
      <div className="bf-nav-actions">
        <Link className="bf-nav-guide" href="/architecture">
          Protocol
        </Link>
        <FilmButton href="/trade/sol-usd">Open terminal</FilmButton>
      </div>
    </header>
  );
}
