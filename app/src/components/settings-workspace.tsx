"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Wallet,
  Coins,
  Server,
  Database,
  Loader2,
  ShieldCheck,
  TrendingUp,
  Percent,
  ArrowDownToLine,
  ArrowUpRight,
} from "lucide-react";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import type { Connection } from "@solana/web3.js";
import {
  BRUTE_MINT,
  PROGRAM_ID,
  fetchProtocolDashboard,
  depositBrute,
  withdrawBrute,
} from "@/lib/brute-client";
import { MARKETS } from "@/lib/feeds";
import { formatBrute, formatUsd, truncateAddress } from "@/lib/utils";
import { Button } from "./button";
import { CustomWalletConnect } from "./custom-wallet";
import { MetricMini } from "./metric-mini";
import { useMarketData } from "./market-data";
import { useCollateral } from "./use-collateral";
type PriceStreamStatus = ReturnType<typeof useMarketData>["priceStreamStatus"];

export function SettingsWorkspace() {
  const { wallet, connection, internalCollateral, refreshAccount } =
    useCollateral();
  const { prices, priceStreamStatus } = useMarketData();
  const [depositAmount, setDepositAmount] = useState("1000");
  const [withdrawAmount, setWithdrawAmount] = useState("100");
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [devnetHealth, setDevnetHealth] = useState<any>(null);
  const [protocolDashboard, setProtocolDashboard] = useState<any>(null);
  const refreshProtocolDashboard = useCallback(async () => {
    if (!wallet) {
      setProtocolDashboard(null);
      return;
    }
    try {
      setProtocolDashboard(await fetchProtocolDashboard(connection, wallet));
    } catch (error) {
      console.warn("Failed to load protocol dashboard.", error);
      setProtocolDashboard(null);
    }
  }, [connection, wallet]);

  const refreshDevnetStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/ready", { cache: "no-store" });
      setDevnetHealth(await response.json());
    } catch (error) {
      console.warn("Failed to load devnet status.", error);
      setDevnetHealth(null);
    }
  }, []);

  useEffect(() => {
    refreshProtocolDashboard();
    refreshDevnetStatus();
  }, [refreshProtocolDashboard, refreshDevnetStatus]);
  async function runAction(action: () => Promise<string>, label: string) {
    setIsBusy(true);
    try {
      const sig = await action();
      setMessage(label + " · " + truncateAddress(sig));
      await refreshAccount();
      await refreshProtocolDashboard();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Transaction failed.",
      );
    } finally {
      setIsBusy(false);
    }
  }
  const lastUpdate = Math.max(
    0,
    ...Object.values(prices).map((p) => p.publishTime),
  );
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">Workspace</span>
        <h1>Settings</h1>
      </div>
      {message && (
        <p className="status-note" role="status">
          {message}
        </p>
      )}
      <SettingsPage
        {...{
          wallet,
          connection,
          internalCollateral,
          depositAmount,
          setDepositAmount,
          withdrawAmount,
          setWithdrawAmount,
          isBusy,
          runAction,
          devnetHealth,
          protocolDashboard,
          priceStreamStatus,
          refreshDevnetStatus,
        }}
        selectedPriceAge={
          lastUpdate ? Date.now() / 1000 - lastUpdate : Infinity
        }
      />
    </>
  );
}

function SettingsPage({
  wallet,
  connection,
  internalCollateral,
  depositAmount,
  withdrawAmount,
  isBusy,
  setDepositAmount,
  setWithdrawAmount,
  runAction,
  devnetHealth,
  priceStreamStatus,
  selectedPriceAge,
  protocolDashboard,
  refreshDevnetStatus,
}: {
  wallet: AnchorWallet | undefined;
  connection: Connection;
  internalCollateral: number;
  depositAmount: string;
  withdrawAmount: string;
  isBusy: boolean;
  setDepositAmount: (value: string) => void;
  setWithdrawAmount: (value: string) => void;
  runAction: (
    action: () => Promise<string>,
    successMessage: string,
  ) => Promise<void>;
  devnetHealth: any;
  priceStreamStatus: PriceStreamStatus;
  selectedPriceAge: number;
  protocolDashboard: any;
  refreshDevnetStatus: () => Promise<void>;
}) {
  const steps = [
    {
      title: "Connect wallet",
      body: "Use a Solana devnet wallet. Phantom or Solflare works as long as the wallet is switched to devnet.",
      action: "Wallet button",
    },
    {
      title: "Mint BRUTE",
      body: "Use the faucet to mint test BRUTE tokens into your wallet token account.",
      action: "Mint 10,000 BRUTE",
    },
    {
      title: "Deposit collateral",
      body: "Move BRUTE from your wallet into your Brute user collateral account. This is what positions use as margin.",
      action: "Deposit",
    },
    {
      title: "Trade a live market",
      body: "Pick a market with a fresh Pyth oracle. Closed or stale markets are disabled until Pyth publishes fresh prices.",
      action: "Open Trade",
    },
  ];

  const mintBrute = async () => {
    if (!wallet) throw new Error("Connect wallet first.");
    const response = await fetch("/api/faucet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: wallet.publicKey.toBase58() }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Faucet failed.");
    return payload.signature;
  };

  return (
    <div className="settings-grid grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-xl border border-border bg-muted/35 p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-border/50 pb-5">
          <div>
            <p className="eyebrow">Getting started</p>
            <h2 className="mt-1 text-2xl font-black tracking-normal">
              Devnet setup
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Connect wallet, mint BRUTE, deposit collateral, then open the
              trading terminal.
            </p>
          </div>
          <CustomWalletConnect className="!h-10 !rounded-md !bg-primary !px-4 !text-xs !font-semibold !text-primary-foreground hover:!bg-primary/95" />
        </div>

        <ol className="setup-steps">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 rounded-lg border border-border bg-muted/20 p-4">
          <h3 className="text-sm font-bold text-foreground">
            Market-hours behavior
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Crypto can trade when the oracle is fresh. Equities, metals, and
            forex show closed when Pyth stops publishing fresh session prices.
            The contract also rejects stale oracle accounts.
          </p>
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-2">
          <div className="rounded-lg border border-border bg-background/40 p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <Server className="h-4 w-4 text-primary" />
                Devnet Status
              </h3>
              <button
                onClick={refreshDevnetStatus}
                className="inline-flex h-9 items-center rounded-md px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                Refresh
              </button>
            </div>
            <div className="space-y-3 font-mono text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Health endpoint</span>
                <span className="text-neutral-700">
                  {devnetHealth ? (devnetHealth.ok ? "online" : "degraded") : "checking"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Pyth stream</span>
                <span>{priceStreamStatus}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Oracle age</span>
                <span>
                  {Number.isFinite(selectedPriceAge)
                    ? `${selectedPriceAge.toFixed(1)}s`
                    : "syncing"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Program</span>
                <span>{truncateAddress(PROGRAM_ID.toBase58(), 6)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">BRUTE mint</span>
                <span>
                  {BRUTE_MINT
                    ? truncateAddress(BRUTE_MINT.toBase58(), 6)
                    : "unset"}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background/40 p-5">
            <div className="mb-4 flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-bold">Protocol Accounting</h3>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <MetricMini
                label="Vault"
                value={
                  protocolDashboard
                    ? formatBrute(protocolDashboard.vaultBalance)
                    : "---"
                }
              />
              <MetricMini
                label="Fee vault"
                value={
                  protocolDashboard
                    ? formatBrute(protocolDashboard.feeVaultBalance)
                    : "---"
                }
              />
              <MetricMini
                label="User collateral"
                value={
                  protocolDashboard
                    ? formatBrute(protocolDashboard.userCollateral)
                    : "---"
                }
              />
              <MetricMini
                label="Open interest"
                value={
                  protocolDashboard
                    ? formatUsd(protocolDashboard.openInterest)
                    : "---"
                }
              />
              <MetricMini
                label="Reserve / fees"
                value={
                  protocolDashboard
                    ? formatUsd(protocolDashboard.reserve)
                    : "---"
                }
              />
              <MetricMini
                label="Bad debt"
                value={
                  protocolDashboard
                    ? formatUsd(Math.max(0, -protocolDashboard.reserve))
                    : "—"
                }
              />
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-border bg-background/40 p-5">
          <h3 className="text-sm font-bold">Risk Controls</h3>
          <div className="mt-4 grid gap-2 lg:grid-cols-2">
            {(
              protocolDashboard?.markets ??
              MARKETS.map((market) => ({
                market,
                isActive: true,
                openInterestLong: 0,
                openInterestShort: 0,
                maxPosition: 50000,
                maxOpenInterest: 500000,
                maxSkewBps: 7000,
              }))
            ).map((row: any) => {
              const totalOi = row.openInterestLong + row.openInterestShort;
              const skew =
                totalOi > 0
                  ? (Math.abs(row.openInterestLong - row.openInterestShort) /
                      totalOi) *
                    100
                  : 0;
              return (
                <div
                  key={row.market.key}
                  className="rounded-md border border-border/50 bg-background/60 p-3 font-mono text-[11px]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-sans text-xs font-semibold">
                      {row.market.symbol}
                    </span>
                    <span
                      className={
                        row.isActive ? "text-neutral-700" : "text-neutral-700"
                      }
                    >
                      {row.isActive ? "active" : "paused"}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap justify-between gap-2 text-muted-foreground">
                    <span>
                      OI {formatUsd(totalOi)} / {formatUsd(row.maxOpenInterest)}
                    </span>
                    <span>
                      Skew {skew.toFixed(1)}% /{" "}
                      {(row.maxSkewBps / 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <aside className="flex flex-col gap-4" id="faucet" style={{ scrollMarginTop: 88 }}>
        <div className="rounded-xl border border-border bg-muted/35 p-5">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-foreground">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">BRUTE Faucet</h3>
              <p className="text-[10px] text-muted-foreground">
                Mint and manage devnet collateral
              </p>
            </div>
          </div>

          <Button
            className="w-full h-10 text-xs font-semibold"
            disabled={isBusy || !wallet || !BRUTE_MINT}
            onClick={() => runAction(mintBrute, "Minted 10,000 BRUTE Tokens")}
          >
            Mint 10,000 BRUTE
          </Button>

          <div className="mt-4 space-y-3">
            <div>
              <label
                className="mb-1.5 block text-xs text-muted-foreground"
                htmlFor="settings-deposit"
              >
                Deposit amount
              </label>
              <div className="flex gap-2">
                <input
                  id="settings-deposit"
                  inputMode="decimal"
                  className="min-h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={depositAmount}
                  onChange={(event) => setDepositAmount(event.target.value)}
                />
                <Button
                  disabled={
                    isBusy ||
                    !wallet ||
                    !(Number(depositAmount) > 0) ||
                    !Number.isFinite(Number(depositAmount))
                  }
                  className="h-10 px-4 text-xs"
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
                >
                  Deposit
                </Button>
              </div>
            </div>

            <div>
              <label
                className="mb-1.5 block text-xs text-muted-foreground"
                htmlFor="settings-withdraw"
              >
                Withdraw amount
              </label>
              <div className="flex gap-2">
                <input
                  id="settings-withdraw"
                  inputMode="decimal"
                  className="min-h-10 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={withdrawAmount}
                  onChange={(event) => setWithdrawAmount(event.target.value)}
                />
                <Button
                  disabled={
                    isBusy ||
                    !wallet ||
                    !(Number(withdrawAmount) > 0) ||
                    Number(withdrawAmount) > internalCollateral
                  }
                  className="h-10 px-4 text-xs"
                  variant="secondary"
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
                >
                  Withdraw
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-muted/35 p-5">
          <h3 className="text-sm font-bold">Devnet Config</h3>
          <div className="mt-4 space-y-2 font-mono text-[11px]">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Wallet</span>
              <span>
                {wallet
                  ? truncateAddress(wallet.publicKey.toBase58(), 6)
                  : "Not connected"}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Free collateral</span>
              <span>{formatBrute(internalCollateral)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Program</span>
              <span>{truncateAddress(PROGRAM_ID.toBase58(), 6)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">BRUTE mint</span>
              <span>
                {BRUTE_MINT
                  ? truncateAddress(BRUTE_MINT.toBase58(), 6)
                  : "Unset"}
              </span>
            </div>
          </div>
        </div>

        <Link className="desk-primary justify-center" href="/trade">
          Open trading terminal <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </aside>
    </div>
  );
}
