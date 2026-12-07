import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

const button = cva("br-button", {
  variants: { kind: { primary: "br-primary", outline: "br-outline" } },
});
export function Actions({
  secondary = "How it works",
  href = "#how-it-works",
}: {
  secondary?: string;
  href?: string;
}) {
  return (
    <div className="br-actions">
      <Link className={cn(button({ kind: "primary" }))} href="/trade/sol-usd">
        Open terminal <ArrowUpRight size={16} />
      </Link>
      <Link className={cn(button({ kind: "outline" }))} href={href}>
        {secondary}
      </Link>
    </div>
  );
}
export function Heading({ label, children }: { label: string; children: string }) {
  return (
    <>
      <div className="bf-chapter-label"><a href="#guide-index">Trader guide</a><span aria-hidden="true">/</span><span>{label}</span></div>
      <h2>{children}</h2>
    </>
  );
}
export function Ledger({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="br-ledger">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Source({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a className="br-source" href={href}>
      {children}
      <ArrowUpRight size={12} />
    </a>
  );
}
