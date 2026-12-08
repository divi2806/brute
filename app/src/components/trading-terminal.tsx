"use client";

import { SkeletonRows, SkeletonValue } from "./skeleton";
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
import { useMarketClock, useMarketData } from "./market-data";
import { useCollateral } from "./use-collateral";
import { marketPath } from "@/lib/market-path";
import { TerminalPosition } from "./terminal-position";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FaucetButton } from "./faucet-button";
import {
  Coins,
  AlertCircle,
  CheckCircle,
  Loader2,
  X,
  Bot,
  ShieldCheck,
  TrendingUp,
  ShieldAlert,
} from "lucide-react";
import { CustomWalletConnect } from "@/components/custom-wallet";
import { Button } from "@/components/button";
import { FEEDS, type MarketConfig } from "@/lib/feeds";
import {
  closeBrutePosition,
  depositBrute,
  withdrawBrute,
  openBrutePosition,
  pdas,
  getProgram,
  getPythPriceFeedAccount,
} from "@/lib/brute-client";
import { formatBrute, formatUsd, MICRO, truncateAddress } from "@/lib/utils";

import { triggerMessage, type TriggerIntent } from "@/lib/trigger-intent";
import { useBruteWallet } from "./wallet-context";
import { PriceTick } from "./price-tick";
import { TerminalHistory } from "./terminal-history";
import { useReferenceStats } from "./reference-stats";
import { referenceSymbol } from "@/lib/reference-market";
import { MarketSwitcher } from "./market-switcher";
import {
  oracleQuote,
  usableSettlementQuote,
  type OracleQuote,
} from "@/lib/market-snapshot";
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
  const { wallet } = useBruteWallet();
  return (
    <MarketSession
      key={selected.key + (wallet?.publicKey.toBase58() ?? "")}
      selected={selected}
    />
  );
}

function MarketSession({ selected }: { selected: MarketConfig }) {
  const { signMessage } = useBruteWallet();
  const stats = useReferenceStats(referenceSymbol(selected));
  const missingStats = stats === undefined ? <SkeletonValue label="Loading market statistics" /> : "—";
  const {
    connection,
    wallet,
    internalCollateral,
    balanceReady,
    balanceLoading,
    refreshAccount,
  } = useCollateral();
  const { prices, interest } = useMarketData();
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
  const [firstPositionRead, setFirstPositionRead] = useState(!!wallet);
  const [firstOrdersRead, setFirstOrdersRead] = useState(!!wallet);
  const orderRequest = useRef(0);
  const posRequest = useRef(0);
  const actionLock = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: "success" | "error" | "info";
  } | null>(null);

  const notional = Number(collateral || 0) * leverage;
  const selectedPrice = prices[selected.key]?.price ?? 0;
  const now = useMarketClock();
  const quote = prices[selected.key];
  const chain = interest[selected.key];
  const rules = chain && now * 1000 - chain.checkedAt < 60000 ? chain : null;
  const maxLeverage = rules?.maxLeverage ?? 1;
  const [pushedQuote, setPushedQuote] = useState<OracleQuote | null>(null);
  useEffect(() => {
    let active = true;
    const id = connection.onAccountChange(
      getPythPriceFeedAccount(selected.feedKey),
      (account) => {
        if (active)
          setPushedQuote(oracleQuote(account, FEEDS[selected.feedKey]));
      },
      "confirmed",
    );
    return () => {
      active = false;
      void connection.removeAccountChangeListener(id).catch(() => {});
    };
  }, [connection, selected.feedKey]);
  const snapshotQuote = rules?.oracle;
  const settlement =
    rules &&
    pushedQuote &&
    pushedQuote.publishTime > (snapshotQuote?.publishTime ?? 0)
      ? pushedQuote
      : snapshotQuote;
  const canSettle = usableSettlementQuote(settlement, now);
  const selectedPriceReady = usableSettlementQuote(quote, now);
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
      ++posRequest.current;
      setLoadingPosition(false);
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
      if (request === posRequest.current) {
        setFirstPositionRead(false);
        setLoadingPosition(false);
      }
    }
  }, [connection, wallet, selected]);

  const refreshTriggerOrders = useCallback(async () => {
    const request = ++orderRequest.current;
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
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok) throw new Error("Trigger orders unavailable");
      const payload = await response.json();
      if (request !== orderRequest.current) return;
      setOrdersUnavailable(Boolean(payload.warning));
      setCanCreateTriggers(payload.canCreate === true);
      setTriggerOrders(Array.isArray(payload.orders) ? payload.orders : []);
    } catch {
      if (request !== orderRequest.current) return;
      setOrdersUnavailable(true);
      setTriggerOrders([]);
    } finally {
      if (request === orderRequest.current) setFirstOrdersRead(false);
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
      if (
        !response.ok ||
        !payload.signal ||
        !["opencode", "anthropic", "fallback"].includes(payload.source)
      )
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

  const marketTriggers = triggerOrders.filter(
    (order) => order.marketKey === selected.key,
  );
  const triggerBlock = !wallet
    ? "Connect a wallet to manage trigger orders."
    : ordersUnavailable
      ? "Trigger orders are unavailable."
      : !activePosition && firstPositionRead
        ? "Loading position…"
        : positionUnavailable
          ? "Position account unavailable."
          : !activePosition
            ? "Open a position in " + selected.symbol + " to add a trigger."
            : !signMessage
              ? "This wallet cannot sign trigger orders."
              : !canCreateTriggers
                ? "Auto close is unavailable on this deployment."
                : null;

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
                      !usableSettlementQuote(settlement, Date.now() / 1000)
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
          <MarketSwitcher selected={selected} interest={interest} now={now} />
          <dl className="instrument-facts">
            <div>
              <dt>Ref. mark / 24h</dt>
              <dd>
                {stats ? <PriceTick value={stats.mark} label={formatUsd(stats.mark)} /> : missingStats}{" "}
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
              <dd>{stats ? compactUsd.format(stats.volume) : missingStats}</dd>
            </div>
            <div>
              <dt>Open interest</dt>
              <dd>{stats ? compactUsd.format(stats.interest) : missingStats}</dd>
            </div>
            <div>
              <dt>Funding rate 1h</dt>
              <dd className={stats && stats.funding < 0 ? "down" : "up"}>
                {stats
                  ? (stats.funding > 0 ? "+" : "") +
                    stats.funding.toFixed(4) +
                    "%"
                  : missingStats}
              </dd>
            </div>
          </dl>
          <span className="reference-label">
            <b>Brute devnet</b>Hyperliquid market stats
          </span>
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
              <div className="activity-body">
                {wallet && positionUnavailable ? (
                  <p className="activity-empty">
                    Position account unavailable.{" "}
                    <button
                      className="activity-link"
                      onClick={refreshActivePosition}
                    >
                      Retry
                    </button>
                  </p>
                ) : wallet ? (
                  <TerminalPosition
                    market={selected}
                    mark={canSettle ? settlement.price : null}
                    onClose={handleQuickClose}
                    onTriggers={() => setPanel("triggers")}
                    busy={isBusy}
                    position={activePosition}
                    loading={firstPositionRead}
                  />
                ) : (
                  <p className="activity-empty">
                    <Layers size={18} /> Connect a wallet to see your position.
                  </p>
                )}
              </div>
            )}
            {panel === "triggers" && (
              <section className="activity-body" aria-label="Trigger orders">
                <header className="activity-heading">
                  <h3>Take profit &amp; stop loss</h3>
                  <span className="activity-context">{selected.symbol}</span>
                </header>
                <p className="activity-note">
                  {triggerBlock ??
                    "The devnet keeper monitors your signed trigger prices."}
                </p>
                <div className="trigger-editors">
                  {(
                    [
                      [
                        "TAKE_PROFIT",
                        "Take profit",
                        takeProfitPrice,
                        setTakeProfitPrice,
                        TrendingUp,
                      ],
                      [
                        "STOP_LOSS",
                        "Stop loss",
                        stopLossPrice,
                        setStopLossPrice,
                        ShieldAlert,
                      ],
                    ] as const
                  ).map(([type, label, value, setValue, Icon]) => (
                    <form
                      key={type}
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (triggerBlock || isBusy || !validAmount(value))
                          return;
                        runAction(async () => {
                          const id = await createTriggerOrder(
                            type,
                            Number(value),
                          );
                          setValue("");
                          return id;
                        }, label + " order created");
                      }}
                    >
                      <label htmlFor={type}>
                        <Icon
                          size={16}
                          data-tone={
                            type === "TAKE_PROFIT" ? "positive" : "negative"
                          }
                        />
                        {label}
                      </label>
                      <div className="trigger-input">
                        <span aria-hidden="true">$</span>
                        <input
                          id={type}
                          inputMode="decimal"
                          placeholder="Trigger price"
                          value={value}
                          disabled={Boolean(triggerBlock)}
                          onChange={(event) => setValue(event.target.value)}
                        />
                        <button
                          className="activity-action"
                          aria-label={"Add " + label.toLowerCase()}
                          disabled={
                            Boolean(triggerBlock) ||
                            isBusy ||
                            !validAmount(value)
                          }
                        >
                          Add
                        </button>
                      </div>
                    </form>
                  ))}
                </div>
                <h4 className="orders-heading">Active orders</h4>
                {firstOrdersRead ? (
                  <SkeletonRows label="Loading trigger orders" rows={2} />
                ) : marketTriggers.length ? (
                  <ul className="trigger-list">
                    {marketTriggers.map((order) => (
                      <li key={order.id}>
                        <ShieldCheck
                          size={16}
                          data-tone={
                            order.type === "TAKE_PROFIT"
                              ? "positive"
                              : "negative"
                          }
                        />
                        <div>
                          <strong>
                            {order.type === "TAKE_PROFIT"
                              ? "Take profit"
                              : "Stop loss"}
                          </strong>
                          <small>
                            {order.side.toLowerCase()} · {selected.symbol}
                          </small>
                        </div>
                        <b>{formatUsd(Number(order.triggerPrice))}</b>
                        <button
                          className="activity-action"
                          disabled={isBusy || !wallet || !signMessage}
                          onClick={() =>
                            runAction(
                              () =>
                                submitTrigger({
                                  action: "cancel",
                                  owner: wallet!.publicKey.toBase58(),
                                  id: order.id,
                                  timestamp: Date.now(),
                                }),
                              "Trigger cancelled",
                            )
                          }
                        >
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="activity-note">
                    {!wallet
                      ? "Connect a wallet to view orders."
                      : ordersUnavailable
                        ? "Order list unavailable."
                        : "No active orders for " + selected.symbol + "."}
                  </p>
                )}
              </section>
            )}
            {panel === "signal" && (
              <div className="activity-body">
                <div className="activity-heading">
                  <h3>
                    <Bot size={19} /> Market signal
                  </h3>
                  <button
                    onClick={refreshAgentSignal}
                    disabled={agentLoading}
                    className="activity-action"
                  >
                    {agentLoading && (
                      <Loader2 size={14} className="animate-spin" />
                    )}
                    {agentLoading ? "Analyzing…" : "Analyze"}
                  </button>
                </div>
                {agentSignal?.signal ? (
                  <AgentSignalCard
                    signal={agentSignal.signal}
                    market={selected}
                    price={agentSignal.oraclePrice}
                    confidenceBps={agentSignal.confidenceBps}
                    statusLabel={agentSignal.status.label}
                    source={agentSignal.source}
                  />
                ) : agentLoading ? (
                  <SkeletonRows label="Analyzing market" rows={3} columns={2} />
                ) : (
                  <p className="activity-note">
                    Analyze {selected.symbol} using the latest oracle price and
                    candles.
                  </p>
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
                          : balanceLoading ? <SkeletonValue label="Loading collateral balance" /> : wallet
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
                <div className="ticket-settlement">
                  <span>Pyth settlement</span>
                  <strong>
                    <PriceTick
                      value={canSettle ? settlement.price : null}
                      label={
                        canSettle
                          ? formatUsd(settlement.price)
                          : rules
                            ? "Awaiting oracle"
                            : "Checking devnet"
                      }
                    />
                  </strong>
                </div>
                <details className="ticket-details">
                  <summary>
                    Order details <ChevronDown size={14} />
                  </summary>
                  <div className="space-y-2 text-xs">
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

                <FaucetButton
                  address={wallet?.publicKey.toBase58()}
                  busy={isBusy}
                  runAction={runAction}
                />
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
  price: number | null;
  confidenceBps: number | null;
  statusLabel: string;
  source: string;
}) {
  const bias = String(signal.bias ?? "WAIT").toUpperCase();
  const confidence =
    signal.confidence == null
      ? null
      : Math.max(0, Math.min(100, Number(signal.confidence)));
  const entry = Number(signal.entry ?? 0);
  const invalidation = Number(signal.invalidation || 0);
  const takeProfit = Number(signal.takeProfit || 0);
  const provider =
    source === "anthropic"
      ? "Claude"
      : source === "opencode"
        ? "OpenCode AI"
        : confidence == null
          ? "Waiting for data"
          : "Momentum rules";

  return (
    <div className="signal-analysis">
      <div className="signal-verdict">
        <strong data-tone={bias.toLowerCase()}>{bias}</strong>
        <span>
          {market.symbol} · {provider}
        </span>
        {confidence !== null && <b>{confidence}% confidence</b>}
      </div>
      <p>{signal.rationale}</p>
      <dl className="position-facts signal-facts">
        <div>
          <dt>Invalidation</dt>
          <dd>{invalidation > 0 ? formatUsd(invalidation) : "—"}</dd>
        </div>
        <div>
          <dt>Entry</dt>
          <dd>{entry > 0 ? formatUsd(entry) : "—"}</dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>{takeProfit > 0 ? formatUsd(takeProfit) : "—"}</dd>
        </div>
        <div>
          <dt>Oracle mark</dt>
          <dd>{price ? formatUsd(price) : "—"}</dd>
        </div>
        <div>
          <dt>Oracle confidence</dt>
          <dd>
            {confidenceBps == null ? "—" : confidenceBps.toFixed(2) + " bps"}
          </dd>
        </div>
        <div>
          <dt>Market status</dt>
          <dd>{statusLabel}</dd>
        </div>
      </dl>
      {signal.riskNote && (
        <p className="signal-risk">
          <strong>Risk</strong> {signal.riskNote}
        </p>
      )}
    </div>
  );
}
