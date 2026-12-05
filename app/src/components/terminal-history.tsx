"use client";

import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/utils";

type Fill = {
  id: string;
  eventType: string;
  signature: string;
  side: string | null;
  sizeUsd: string | null;
  blockTime: string | null;
};

export function TerminalHistory({
  owner,
  symbol,
}: {
  owner?: string;
  symbol: string;
}) {
  const [fills, setFills] = useState<Fill[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const params = new URLSearchParams({ address: owner!, market: symbol });
        const response = await fetch("/api/trades?" + params, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(8000),
          ]),
        });
        const data = await response.json();
        if (
          !response.ok ||
          data.source !== "postgres-indexed-anchor-events" ||
          !Array.isArray(data.trades)
        )
          throw new Error("History unavailable");
        if (!controller.signal.aborted) {
          setFills(
            data.trades.filter((item: Fill) =>
              item.eventType.startsWith("POSITION_"),
            ),
          );
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 20000);
      }
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [owner, symbol]);
  if (!owner || error || !fills?.length)
    return (
      <p className="position-empty">
        {!owner
          ? "Connect a wallet to see your trades."
          : error
            ? "Indexed trade history is unavailable."
            : fills
              ? "No indexed trades for this market."
              : "Loading trades…"}
      </p>
    );
  return (
    <div className="terminal-fills">
      {fills.map((fill) => (
        <a
          key={fill.id}
          href={
            "https://explorer.solana.com/tx/" +
            fill.signature +
            "?cluster=devnet"
          }
          target="_blank"
          rel="noreferrer"
        >
          <strong>
            {fill.eventType.replace("POSITION_", "").toLowerCase()} ·{" "}
            {fill.side}
          </strong>
          <span>
            {fill.sizeUsd === null ? "—" : formatUsd(Number(fill.sizeUsd))}
          </span>
          <time>
            {fill.blockTime ? new Date(fill.blockTime).toLocaleString() : "—"}
          </time>
        </a>
      ))}
    </div>
  );
}
