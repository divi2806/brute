"use client";

import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Layers,
  CandlestickChart,
  LayoutGrid,
  WalletCards,
  BookOpen,
  Settings2,
  House,
  ArrowUpRight,
} from "lucide-react";
import { useMarketData } from "./market-data";
import { useCollateral } from "./use-collateral";
import { marketPath } from "@/lib/market-path";
import { MetricMini } from "./metric-mini";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Coins,
  AlertCircle,
  CheckCircle,
  Loader2,
  X,
  Bot,
  Target,
} from "lucide-react";
import { CustomWalletConnect } from "@/components/custom-wallet";
import { Button } from "@/components/button";
import { MARKETS, getMarketStatus, type MarketConfig } from "@/lib/feeds";
import {
  BRUTE_MINT,
  closeBrutePosition,
  depositBrute,
  withdrawBrute,
  openBrutePosition,
  pdas,
  getProgram,
} from "@/lib/brute-client";
import { formatBrute, formatUsd, MICRO, truncateAddress } from "@/lib/utils";

import { triggerMessage, type TriggerIntent } from "@/lib/trigger-intent";
import { useWallet } from "@solana/wallet-adapter-react";
import { TerminalHistory } from "./terminal-history";
import { useReferenceStats } from "./reference-stats";
import { referenceSymbol } from "@/lib/reference-market";
import { MarketDepth } from "./market-depth";
import { TradingChart } from "@/components/chart";

function validAmount(value: string) {
  return (
    /^\d*(?:\.\d{0,6})?$/.test(value) &&
    Number(value) > 0 &&
    Number.isSafeInteger(Math.round(Number(value) * MICRO))
  );
}

const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

type Side = "long" | "short";
type TriggerOrder = {
  id: string;
  type: "TAKE_PROFIT" | "STOP_LOSS";
  side: "LONG" | "SHORT";
  marketKey: string;
  marketSymbol: string;
  triggerPrice: string;
  status: string;
  executedSignature?: string | null;
  failureReason?: string | null;
};

export function TradingTerminal({ selected }: { selected: MarketConfig }) {
  const { publicKey } = useWallet();
  return (
    <MarketSession
      key={selected.key + (publicKey?.toBase58() ?? "")}
      selected={selected}
    />
  );
}

function MarketSession({ selected }: { selected: MarketConfig }) {
  const { signMessage } = useWallet();
  const stats = useReferenceStats(referenceSymbol(selected));
  const [marketsOpen, setMarketsOpen] = useState(false);
  const marketMenu = useRef<HTMLDialogElement>(null);
  const {
    connection,
    wallet,
    internalCollateral,
    balanceReady,
    refreshAccount,
  } = useCollateral();
  const { prices, interest, priceStreamStatus } = useMarketData();
  const [panel, setPanel] = useState<
    "position" | "history" | "triggers" | "signal"
  >("position");
  const [mobilePanel, setMobilePanel] = useState<
    "chart" | "depth" | "order" | "account"
  >("chart");
  const [ticket, setTicket] = useState<"order" | "funds">("order");

  const [side, setSide] = useState<Side>("long");
  const [collateral, setCollateral] = useState("");
  const [leverage, setLeverage] = useState(1);
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [takeProfitPrice, setTakeProfitPrice] = useState("");
  const [stopLossPrice, setStopLossPrice] = useState("");

  const [activePosition, setActivePosition] = useState<any>(null);
  const [canCreateTriggers, setCanCreateTriggers] = useState(false);
  const [ordersUnavailable, setOrdersUnavailable] = useState(false);
  const [triggerOrders, setTriggerOrders] = useState<TriggerOrder[]>([]);
  const [orderConfirmOpen, setOrderConfirmOpen] = useState(false);
  const orderDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (orderConfirmOpen && wallet) orderDialog.current?.showModal();
  }, [orderConfirmOpen, wallet]);

  const [agentSignal, setAgentSignal] = useState<any>(null);
  const signalRequest = useRef(0);
  const [agentLoading, setAgentLoading] = useState(false);
  const [loadingPosition, setLoadingPosition] = useState(!!wallet);
  const [positionUnavailable, setPositionUnavailable] = useState(false);
  const posRequest = useRef(0);
  const actionLock = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: "success" | "error" | "info";
  } | null>(null);

  const notional = Number(collateral || 0) * leverage;
  const selectedPrice = prices[selected.key]?.price ?? 0;
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() / 1000), 3000);
    return () => window.clearInterval(timer);
  }, []);
  const quote = prices[selected.key];
  const chain = interest[selected.key];
  const rules = chain && now * 1000 - chain.checkedAt < 60000 ? chain : null;
  const maxLeverage = rules?.maxLeverage ?? 1;
  const settlement = rules?.oracle;
  const canSettle =
    !!settlement &&
    now - settlement.publishTime <= 60 &&
    now - settlement.publishTime >= -2 &&
    settlement.price > 0 &&
    Number.isFinite(settlement.conf) &&
    settlement.conf! <= settlement.price * 0.005;
  const selectedPriceAge = quote ? now - quote.publishTime : Infinity;
  const selectedMarketStatus = getMarketStatus(
    selected,
    quote?.publishTime,
    now,
  );
  const selectedPriceReady =
    !!quote &&
    quote.price > 0 &&
    selectedPriceAge >= -2 &&
    selectedPriceAge <= 60 &&
    selectedMarketStatus.isOpen &&
    Number.isFinite(quote.conf) &&
    quote.conf! <= quote.price * 0.005;
  const quoteStatus = selectedPriceReady
    ? "Open"
    : quote
      ? selectedPriceAge > 60
        ? selectedMarketStatus.isOpen
          ? "Oracle stale"
          : selectedMarketStatus.label
        : "Wide confidence"
      : priceStreamStatus === "polling"
        ? "Unavailable"
        : "Connecting";
  const margin = Number(collateral);
  const nextLong = (rules?.long ?? 0) + (side === "long" ? notional : 0);
  const nextShort = (rules?.short ?? 0) + (side === "short" ? notional : 0);
  const nextInterest = nextLong + nextShort;
  const riskLimit =
    nextInterest > 500000
      ? "Open interest limit"
      : nextInterest >= 10000 &&
          Math.floor((Math.abs(nextLong - nextShort) / nextInterest) * 10000) >
            7000
        ? "Market skew limit"
        : null;
  const orderReady =
    selectedPriceReady &&
    canSettle &&
    rules?.active &&
    !rules.paused &&
    balanceReady &&
    !positionUnavailable &&
    !riskLimit &&
    leverage <= maxLeverage &&
    validAmount(collateral) &&
    Number.isFinite(margin) &&
    margin > 0 &&
    margin <= internalCollateral &&
    notional <= 50000 &&
    !activePosition &&
    !loadingPosition;
  function orderLabel() {
    if (!rules) return "Market account unavailable";
    if (!rules.active || rules.paused) return "Trading paused";
    if (!canSettle) return "Awaiting settlement oracle";
    if (!balanceReady || positionUnavailable) return "Account unavailable";
    if (loadingPosition) return "Loading position";
    if (activePosition) return "Position already open";
    if (!validAmount(collateral)) return "Enter collateral";
    if (riskLimit) return riskLimit;
    if (margin > internalCollateral) return "Insufficient collateral";
    if (notional > 50000) return "Position exceeds $50,000";
    if (!selectedPriceReady) return quoteStatus;
    return "Open " + side.toUpperCase();
  }
  const marketInterest = interest[selected.key];
  const totalInterest = marketInterest
    ? marketInterest.long + marketInterest.short
    : null;
  const selectedConfidence = settlement?.conf ?? 0;
  const selectedConfidenceBps =
    settlement && settlement.price > 0 && selectedConfidence > 0
      ? (selectedConfidence / settlement.price) * 10_000
      : 0;
  const entryFee = rules
    ? Math.floor((notional * MICRO * rules.feeBps) / 10000) / MICRO
    : 0;
  const liquidationPrice =
    rules && settlement && canSettle && notional > 0
      ? side === "long"
        ? settlement.price *
          (1 -
            (Number(collateral) -
              entryFee -
              notional * ((rules?.maintenanceBps ?? 0) / 10000)) /
              notional)
        : settlement.price *
          (1 +
            (Number(collateral) -
              entryFee -
              notional * ((rules?.maintenanceBps ?? 0) / 10000)) /
              notional)
      : 0;
  const health = useMemo(() => {
    if (!Number(collateral) || !notional) return 0;
    return (Number(collateral) / notional) * 100;
  }, [collateral, notional]);

  const refreshActivePosition = useCallback(async () => {
    if (!wallet) {
      setActivePosition(null);
      return;
    }
    const request = ++posRequest.current;
    setLoadingPosition(true);
    try {
      const program = getProgram(connection, wallet);
      const marketPda = pdas.market(selected);
      const posPda = pdas.position(wallet.publicKey, marketPda);
      const posData = await (program.account as any).position.fetchNullable(
        posPda,
      );
      if (request !== posRequest.current) return;
      setPositionUnavailable(false);
      setActivePosition(posData);
    } catch {
      if (request !== posRequest.current) return;
      setPositionUnavailable(true);
      setActivePosition(null);
    } finally {
      if (request === posRequest.current) setLoadingPosition(false);
    }
  }, [connection, wallet, selected]);

  const refreshTriggerOrders = useCallback(async () => {
    if (!wallet) {
      setTriggerOrders([]);
      setOrdersUnavailable(false);
      return;
    }
    try {
      const response = await fetch(
        `/api/orders?owner=${wallet.publicKey.toBase58()}&status=ACTIVE`,
        {
          cache: "no-store",
        },
      );
      if (!response.ok) throw new Error("Trigger orders unavailable");
      const payload = await response.json();
      setOrdersUnavailable(Boolean(payload.warning));
      setCanCreateTriggers(payload.canCreate === true);
      setTriggerOrders(Array.isArray(payload.orders) ? payload.orders : []);
    } catch (error) {
      setOrdersUnavailable(true);
      setTriggerOrders([]);
    }
  }, [wallet]);

  const submitTrigger = useCallback(
    async (intent: TriggerIntent) => {
      if (!signMessage)
        throw new Error("Connect a wallet that supports message signing.");
      const bytes = await signMessage(
        new TextEncoder().encode(triggerMessage(intent)),
      );
      const response = await fetch("/api/orders", {
        method: intent.action === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...intent,
          signature: btoa(String.fromCharCode(...bytes)),
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || "Trigger order unavailable.");
      return String(payload.order.id);
    },
    [signMessage],
  );

  const createTriggerOrder = useCallback(
    async (type: "TAKE_PROFIT" | "STOP_LOSS", triggerPrice: number) => {
      if (!wallet) throw new Error("Connect wallet first.");
      if (!activePosition)
        throw new Error("Open a position before placing TP/SL.");
      if (!Number.isFinite(triggerPrice) || triggerPrice <= 0)
        throw new Error("Enter a valid trigger price.");

      const id = await submitTrigger({
        action: "create",
        owner: wallet.publicKey.toBase58(),
        marketKey: selected.key,
        type,
        side: Number(activePosition.side) === 0 ? "LONG" : "SHORT",
        triggerPrice,
        sizeUsd: Number(activePosition.sizeUsd) / MICRO,
        position: pdas
          .position(wallet.publicKey, pdas.market(selected))
          .toBase58(),
        openedAt: Number(activePosition.openedAt),
        timestamp: Date.now(),
      });
      await refreshTriggerOrders();
      return id;
    },
    [activePosition, refreshTriggerOrders, selected, wallet, submitTrigger],
  );

  useEffect(() => {
    refreshActivePosition();
    refreshTriggerOrders();
    if (!wallet) return;
    const timer = setInterval(() => {
      if (!document.hidden && !actionLock.current) {
        refreshActivePosition();
        refreshTriggerOrders();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [refreshActivePosition, refreshTriggerOrders, wallet]);

  async function runAction(
    action: () => Promise<string>,
    successMessage: string,
  ) {
    if (actionLock.current) return;
    actionLock.current = true;
    setIsBusy(true);
    setMessage(null);
    try {
      const signature = await action();
      setMessage({
        text: `${successMessage} · ${truncateAddress(signature, 6)}`,
        type: "success",
      });
      await refreshAccount();
      await refreshActivePosition();
      await refreshTriggerOrders();
    } catch (error: any) {
      setMessage({
        text: error?.message || "Transaction failed.",
        type: "error",
      });
    } finally {
      actionLock.current = false;
      setIsBusy(false);
    }
  }

  const handleQuickClose = async () => {
    if (!wallet) return;
    runAction(
      async () => closeBrutePosition({ connection, wallet, market: selected }),
      "Position Closed Successfully",
    );
  };

  const refreshAgentSignal = useCallback(async () => {
    const request = ++signalRequest.current;
    setAgentLoading(true);
    try {
      const response = await fetch("/api/agent/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketKey: selected.key }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.signal || payload.source !== "opencode")
        throw new Error(payload.error || "Signal unavailable.");
      if (request === signalRequest.current) setAgentSignal(payload);
    } catch (error: any) {
      if (request !== signalRequest.current) return;
      setAgentSignal(null);
      setMessage({
        type: "error",
        text: error?.message || "Live analysis is unavailable.",
      });
    } finally {
      if (request === signalRequest.current) setAgentLoading(false);
    }
  }, [selected.key]);

  return (
    <main className="terminal-shell" data-mobile-panel={mobilePanel}>
      {message && (
        <div
          className={`mb-6 flex items-start gap-2.5 rounded-lg border p-4 text-xs font-mono transition-all ${
            message.type === "success"
              ? "border-neutral-500/30 bg-neutral-500/10 text-neutral-700"
              : message.type === "error"
                ? "border-neutral-500/30 bg-neutral-500/10 text-neutral-700"
                : "border-primary/30 bg-primary/10 text-primary"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
          )}
          <div role="status" className="flex-1 break-all">
            {message.text}
          </div>
          <button
            onClick={() => setMessage(null)}
            className="text-muted-foreground hover:text-foreground text-[10px] uppercase font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {orderConfirmOpen && wallet && (
        <dialog
          ref={orderDialog}
          className="wallet-dialog order-dialog"
          aria-labelledby="order-title"
          onCancel={() => setOrderConfirmOpen(false)}
        >
          <div className="wallet-sheet">
            <div className="flex items-start justify-between gap-4 border-b border-border/50 pb-3">
              <div>
                <p className="text-xs uppercase text-muted-foreground">
                  Confirm market order
                </p>
                <h2 id="order-title" className="mt-1 text-lg font-bold">
                  {side.toUpperCase()} {selected.symbol}
                </h2>
              </div>
              <button
                aria-label="Close confirmation"
                onClick={() => setOrderConfirmOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Oracle price</span>
                <span>
                  {canSettle && settlement
                    ? formatUsd(settlement.price)
                    : "Unavailable"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Feed age</span>
                <span>
                  {settlement
                    ? `${Math.max(0, now - settlement.publishTime).toFixed(1)}s`
                    : "syncing"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Confidence</span>
                <span>
                  {selectedConfidence > 0
                    ? `${formatUsd(selectedConfidence)} (${selectedConfidenceBps.toFixed(2)} bps)`
                    : "pending"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Notional</span>
                <span>{notional > 0 ? formatUsd(notional) : "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Margin</span>
                <span>{formatBrute(Number(collateral || 0))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Est. liquidation</span>
                <span>
                  {liquidationPrice > 0 ? formatUsd(liquidationPrice) : "---"}
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-neutral-500/20 bg-neutral-500/10 p-3 text-[11px] text-neutral-800">
              Your order settles at the verified Pyth price when the transaction
              executes. The final price can change before confirmation.
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="secondary"
                className="h-10"
                onClick={() => setOrderConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isBusy || !orderReady}
                className="h-10 font-bold bg-neutral-700 text-white hover:bg-neutral-800"
                onClick={() => {
                  setOrderConfirmOpen(false);
                  runAction(async () => {
                    if (
                      !orderReady ||
                      !settlement ||
                      Date.now() / 1000 - settlement.publishTime > 60 ||
                      Date.now() / 1000 - quote.publishTime > 60
                    )
                      throw new Error("Fresh Pyth price still loading.");
                    return openBrutePosition({
                      connection,
                      wallet,
                      market: selected,
                      side,
                      collateral: Number(collateral),
                      leverage,
                    });
                  }, "Position Opened Successfully");
                }}
              >
                Confirm
              </Button>
            </div>
          </div>
        </dialog>
      )}

      <div className="terminal-layout">
        <aside className="trade-rail" aria-label="Workspace navigation">
          <Link href="/" aria-label="Brute home" className="rail-brand">
            <img src="/icons/brute.svg" alt="" />
          </Link>
          {(
            [
              [House, "/", "Home"],
              [LayoutGrid, "/markets", "Markets"],
              [CandlestickChart, marketPath(selected), "Trade"],
              [WalletCards, "/portfolio", "Portfolio"],
              [BookOpen, "/guide", "Field guide"],
              [Settings2, "/settings", "Settings"],
            ] as const
          ).map(([Icon, href, label]) => (
            <Link
              key={label}
              href={href}
              aria-label={label}
              title={label}
              aria-current={label === "Trade" ? "page" : undefined}
            >
              <Icon size={22} strokeWidth={1.65} />
            </Link>
          ))}
        </aside>
        <div className="terminal-instrument">
          <button
            className="instrument-switch"
            aria-label="Select market"
            onClick={() => {
              setMarketsOpen(true);
              marketMenu.current?.showModal();
            }}
          >
            <img src={selected.icon} alt="" />
            <h1>{selected.symbol.split("/")[0]}</h1>
            {rules && <span>{maxLeverage}×</span>}
            <ChevronDown size={16} />
          </button>
          <dl className="instrument-facts">
            <div>
              <dt>Mark / 24h</dt>
              <dd>
                {stats ? formatUsd(stats.mark) : "—"}{" "}
                {stats && (
                  <small className={stats.change >= 0 ? "up" : "down"}>
                    {stats.change >= 0 ? "↗" : "↘"}{" "}
                    {Math.abs(stats.change).toFixed(2)}%
                  </small>
                )}
              </dd>
            </div>
            <div>
              <dt>Volume 24h</dt>
              <dd>{stats ? compactUsd.format(stats.volume) : "—"}</dd>
            </div>
            <div>
              <dt>Open interest</dt>
              <dd>{stats ? compactUsd.format(stats.interest) : "—"}</dd>
            </div>
            <div>
              <dt>Funding rate 1h</dt>
              <dd className={stats && stats.funding < 0 ? "down" : "up"}>
                {stats
                  ? (stats.funding > 0 ? "+" : "") +
                    stats.funding.toFixed(4) +
                    "%"
                  : "—"}
              </dd>
            </div>
          </dl>
          <span className="reference-label">
            <b>Brute devnet</b>Hyperliquid reference
          </span>
          <dialog
            ref={marketMenu}
            className="wallet-dialog market-switch-dialog"
            aria-label="Select market"
            onClose={() => setMarketsOpen(false)}
            onClick={(e) => {
              if (e.target === marketMenu.current) marketMenu.current.close();
            }}
          >
            {marketsOpen && (
              <div className="wallet-sheet">
                <header>
                  <h2>Select market</h2>
                  <button
                    aria-label="Close markets"
                    onClick={() => marketMenu.current?.close()}
                  >
                    <X size={18} />
                  </button>
                </header>
                {MARKETS.map((m) => (
                  <Link
                    href={marketPath(m)}
                    key={m.key}
                    aria-current={m.key === selected.key ? "page" : undefined}
                    onClick={() => marketMenu.current?.close()}
                  >
                    <img src={m.icon} alt="" />
                    <strong>{m.symbol}</strong>
                    <span>{m.name}</span>
                  </Link>
                ))}
              </div>
            )}
          </dialog>
        </div>
        <nav className="mobile-desk-nav" aria-label="Terminal panels">
          {(
            [
              ["chart", "Chart"],
              ["depth", "Market data"],
              ["order", "Trade"],
              ["account", "Account"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={mobilePanel === id}
              onClick={() => setMobilePanel(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="terminal-analysis">
          <TradingChart
            key={selected.key}
            marketKey={selected.key}
            symbol={selected.symbol}
            currentPrice={selectedPriceReady ? selectedPrice : 0}
            currentPriceTime={selectedPriceReady ? quote.publishTime : 0}
            activePosition={activePosition}
          />

          <div className="account-workbench">
            <nav className="desk-tabs" aria-label="Market account panels">
              {(
                [
                  ["position", "Positions"],
                  ["history", "Trade history"],
                  ["triggers", "Trigger orders"],
                  ["signal", "Signal"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={panel === id}
                  onClick={() => setPanel(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
            {panel === "history" && (
              <TerminalHistory
                owner={wallet?.publicKey.toBase58()}
                symbol={selected.symbol}
              />
            )}
            {panel === "position" && (
              <div className="rounded-xl border border-border bg-muted/30 p-5">
                <h3 className="text-sm font-semibold mb-3 tracking-tight">
                  Active {selected.symbol} Position
                </h3>
                {wallet && positionUnavailable ? (
                  <p className="position-empty">
                    Position account unavailable.{" "}
                    <button onClick={refreshActivePosition}>Retry</button>
                  </p>
                ) : wallet ? (
                  <PositionWidget
                    market={selected}
                    currentPrice={selectedPriceReady ? selectedPrice : 0}
                    onClose={handleQuickClose}
                    isBusy={isBusy}
                    pos={activePosition}
                    loading={loadingPosition}
                    marketOpen={canSettle}
                  />
                ) : (
                  <p className="position-empty">
                    <Layers size={19} />
                    Connect a wallet to see your position.
                  </p>
                )}
              </div>
            )}
            {panel === "triggers" && (
              <div className="rounded-xl border border-border bg-muted/30 p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
                      <Target className="h-4 w-4 text-primary" />
                      TP / SL Automation
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {wallet && !canCreateTriggers
                        ? "Auto close is unavailable on this deployment."
                        : "Set a trigger for an open position and authorize it with your wallet."}
                    </p>
                  </div>
                  <span className="rounded-md border border-primary/20 bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">
                    Devnet keeper
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border/60 bg-background/40 p-3">
                    <label
                      className="text-[11px] font-semibold text-muted-foreground"
                      htmlFor="take-profit-price"
                    >
                      Take profit
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="take-profit-price"
                        inputMode="decimal"
                        placeholder={
                          selectedPrice
                            ? formatUsd(
                                selectedPrice * (side === "long" ? 1.03 : 0.97),
                              )
                            : "Trigger price"
                        }
                        value={takeProfitPrice}
                        onChange={(event) =>
                          setTakeProfitPrice(event.target.value)
                        }
                        className="min-h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      />
                      <Button
                        className="h-10 px-3 text-xs"
                        disabled={
                          !wallet ||
                          !activePosition ||
                          !canCreateTriggers ||
                          !signMessage ||
                          ordersUnavailable ||
                          isBusy
                        }
                        onClick={() =>
                          runAction(async () => {
                            const id = await createTriggerOrder(
                              "TAKE_PROFIT",
                              Number(takeProfitPrice),
                            );
                            setTakeProfitPrice("");
                            return id;
                          }, "Take Profit Order Created")
                        }
                      >
                        Add
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-border/60 bg-background/40 p-3">
                    <label
                      className="text-[11px] font-semibold text-muted-foreground"
                      htmlFor="stop-loss-price"
                    >
                      Stop loss
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        id="stop-loss-price"
                        inputMode="decimal"
                        placeholder={
                          selectedPrice
                            ? formatUsd(
                                selectedPrice * (side === "long" ? 0.97 : 1.03),
                              )
                            : "Trigger price"
                        }
                        value={stopLossPrice}
                        onChange={(event) =>
                          setStopLossPrice(event.target.value)
                        }
                        className="min-h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      />
                      <Button
                        className="h-10 px-3 text-xs"
                        disabled={
                          !wallet ||
                          !activePosition ||
                          !canCreateTriggers ||
                          !signMessage ||
                          ordersUnavailable ||
                          isBusy
                        }
                        onClick={() =>
                          runAction(async () => {
                            const id = await createTriggerOrder(
                              "STOP_LOSS",
                              Number(stopLossPrice),
                            );
                            setStopLossPrice("");
                            return id;
                          }, "Stop Loss Order Created")
                        }
                        variant="secondary"
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {triggerOrders.filter(
                    (order) => order.marketKey === selected.key,
                  ).length ? (
                    triggerOrders
                      .filter((order) => order.marketKey === selected.key)
                      .map((order) => (
                        <div
                          key={order.id}
                          className="flex items-center justify-between gap-3 rounded-md border border-border/50 bg-background/35 px-3 py-2 font-mono text-[11px]"
                        >
                          <div>
                            <span className={"text-neutral-700"}>
                              {order.type === "TAKE_PROFIT" ? "TP" : "SL"}
                            </span>
                            <span className="ml-2 text-muted-foreground">
                              {order.side}
                            </span>
                          </div>
                          <span className="font-bold text-foreground">
                            {formatUsd(Number(order.triggerPrice))}
                          </span>
                          <button
                            disabled={isBusy || !wallet}
                            onClick={() =>
                              runAction(async () => {
                                return submitTrigger({
                                  action: "cancel",
                                  owner: wallet!.publicKey.toBase58(),
                                  id: order.id,
                                  timestamp: Date.now(),
                                });
                              }, "Trigger cancelled")
                            }
                          >
                            Cancel
                          </button>
                        </div>
                      ))
                  ) : (
                    <p className="rounded-md border border-dashed border-border/60 bg-background/25 px-3 py-3 text-center text-xs text-muted-foreground">
                      {!wallet
                        ? "Connect a wallet to view trigger orders."
                        : ordersUnavailable
                          ? "Trigger order history is unavailable."
                          : "No active triggers for " + selected.symbol + "."}
                    </p>
                  )}
                </div>
              </div>
            )}
            {panel === "signal" && (
              <div className="rounded-xl border border-border bg-muted/30 p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Bot className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold tracking-tight">
                        Brute AI Signal
                      </h4>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        Devnet analysis from live oracle and recent candles
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={refreshAgentSignal}
                    disabled={agentLoading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
                  >
                    {agentLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Analyze
                  </button>
                </div>

                {agentSignal?.signal ? (
                  <AgentSignalCard
                    signal={agentSignal.signal}
                    market={selected}
                    price={selectedPrice}
                    confidenceBps={selectedConfidenceBps}
                    statusLabel={selectedMarketStatus.label}
                    source={agentSignal.source}
                  />
                ) : (
                  <div className="rounded-md border border-border/60 bg-background/40 p-4 text-center text-xs text-muted-foreground">
                    Click analyze to ask the agent for a devnet trading read on{" "}
                    {selected.symbol}.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <MarketDepth key={selected.key} market={selected} />
        <div className="terminal-execution">
          <div className="execution-card">
            {ticket === "funds" && (
              <button
                className="ticket-back"
                onClick={() => setTicket("order")}
              >
                ← Order ticket
              </button>
            )}
            {ticket === "order" && (
              <div className="order-ticket">
                <div className="direction-picker grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 border border-border/30">
                  <button
                    aria-pressed={side === "long"}
                    onClick={() => setSide("long")}
                    className={`min-h-10 rounded-md text-xs font-bold capitalize transition-all ${
                      side === "long"
                        ? "bg-neutral-700 text-white shadow-lg"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span aria-hidden="true">↗ </span>Long
                  </button>
                  <button
                    aria-pressed={side === "short"}
                    onClick={() => setSide("short")}
                    className={`min-h-10 rounded-md text-xs font-bold capitalize transition-all ${
                      side === "short"
                        ? "bg-neutral-700 text-white shadow-lg"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span aria-hidden="true">↘ </span>Short
                  </button>
                </div>

                <div className="mt-5">
                  <div className="margin-entry">
                    <div className="margin-input">
                      <input
                        id="collateral"
                        aria-label="BRUTE collateral amount"
                        placeholder="0"
                        inputMode="decimal"
                        className="min-h-11 w-full bg-transparent font-mono text-sm tabular-nums text-foreground focus:outline-none"
                        value={collateral}
                        onChange={(e) => setCollateral(e.target.value)}
                      />
                      <span className="token-pill">
                        <img src="/icons/brute.svg" alt="" /> BRUTE
                      </span>
                    </div>
                    <div className="margin-balance">
                      <button
                        className="funds-link"
                        onClick={() => setTicket("funds")}
                      >
                        Add funds <ArrowUpRight size={12} />
                      </button>
                      <strong>
                        {balanceReady
                          ? "Available " + formatBrute(internalCollateral)
                          : wallet
                            ? "Balance unavailable"
                            : "Wallet disconnected"}
                      </strong>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 mt-2 size-shortcuts">
                    {[25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        disabled={!wallet || !internalCollateral}
                        onClick={() => {
                          const val = (internalCollateral * pct) / 100;
                          setCollateral(
                            (Math.floor(val * MICRO) / MICRO).toString(),
                          );
                        }}
                        className="py-1 rounded bg-muted/65 hover:bg-muted text-[10px] font-mono text-muted-foreground hover:text-foreground border border-border/30 transition-all"
                      >
                        {pct === 100 ? "Max" : pct + "%"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between gap-3 text-xs mb-1.5">
                    <label
                      className="text-muted-foreground font-medium"
                      htmlFor="leverage"
                    >
                      Leverage
                    </label>
                    <div className="leverage-stepper">
                      <button
                        aria-label="Decrease leverage"
                        disabled={leverage <= 1}
                        onClick={() =>
                          setLeverage((value) => Math.max(1, value - 1))
                        }
                      >
                        −
                      </button>
                      <output htmlFor="leverage">
                        {rules ? leverage + "×" : "—"}
                      </output>
                      <button
                        aria-label="Increase leverage"
                        disabled={leverage >= maxLeverage}
                        onClick={() =>
                          setLeverage((value) =>
                            Math.min(maxLeverage, value + 1),
                          )
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    id="leverage"
                    type="range"
                    min={1}
                    disabled={!rules}
                    max={maxLeverage}
                    value={leverage}
                    onChange={(e) => setLeverage(Number(e.target.value))}
                    className="w-full accent-primary h-1 bg-muted rounded-lg appearance-none cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-muted-foreground font-mono mt-1">
                    <span>1x</span>
                    <span>
                      {rules ? "Max " + maxLeverage + "×" : "Limit unavailable"}
                    </span>
                  </div>
                </div>

                <button
                  className="auto-close-row"
                  onClick={() => {
                    setPanel("triggers");
                    setMobilePanel("account");
                    document
                      .querySelector(".account-workbench")
                      ?.scrollIntoView({ block: "nearest" });
                  }}
                >
                  <span>
                    <strong>Auto close</strong>
                    <small>Take profit and stop loss</small>
                  </span>
                  <ChevronRight size={18} />
                </button>
                <details className="ticket-details">
                  <summary>
                    Order details <ChevronDown size={14} />
                  </summary>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span>Pyth oracle</span>
                      <strong>
                        {selectedPriceReady
                          ? formatUsd(selectedPrice)
                          : quoteStatus}
                      </strong>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-muted-foreground">
                        Position value
                      </span>
                      <span className="font-bold">
                        {notional > 0 ? formatUsd(notional) : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-muted-foreground">Entry fee</span>
                      <span>
                        {rules && margin > 0 ? formatBrute(entryFee) : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-muted-foreground">
                        Initial margin
                      </span>
                      <span className="font-bold">
                        {margin > 0 ? health.toFixed(2) + "%" : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-muted-foreground">
                        Est. liquidation
                      </span>
                      <span className="font-bold text-neutral-800/90">
                        {liquidationPrice > 0
                          ? formatUsd(liquidationPrice)
                          : "---"}
                      </span>
                    </div>
                  </div>
                </details>
                <div className="mt-6">
                  {wallet ? (
                    <Button
                      disabled={isBusy || !orderReady}
                      onClick={() => setOrderConfirmOpen(true)}
                      className="w-full h-11 text-sm font-bold tracking-tight transition-all active:scale-95 bg-neutral-700 hover:bg-neutral-800 text-white shadow-neutral-500/10"
                    >
                      {orderLabel()}
                    </Button>
                  ) : (
                    <CustomWalletConnect className="!w-full !h-11 !rounded-md !bg-primary/20 !border !border-primary/50 !text-xs !font-bold !text-primary hover:!bg-primary/35" />
                  )}
                </div>
                <p className="ticket-fee">
                  {rules
                    ? (rules.feeBps / 100).toLocaleString("en-US", {
                        maximumFractionDigits: 4,
                      }) + "% taker fee"
                    : "Fee unavailable"}{" "}
                  · Brute devnet
                </p>
              </div>
            )}
            {ticket === "funds" && (
              <div className="rounded-xl border border-border bg-muted/30 p-5 flex flex-col">
                <div className="flex items-center gap-3.5 mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Coins className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs tracking-tight">
                      Manage collateral
                    </h4>
                    <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                      Deposit tokens to trade perps
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    id="deposit"
                    aria-label="Deposit BRUTE collateral amount"
                    inputMode="decimal"
                    className="min-h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                  />
                  <Button
                    disabled={
                      isBusy ||
                      !wallet ||
                      !rules ||
                      rules.paused ||
                      !validAmount(depositAmount) ||
                      !(Number(depositAmount) > 0) ||
                      !Number.isFinite(Number(depositAmount))
                    }
                    onClick={() =>
                      runAction(
                        async () =>
                          depositBrute({
                            connection,
                            wallet: wallet!,
                            amount: Number(depositAmount),
                          }),
                        "Deposited Successfully",
                      )
                    }
                    className="h-9 px-4 text-xs font-semibold"
                  >
                    Deposit
                  </Button>
                </div>

                <div className="mt-3 flex gap-2">
                  <input
                    id="withdraw"
                    inputMode="decimal"
                    aria-label="Withdraw BRUTE collateral amount"
                    className="min-h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                  />
                  <Button
                    disabled={
                      isBusy ||
                      !wallet ||
                      !balanceReady ||
                      !validAmount(withdrawAmount) ||
                      !(Number(withdrawAmount) > 0) ||
                      Number(withdrawAmount) > internalCollateral
                    }
                    onClick={() =>
                      runAction(
                        async () =>
                          withdrawBrute({
                            connection,
                            wallet: wallet!,
                            amount: Number(withdrawAmount),
                          }),
                        "Withdrawn Successfully",
                      )
                    }
                    className="h-9 px-4 text-xs font-semibold"
                    variant="secondary"
                  >
                    Withdraw
                  </Button>
                </div>

                <Button
                  className="mt-3 w-full h-9 text-xs font-semibold"
                  variant="secondary"
                  disabled={isBusy || !wallet || !BRUTE_MINT}
                  onClick={() =>
                    runAction(async () => {
                      const response = await fetch("/api/faucet", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          address: wallet!.publicKey.toBase58(),
                        }),
                      });
                      const payload = await response.json();
                      if (!response.ok)
                        throw new Error(payload.error || "Faucet failed.");
                      return payload.signature;
                    }, "Minted 10,000 BRUTE Tokens")
                  }
                >
                  Mint 10,000 BRUTE
                </Button>
                {!wallet && <CustomWalletConnect className="mt-3" />}
              </div>
            )}
          </div>
          <div className="terminal-learn">
            <h2>Learn</h2>
            <Link href="/guide">
              <BookOpen size={20} />
              <span>
                <strong>How Brute perps work</strong>
                <small>Margin, pricing and liquidation</small>
              </span>
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="balance-summary">
            <span>Brute · Solana devnet</span>
            <strong>
              {rules
                ? "Brute open interest " + compactUsd.format(totalInterest!)
                : "Market account unavailable"}
            </strong>
            <Link href="/portfolio">
              View portfolio <ChevronRight size={13} />
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

function AgentSignalCard({
  signal,
  market,
  price,
  confidenceBps,
  statusLabel,
  source,
}: {
  signal: any;
  market: MarketConfig;
  price: number;
  confidenceBps: number;
  statusLabel: string;
  source: string;
}) {
  const bias = String(signal.bias ?? "WAIT").toUpperCase();
  const confidence = Math.max(0, Math.min(100, Number(signal.confidence ?? 0)));
  const entry = Number(signal.entry || price || 0);
  const invalidation = Number(signal.invalidation || 0);
  const takeProfit = Number(signal.takeProfit || 0);
  const levels = [invalidation, entry, takeProfit].filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  const low = levels.length ? Math.min(...levels) : price * 0.995;
  const high = levels.length ? Math.max(...levels) : price * 1.005;
  const scale = (value: number) => {
    if (!value || high === low) return 50;
    return Math.max(4, Math.min(96, ((value - low) / (high - low)) * 100));
  };
  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-lg border border-neutral-500/30 bg-neutral-500/10 p-4">
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase text-muted-foreground">
              {market.symbol} signal
            </p>
            <div className="mt-1 flex items-end gap-2">
              <span className="text-2xl font-black text-foreground">
                {bias}
              </span>
              <span className="pb-1 font-mono text-xs text-muted-foreground">
                {source}
              </span>
            </div>
          </div>
          <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-border/70 bg-background/65">
            <div
              className="absolute inset-1 rounded-full bg-neutral-500/20"
              style={{ clipPath: `inset(${100 - confidence}% 0 0 0)` }}
            />
            <div className="relative text-center">
              <p className="font-mono text-lg font-black">{confidence}</p>
              <p className="text-[9px] text-muted-foreground">CONF</p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="relative h-12">
          <div className="absolute left-0 right-0 top-1/2 h-px bg-border" />
          {invalidation > 0 && (
            <LevelMarker
              label="Invalid"
              value={invalidation}
              left={scale(invalidation)}
            />
          )}
          {entry > 0 && (
            <LevelMarker label="Entry" value={entry} left={scale(entry)} />
          )}
          {takeProfit > 0 && (
            <LevelMarker
              label="Target"
              value={takeProfit}
              left={scale(takeProfit)}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
        <MetricMini
          label="Oracle conf"
          value={`${confidenceBps.toFixed(2)} bps`}
        />
        <MetricMini label="Status" value={statusLabel} />
        <MetricMini label="Mark" value={price ? formatUsd(price) : "---"} />
      </div>

      <div className="grid gap-2">
        <div className="rounded-md border border-border/60 bg-background/40 p-3">
          <p className="mb-1 text-[10px] uppercase text-muted-foreground">
            Agent thesis
          </p>
          <p className="text-[11px] leading-relaxed text-foreground/85">
            {signal.rationale}
          </p>
        </div>
        <div className="rounded-md border border-neutral-500/20 bg-neutral-500/10 p-3">
          <p className="mb-1 text-[10px] uppercase text-neutral-800/80">
            Risk note
          </p>
          <p className="text-[11px] leading-relaxed text-neutral-800/90">
            {signal.riskNote ??
              "Educational devnet signal only. The AI does not place trades."}
          </p>
        </div>
      </div>
    </div>
  );
}

function LevelMarker({
  label,
  value,
  left,
}: {
  label: string;
  value: number;
  left: number;
}) {
  return (
    <div
      className="absolute top-0 -translate-x-1/2"
      style={{ left: `${left}%` }}
    >
      <span className="mx-auto block h-3 w-3 rounded-full bg-neutral-300 shadow" />
      <span className="mt-1 block whitespace-nowrap text-center font-mono text-[9px] text-foreground">
        {label}
      </span>
      <span className="block whitespace-nowrap text-center font-mono text-[9px] text-muted-foreground">
        {formatUsd(value)}
      </span>
    </div>
  );
}

function PositionWidget({
  market,
  currentPrice,
  onClose,
  isBusy,
  pos,
  loading,
  marketOpen,
}: {
  market: MarketConfig;
  currentPrice: number;
  onClose: () => void;
  isBusy: boolean;
  pos: any;
  loading: boolean;
  marketOpen: boolean;
}) {
  const pnlStats = useMemo(() => {
    if (!pos || !currentPrice) return { pnl: 0, pnlPercent: 0 };
    const size = Number(pos.sizeUsd) / MICRO;
    const collateral = Number(pos.collateralUsd) / MICRO;
    const entry = Number(pos.entryPriceMicroUsd) / MICRO;
    const side = pos.side === 0 ? "long" : "short";

    const change = currentPrice - entry;
    const pnlRaw = (change / entry) * size;
    const pnl = side === "long" ? pnlRaw : -pnlRaw;
    const pnlPercent = (pnl / collateral) * 100;

    return { pnl, pnlPercent };
  }, [pos, currentPrice]);

  if (loading) {
    return (
      <div className="flex justify-center items-center py-4">
        <Loader2 className="h-5 w-5 text-primary animate-spin" />
      </div>
    );
  }

  if (!pos) {
    return (
      <div className="text-center py-6 text-xs text-muted-foreground font-mono">
        No active positions open for {market.symbol}.
      </div>
    );
  }

  const sideLabel = pos.side === 0 ? "Long" : "Short";
  const size = Number(pos.sizeUsd) / MICRO;
  const entry = Number(pos.entryPriceMicroUsd) / MICRO;
  const collateral = Number(pos.collateralUsd) / MICRO;

  return (
    <div className="flex flex-col gap-3 font-mono text-xs">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-b border-border/30 pb-3">
        <div>
          <span className="text-[10px] text-muted-foreground font-sans block">
            Position
          </span>
          <span className="font-bold text-neutral-700">
            {sideLabel} {market.symbol}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-sans block">
            Size
          </span>
          <span className="text-foreground font-bold">{formatUsd(size)}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-sans block">
            Margin (Collateral)
          </span>
          <span className="text-foreground">{formatUsd(collateral)}</span>
        </div>
        <div>
          <span className="text-[10px] text-muted-foreground font-sans block">
            Entry Price
          </span>
          <span className="text-muted-foreground">{formatUsd(entry)}</span>
        </div>
      </div>

      <div className="flex justify-between items-center mt-1">
        <div className="flex items-center gap-4">
          <div>
            <span className="text-[10px] text-muted-foreground font-sans block">
              Unrealized P&L
            </span>
            <span className="font-bold text-sm text-neutral-700">
              {currentPrice > 0
                ? (pnlStats.pnl >= 0 ? "+" : "") +
                  formatUsd(pnlStats.pnl) +
                  " (" +
                  pnlStats.pnlPercent.toFixed(2) +
                  "%)"
                : "Price unavailable"}
            </span>
          </div>
        </div>

        <button
          disabled={isBusy || !marketOpen}
          onClick={onClose}
          className="inline-flex h-8 items-center justify-center rounded bg-neutral-500/10 border border-neutral-500/25 px-4 text-xs font-semibold text-neutral-700 hover:bg-neutral-500 hover:text-white transition-all disabled:opacity-50"
        >
          {marketOpen ? "Close position" : "Market closed"}
        </button>
      </div>
    </div>
  );
}
