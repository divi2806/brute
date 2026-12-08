"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Cipher } from "./Visuals";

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
      ["Market study", "/#sol-study"],
      ["Position sizing", "/#position-sizing"],
      ["Market hours", "/#market-hours"],
      ["Questions", "/#questions"],
    ],
  },
  {
    label: "Protocol",
    links: [
      ["Architecture", "/architecture"],
      ["Price formation", "/#oracle-pricing"],
      ["Trade lifecycle", "/#how-it-works"],
      ["Devnet faucet", "/settings#faucet"],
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
      {group.links.map(([label, path]) => {
        const Element = path.includes("#") ? "a" : Link;
        return (
          <Element key={path} href={path}>
            <Cipher text={label} cycle={cycle} />
          </Element>
        );
      })}
    </nav>
  );
}
export function SiteFooter() {
  const pathname = usePathname();
  if (pathname === "/trade" || pathname.startsWith("/trade/")) return null;

  return (
    <div className="bf-film bf-footer-frame">
      <footer className="bf-footer">
        <div className="bf-footer-cols">
          <div className="bf-footer-intro">
            <Link href="/" className="bf-brand">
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
          <a href="#brute-top">Back to top ↑</a>
        </div>
      </footer>
    </div>
  );
}
