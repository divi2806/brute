"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import {
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  LogOut,
  Wallet,
  X,
} from "lucide-react";
import { truncateAddress } from "@/lib/utils";

export function CustomWalletConnect({
  className = "",
}: {
  className?: string;
}) {
  const {
    wallets,
    wallet,
    select,
    connect,
    disconnect,
    publicKey,
    connecting,
  } = useWallet();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [opened, setOpened] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const address = publicKey?.toBase58();

  useEffect(() => {
    if (address) dialog.current?.close();
  }, [address]);

  function openDialog() {
    setOpened(true);
    setCopied(false);
    setError("");
    dialog.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        className={`wallet-trigger ${className}`}
        onClick={openDialog}
        disabled={connecting}
      >
        {connecting ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Wallet size={15} />
        )}
        {connecting
          ? "Connecting…"
          : address
            ? truncateAddress(address)
            : "Connect wallet"}
      </button>
      <dialog
        ref={dialog}
        className="wallet-dialog"
        aria-labelledby={title}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="wallet-sheet">
          <div className="wallet-top">
            <span className="eyebrow">
              <i /> Solana devnet
            </span>
            <button
              type="button"
              aria-label="Close wallet dialog"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <h2 id={title}>{address ? "Your wallet" : "Connect wallet"}</h2>
          <p>
            {address
              ? truncateAddress(address, 8)
              : "Choose a wallet for your Brute account."}
          </p>
          {address ? (
            <>
              <button
                className="wallet-row"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(address);
                    setCopied(true);
                  } catch {
                    setError("Copy the address from your wallet.");
                  }
                }}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}{" "}
                {copied ? "Address copied" : "Copy address"}
              </button>
              <button
                className="wallet-row"
                onClick={async () => {
                  try {
                    await disconnect();
                    dialog.current?.close();
                  } catch {
                    setError("Disconnect failed. Try again.");
                  }
                }}
              >
                <LogOut size={18} /> Disconnect
              </button>
            </>
          ) : (
            opened &&
            wallets.map((choice) => {
              const available =
                choice.readyState === WalletReadyState.Installed ||
                choice.readyState === WalletReadyState.Loadable;
              const contents = (
                <>
                  <img src={choice.adapter.icon} alt="" />
                  <strong>{choice.adapter.name}</strong>
                  <small>{available ? "Connect" : "Get wallet"}</small>
                  <ArrowUpRight size={15} />
                </>
              );
              return available ? (
                <button
                  className="wallet-row"
                  key={choice.adapter.name}
                  onClick={async () => {
                    try {
                      if (wallet?.adapter.name === choice.adapter.name)
                        await connect();
                      else select(choice.adapter.name);
                      dialog.current?.close();
                    } catch {
                      setError(
                        "Connection declined. Choose a wallet to try again.",
                      );
                    }
                  }}
                >
                  {contents}
                </button>
              ) : (
                <a
                  className="wallet-row"
                  key={choice.adapter.name}
                  href={choice.adapter.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {contents}
                </a>
              );
            })
          )}
          {opened &&
            !address &&
            !wallets.some((choice) => choice.adapter.name === "Solflare") && (
              <a
                className="wallet-row"
                href="https://solflare.com/"
                target="_blank"
                rel="noreferrer"
              >
                <img src="/icons/solflare.svg" alt="" />
                <strong>Solflare</strong>
                <small>Get wallet</small>
                <ArrowUpRight size={15} />
              </a>
            )}
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
    </>
  );
}
