"use client";

import Link from "next/link";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { MARKETS, type MarketConfig } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";
import { type Interest, usableSettlementQuote } from "@/lib/market-snapshot";
import { formatUsd } from "@/lib/utils";

type Props = {
  selected: MarketConfig;
  interest: Record<string, Interest>;
  now: number;
};

export function MarketSwitcher({ selected, interest, now }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  const selectedRules = interest[selected.key];
  const needle = query.trim().toLowerCase();
  const matches = MARKETS.filter((m) =>
    [m.symbol, m.key, m.name, m.category].some((field) =>
      field.toLowerCase().includes(needle),
    ),
  );

  useEffect(() => {
    if (!open) return;
    search.current?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      className="market-switcher"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Escape") {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const rows = Array.from(
            event.currentTarget.querySelectorAll<HTMLAnchorElement>("nav a"),
          );
          const index = rows.indexOf(
            document.activeElement as HTMLAnchorElement,
          );
          const next =
            event.key === "ArrowDown"
              ? index + 1
              : (index < 0 ? rows.length : index) - 1;
          rows[(next + rows.length) % rows.length]?.focus();
        }
      }}
    >
      <h1>
        <button
          type="button"
          ref={trigger}
          className="instrument-switch"
          aria-label={`Select market, currently ${selected.symbol}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setQuery("");
            setOpen(!open);
          }}
        >
          <img src={selected.icon} alt="" />
          <strong>{selected.symbol.split("/")[0]}</strong>
          {selectedRules && now * 1000 - selectedRules.checkedAt < 60000 && (
            <span>{selectedRules.maxLeverage}×</span>
          )}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </h1>
      <div id={id} className="market-dropdown" data-open={open} inert={!open}>
        <label className="market-filter">
          <Search size={16} aria-hidden="true" />
          <input
            ref={search}
            type="search"
            value={query}
            placeholder="Find a market"
            aria-label="Find a market"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter")
                root.current
                  ?.querySelector<HTMLAnchorElement>("nav a")
                  ?.click();
            }}
          />
        </label>
        <div className="market-columns">
          <span>Brute markets</span>
          <span>Pyth oracle</span>
        </div>
        <nav aria-label="Brute perpetual markets">
          {matches.map((m) => {
            const market = interest[m.key];
            const current = market && now * 1000 - market.checkedAt < 60000;
            const oracle = current ? market.oracle : null;
            const usable = usableSettlementQuote(oracle, now);
            const status = !current
              ? "Unavailable"
              : !market.active || market.paused
                ? "Paused"
                : !oracle
                  ? "No oracle"
                  : !usable
                    ? "Awaiting oracle"
                    : "Live";
            return (
              <Link
                href={marketPath(m)}
                key={m.key}
                aria-current={m.key === selected.key ? "page" : undefined}
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                <img src={m.icon} alt="" />
                <span className="market-identity">
                  <strong>
                    {m.symbol}
                    {m.key === selected.key && <Check size={13} />}
                  </strong>
                  <small>{m.name}</small>
                </span>
                <span className="market-quote">
                  <strong>
                    {usable && oracle ? formatUsd(oracle.price) : "—"}
                  </strong>
                  <small>{status}</small>
                </span>
              </Link>
            );
          })}
          {!matches.length && <p role="status">No matching markets</p>}
        </nav>
      </div>
    </div>
  );
}
