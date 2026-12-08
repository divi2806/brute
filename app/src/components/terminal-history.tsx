"use client";

import { SkeletonRows } from "./skeleton";
import { ArrowUpRight, History } from "lucide-react";
import { useEffect, useState } from "react";
import { formatPnl, formatUsd } from "@/lib/utils";

type Fill = {
  id: string;
  eventType: string;
  signature: string;
  side: string | null;
  sizeUsd: string | null;
  entryPrice: string | null;
  exitPrice: string | null;
  pnlUsd: string | null;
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
  return (
    <section
      className="activity-body terminal-fills"
      aria-label="Trade history"
    >
      <header className="activity-heading">
        <h3>Trade history</h3>
        <span className="activity-context">{symbol}</span>
      </header>
      {owner && !error && fills === null ? (
        <SkeletonRows label="Loading trade history" columns={4} />
      ) : !owner || error || !fills?.length ? (
        <p className="activity-empty" role="status">
          <History size={18} />
          {!owner
            ? "Connect a wallet to see your trades."
            : error
              ? "Indexed trade history is unavailable."
              : "No indexed trades for this market."}
        </p>
      ) : (
        <table className="fill-table">
          <thead>
            <tr>
              <th>Trade</th>
              <th>Fill price</th>
              <th>Size</th>
              <th>Price P&amp;L</th>
              <th>
                <span className="sr-only">Receipt</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {fills.map((fill) => {
              const event =
                fill.eventType === "POSITION_OPENED"
                  ? "Opened"
                  : fill.eventType === "POSITION_CLOSED"
                    ? "Closed"
                    : "Liquidated";
              const price = fill.exitPrice ?? fill.entryPrice;
              const pnl = fill.pnlUsd === null ? null : Number(fill.pnlUsd);
              return (
                <tr key={fill.id}>
                  <th scope="row">
                    <strong>
                      {event}{" "}
                      <span data-tone={fill.side?.toLowerCase()}>
                        {fill.side?.toLowerCase()}
                      </span>
                    </strong>
                    {fill.blockTime && (
                      <time dateTime={fill.blockTime}>
                        {new Date(fill.blockTime).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "UTC",
                          hourCycle: "h23",
                        })}{" "}
                        UTC
                      </time>
                    )}
                  </th>
                  <td>{price === null ? "—" : formatUsd(Number(price))}</td>
                  <td>
                    {fill.sizeUsd === null
                      ? "—"
                      : formatUsd(Number(fill.sizeUsd))}
                  </td>
                  <td
                    data-tone={
                      pnl ? (pnl > 0 ? "positive" : "negative") : undefined
                    }
                  >
                    {pnl === null ? "—" : formatPnl(pnl)}
                  </td>
                  <td>
                    <a
                      href={
                        "https://explorer.solana.com/tx/" +
                        fill.signature +
                        "?cluster=devnet"
                      }
                      target="_blank"
                      rel="noreferrer"
                      aria-label={
                        "View transaction for " +
                        event.toLowerCase() +
                        " " +
                        symbol +
                        " on Solana Explorer"
                      }
                    >
                      <ArrowUpRight size={16} />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
