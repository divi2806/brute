"use client";

import { SkeletonRows, SkeletonValue } from "./skeleton";
import Link from "next/link";
import { type Interest, usableSettlementQuote } from "@/lib/market-snapshot";
import { useMarketClock } from "./market-data";
import { marketPath } from "@/lib/market-path";
import React, { useEffect, useState, useCallback, useMemo } from "react";
import { Connection } from "@solana/web3.js";
import type { AnchorWallet } from "@/lib/privy-signer";
import { getProgram, pdas, closeBrutePosition, withdrawBrute, BRUTE_MINT } from "@/lib/brute-client";
import { MARKETS, type MarketConfig } from "@/lib/feeds";
import { formatBrute, formatUsd, MICRO, truncateAddress } from "@/lib/utils";
import { Coins, Loader2, ArrowUpRight, TrendingUp, ShieldAlert, Award } from "lucide-react";

interface PortfolioProps {
  connection: Connection;
  wallet: AnchorWallet;
  interest: Record<string, Interest>;
  balanceReady: boolean;
  balanceLoading: boolean;
  internalCollateral: number;
  onNavigate: (tab: "trade" | "portfolio") => void;
  onRefresh: () => Promise<void>;
}

type UIPosition = {
  market: MarketConfig;
  side: "long" | "short";
  sizeUsd: number;
  collateralUsd: number;
  entryPrice: number;
  openedAt: number;

};

export function PortfolioPage({
  connection,
  wallet,
  interest,
  balanceReady,
  balanceLoading,
  internalCollateral,
  onNavigate,
  onRefresh,
}: PortfolioProps) {
  const [activeTab, setActiveTab] = useState<"positions" | "overview" | "stats">("positions");
  const [subTab, setSubTab] = useState<"all" | "activity" | "highlights">("all");
  
  const [accountPositions, setPositions] = useState<UIPosition[]>([]);
  const now = useMarketClock();
  const positions = useMemo(() => accountPositions.map(position => {
    const market = interest[position.market.key];
    const quote = market?.oracle;
    const currentPrice = usableSettlementQuote(quote, now) ? quote.price : null;
    const sign = position.side === "long" ? 1 : -1;
    const pnl = currentPrice === null ? null : sign * position.sizeUsd * (currentPrice / position.entryPrice - 1);
    const liqPrice = market ? Math.max(0, position.entryPrice * (1 - sign * (position.collateralUsd / position.sizeUsd - market.maintenanceBps / 10000))) : null;
    return { ...position, currentPrice, pnl, liqPrice };
  }), [accountPositions, interest, now]);
  const [positionsReady, setPositionsReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("100");
  const [withdrawing, setWithdrawing] = useState(false);
  const [activity, setActivity] = useState<any[] | null>();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchPositions = useCallback(async () => {
    if (!wallet) return;
    setErrorMsg(null);
    try {
      const program = getProgram(connection, wallet);
      const addresses = MARKETS.map(market => pdas.position(wallet.publicKey, pdas.market(market)));
      const accounts = await (program.account as any).position.fetchMultiple(addresses);
      const fetched: UIPosition[] = [];
      for (const [index, market] of MARKETS.entries()) {
        const position = accounts[index];
        if (!position) continue;
        fetched.push({
          market, side: position.side === 0 ? "long" : "short",
          sizeUsd: Number(position.sizeUsd) / MICRO, collateralUsd: Number(position.collateralUsd) / MICRO,
          entryPrice: Number(position.entryPriceMicroUsd) / MICRO, openedAt: Number(position.openedAt),
        });
      }
      setPositions(fetched);
      setPositionsReady(true);
    } catch (err) {
      setPositionsReady(false);
      console.error("Error fetching positions:", err);
      setErrorMsg("Failed to read on-chain position state.");
    } finally {
      setLoading(false);
    }
  }, [connection, wallet]);

  const fetchActivity = useCallback(async () => {
    try {
      const response = await fetch(`/api/trades?address=${wallet.publicKey.toBase58()}&limit=25`, {
        cache: "no-store", signal: AbortSignal.timeout(15000),
      });
      const payload = await response.json();
      setActivity(response.ok && Array.isArray(payload.trades) ? payload.trades : null);
    } catch {
      setActivity(null);
    }
  }, [wallet]);

  useEffect(() => {
    fetchPositions();
    fetchActivity();
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchPositions();
        void fetchActivity();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [fetchPositions, fetchActivity]);

  const totalMargin = positions.reduce((sum, pos) => sum + pos.collateralUsd, 0);
  const totalPnl = positionsReady && positions.every(pos => pos.pnl !== null)
    ? positions.reduce((sum, pos) => sum + (pos.pnl ?? 0), 0) : null;
  const netAccountValue = balanceReady && totalPnl !== null ? internalCollateral + totalMargin + totalPnl : null;
  const settlements = activity?.filter(item => item.eventType === "POSITION_CLOSED" || item.eventType === "POSITION_LIQUIDATED");
  const maintenanceKnown = positionsReady && positions.every(pos => interest[pos.market.key]);

  const handleClose = async (market: MarketConfig) => {
    setClosingKey(market.key);
    setErrorMsg(null);
    try {
      if (!usableSettlementQuote(interest[market.key]?.oracle, Date.now() / 1000)) throw new Error("Waiting for a fresh settlement price.");
      await closeBrutePosition({ connection, wallet, market });
      await fetchPositions();
      await onRefresh();
    } catch (err: any) {
      console.error("Error closing position:", err);
      setErrorMsg(err.message || "Failed to close position.");
    } finally {
      setClosingKey(null);
    }
  };

  const handleWithdraw = async () => {
    setWithdrawing(true);
    setErrorMsg(null);
    try {
      await withdrawBrute({ connection, wallet, amount: Number(withdrawAmount) });
      await onRefresh();
      await fetchPositions();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to withdraw collateral.");
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="soft-enter flex flex-col gap-6">
      <div className="account-strip"><span className="eyebrow">Connected account</span><span>{truncateAddress(wallet.publicKey.toBase58(), 6)}</span></div>
      <div className="portfolio-summary grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-muted/30 p-5">
          <p className="text-xs text-muted-foreground">Net Account Value</p>
          <p className="text-2xl font-bold font-mono tracking-tight mt-1">{loading || balanceLoading ? <SkeletonValue /> : netAccountValue === null ? "—" : formatUsd(netAccountValue)}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Collateral + Margin + PnL</p>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-5">
          <p className="text-xs text-muted-foreground">Free Collateral</p>
          <p className="text-2xl font-bold font-mono tracking-tight mt-1 text-primary">{balanceReady ? formatBrute(internalCollateral) : balanceLoading ? <SkeletonValue /> : "—"}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Available to open positions</p>
          <div className="mt-3 flex gap-2">
            <input
              aria-label="Withdraw collateral"
              inputMode="decimal"
              value={withdrawAmount}
              onChange={(event) => setWithdrawAmount(event.target.value)}
              className="min-h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
            <button
              disabled={!balanceReady || withdrawing || !(Number(withdrawAmount) > 0) || Number(withdrawAmount) > internalCollateral}
              onClick={handleWithdraw}
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-border bg-muted px-3 text-xs font-semibold text-foreground hover:bg-muted/80 disabled:opacity-50"
            >
              {withdrawing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Withdraw"}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-5">
          <p className="text-xs text-muted-foreground">Active Position Margin</p>
          <p className="text-2xl font-bold font-mono tracking-tight mt-1">{positionsReady ? formatUsd(totalMargin) : loading ? <SkeletonValue /> : "—"}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Locked as collateral</p>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-5">
          <p className="text-xs text-muted-foreground">Unrealized P&L</p>
          <p className="text-2xl font-bold font-mono tracking-tight mt-1 text-neutral-700">
            {loading ? <SkeletonValue /> : totalPnl === null ? "—" : (totalPnl >= 0 ? "+" : "") + formatUsd(totalPnl)}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Current active positions P&L</p>
        </div>
      </div>

      <nav aria-label="Portfolio sections" className="portfolio-tabs">
        {(["positions", "overview", "stats"] as const).map(tab => (
          <button key={tab} aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)}>
            {tab === "positions" ? "Positions & activity" : tab === "overview" ? "Account details" : "Statistics"}
          </button>
        ))}
      </nav>

      {/* Tab Contents */}
      {activeTab === "positions" && (
        <div className="flex flex-col gap-4">
          {/* Subtabs */}
          <div className="flex gap-2 bg-muted/40 p-1 rounded-md max-w-xs self-start">
            <button
              onClick={() => setSubTab("all")}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                subTab === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All positions
            </button>
            <button
              onClick={() => setSubTab("activity")}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                subTab === "activity" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Activity
            </button>
            <button
              onClick={() => setSubTab("highlights")}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                subTab === "highlights" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Highlights
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
              {errorMsg}
            </div>
          )}

          {/* Subtab Body */}
          {subTab === "all" ? (
            loading ? (
              <SkeletonRows label="Loading portfolio positions" columns={4} />
            ) : !positionsReady ? (
              <button className="board-empty" onClick={fetchPositions}>Retry position lookup</button>
            ) : positions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 border border-border/60 bg-muted/10 rounded-xl text-center p-6">
                <div className="h-16 w-16 rounded-full bg-muted/40 border border-border flex items-center justify-center mb-4">
                  <Coins className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold tracking-tight">No Open Positions</h3>
                <p className="text-sm text-muted-foreground max-w-sm mt-1">
                  You don’t have any active perpetual contracts. Deposit collateral and head over to the trading terminal to start.
                </p>
                <button
                  onClick={() => onNavigate("trade")}
                  className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground shadow hover:bg-primary/90 transition-all"
                >
                  Go to Trading Terminal
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border bg-muted/30">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-xs text-muted-foreground uppercase tracking-wider font-semibold">
                      <th className="p-4 font-semibold">Pair</th>
                      <th className="p-4 font-semibold text-right">Pos Size</th>
                      <th className="p-4 font-semibold text-right">Collateral</th>
                      <th className="p-4 font-semibold text-right">Open Price</th>
                      <th className="p-4 font-semibold text-right">Current / Liq Price</th>
                      <th className="p-4 font-semibold text-right">Margin Ratio</th>
                      <th className="p-4 font-semibold text-right">Gross P&L</th>
                      <th className="p-4 font-semibold text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                  {positions.map((pos) => (
                    <tr key={pos.market.key} className="border-b border-border/40 hover:bg-muted/10 transition-all font-mono text-[13px]">
                        <td className="p-4 flex items-center gap-2">
                          <span className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            "bg-neutral-500/10 text-neutral-700 border border-neutral-500/20"
                          }`}>
                            {pos.side}
                          </span>
                          <img src={pos.market.icon} className="h-4 w-4 rounded-full border border-border/40" alt={pos.market.symbol} />
                          <Link href={marketPath(pos.market)} className="font-sans font-semibold text-foreground hover:underline">{pos.market.symbol}</Link>
                        </td>
                        <td className="p-4 text-right text-foreground">{formatUsd(pos.sizeUsd)}</td>
                        <td className="p-4 text-right">{formatUsd(pos.collateralUsd)}</td>
                        <td className="p-4 text-right text-muted-foreground">{formatUsd(pos.entryPrice)}</td>
                        <td className="p-4 text-right">
                          <span className="text-foreground">{pos.currentPrice === null ? "Awaiting oracle" : formatUsd(pos.currentPrice)}</span>
                          <span className="block text-[10px] text-neutral-800/90 font-medium">Est. liq. {pos.liqPrice === null ? "—" : formatUsd(pos.liqPrice)}</span>
                        </td>
                        <td className="p-4 text-right">
                          {pos.pnl === null ? "—" : ((pos.collateralUsd + pos.pnl) / pos.sizeUsd * 100).toFixed(2) + "%"}
                        </td>
                        <td className="p-4 text-right font-bold text-neutral-700">
                          <div>{pos.pnl === null ? "—" : (pos.pnl >= 0 ? "+" : "") + formatUsd(pos.pnl)}</div>
                          <div className="text-[10px] opacity-80">{pos.pnl === null ? "" : (pos.pnl / pos.collateralUsd * 100).toFixed(2) + "%"}</div>
                        </td>
                        <td className="p-4 text-center">
                          <button
                            disabled={closingKey !== null || pos.currentPrice === null}
                            onClick={() => handleClose(pos.market)}
                            className="inline-flex h-8 items-center justify-center gap-2 rounded bg-neutral-500/15 border border-neutral-500/30 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-500 hover:text-white transition-all disabled:opacity-50"
                          >
                            {closingKey === pos.market.key ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              pos.currentPrice !== null ? "Close" : "Awaiting oracle"
                            )}
                          </button>
                        </td>
                      </tr>
                  ))}
                  </tbody>
                </table>
              </div>
            )
          ) : subTab === "activity" ? (
            <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
              {activity === undefined ? <SkeletonRows label="Loading wallet history" columns={2} /> : !activity?.length ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  {activity ? "No indexed wallet transactions yet." : "Wallet history unavailable."}
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {activity.map((item) => (
                    <a
                      key={item.id ?? item.signature}
                      href={`https://explorer.solana.com/tx/${item.signature}?cluster=devnet`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-4 p-4 text-xs hover:bg-muted/20"
                    >
                      <div>
                        <p className="font-semibold capitalize text-foreground">{item.eventType?.toLowerCase().replaceAll("_", " ") ?? item.instruction}</p>
                        <p className="mt-1 font-mono text-muted-foreground">
                          {truncateAddress(item.signature, 8)}
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <p className={item.eventType || "text-neutral-700"}>{item.eventType ? "Indexed" : item.status}</p>
                        <p className="mt-1 text-muted-foreground">slot {item.slot}</p>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground border border-border border-dashed rounded-lg">
              {activity === undefined ? <SkeletonRows label="Loading settlements" columns={2} /> : settlements?.length ? settlements.map(item => (
                <a key={item.id} className="flex justify-between px-5 py-2" href={`https://explorer.solana.com/tx/${item.signature}?cluster=devnet`} target="_blank" rel="noreferrer">
                  <span>{item.marketSymbol} · {item.eventType === "POSITION_LIQUIDATED" ? "Liquidated" : "Closed"}</span>
                  <span>Settlement {item.settlementUsd == null ? "—" : formatBrute(Number(item.settlementUsd))} ↗</span>
                </a>
              )) : activity ? "No settlements in your latest 25 events." : "Wallet history unavailable."}
            </div>
          )}
        </div>
      )}

      {activeTab === "overview" && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/20 p-6 flex flex-col gap-4">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Coins className="h-5 w-5 text-primary" />
              Collateral Breakdown
            </h3>
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-sm py-1 border-b border-border/40">
                <span className="text-muted-foreground">BRUTE Mint</span>
                <span className="font-mono text-xs">{BRUTE_MINT ? truncateAddress(BRUTE_MINT.toBase58(), 6) : "Not Configured"}</span>
              </div>
              <div className="flex justify-between text-sm py-1 border-b border-border/40">
                <span className="text-muted-foreground">Wallet Collateral Account</span>
                <span className="font-mono text-xs">{truncateAddress(pdas.user(wallet.publicKey).toBase58(), 6)}</span>
              </div>
              <div className="flex justify-between text-sm py-1">
                <span className="text-muted-foreground">Network</span>
                <span className="text-neutral-700 font-semibold flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-neutral-400 animate-pulse" />
                  Solana devnet
                </span>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/20 p-6 flex flex-col gap-4">
            <h3 className="font-bold text-base flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-neutral-800" />
              Margin Health
            </h3>
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-sm py-1 border-b border-border/40">
                <span className="text-muted-foreground">Committed margin</span>
                <span className="font-mono">{positionsReady ? formatUsd(totalMargin) : loading ? <SkeletonValue /> : "—"}</span>
              </div>
              <div className="flex justify-between text-sm py-1 border-b border-border/40">
                <span className="text-muted-foreground">Required maintenance margin</span>
                <span className="font-mono">{maintenanceKnown ? formatUsd(positions.reduce((sum, pos) => sum + pos.sizeUsd * interest[pos.market.key].maintenanceBps / 10000, 0)) : "—"}</span>
              </div>
              <div className="flex justify-between text-sm py-1">
                <span className="text-muted-foreground">Account Leverage</span>
                <span className="font-mono">{loading || balanceLoading ? <SkeletonValue /> : netAccountValue === null ? "—" : positions.length > 0 && netAccountValue > 0 ? `${(positions.reduce((sum, pos) => sum + pos.sizeUsd, 0) / netAccountValue).toFixed(2)}x` : "0.0x"}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "stats" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-muted/25 p-5 flex items-center gap-4">
            <Award className="h-10 w-10 text-primary opacity-80" />
            <div>
              <p className="text-xs text-muted-foreground">Recent indexed events</p>
              <p className="text-xl font-bold font-mono tracking-tight">{activity === undefined ? <SkeletonValue /> : activity?.length ?? "—"}</p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-5 flex items-center gap-4">
            <TrendingUp className="h-10 w-10 text-neutral-700 opacity-80" />
            <div>
              <p className="text-xs text-muted-foreground">Open P&L</p>
              <p className="text-xl font-bold font-mono tracking-tight text-neutral-700">
                {loading ? <SkeletonValue /> : totalPnl === null ? "—" : (totalPnl >= 0 ? "+" : "") + formatUsd(totalPnl)}
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-5 flex items-center gap-4">
            <Coins className="h-10 w-10 text-neutral-700 opacity-80" />
            <div>
              <p className="text-xs text-muted-foreground">Open Positions</p>
              <p className="text-xl font-bold font-mono tracking-tight">{positionsReady ? positions.length : loading ? <SkeletonValue /> : "—"}</p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-5 flex items-center gap-4">
            <Loader2 className="h-10 w-10 text-neutral-800 opacity-80" />
            <div>
              <p className="text-xs text-muted-foreground">Avg. Leverage</p>
              <p className="text-xl font-bold font-mono tracking-tight">
                {loading ? <SkeletonValue /> : !positionsReady ? "—" : positions.length > 0
                  ? `${(positions.reduce((sum, pos) => sum + pos.sizeUsd / pos.collateralUsd, 0) / positions.length).toFixed(2)}x`
                  : "0.00x"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
