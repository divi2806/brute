"use client";

import { useId, useRef, useState } from "react";
import { Check, Copy, LogOut, Wallet, X } from "lucide-react";
import { truncateAddress } from "@/lib/utils";
import { useBruteWallet } from "./wallet-context";

export function CustomWalletConnect({
  className = "",
}: {
  className?: string;
}) {
  const { wallet, login, logout, ready, authenticated } = useBruteWallet();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const address = wallet?.publicKey.toBase58();

  return (
    <>
      <button
        type="button"
        className={`wallet-trigger ${className}`}
        disabled={!ready}
        title={login ? undefined : "Wallet connection is unavailable"}
        onClick={() => {
          if (!authenticated) return login?.();
          setCopied(false);
          setError("");
          dialog.current?.showModal();
        }}
      >
        <Wallet size={15} />
        {address
          ? truncateAddress(address)
          : authenticated
            ? "Wallet account"
            : "Connect wallet"}
      </button>
      <dialog
        ref={dialog}
        className="wallet-dialog"
        aria-labelledby={title}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
      >
        <div className="wallet-sheet">
          <div className="wallet-top">
            <span className="eyebrow">Solana devnet</span>
            <button
              type="button"
              aria-label="Close wallet dialog"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <h2 id={title}>Your Brute wallet</h2>
          {address ? (
            <>
              <p>{truncateAddress(address, 8)}</p>
              <button
                type="button"
                className="wallet-row"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(address);
                    setCopied(true);
                  } catch {
                    setError("Could not copy the address.");
                  }
                }}
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}
                {copied ? "Address copied" : "Copy address"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="wallet-row"
              onClick={() => {
                dialog.current?.close();
                login?.();
              }}
            >
              <Wallet size={18} /> Connect a Solana wallet
            </button>
          )}
          <button
            type="button"
            className="wallet-row"
            onClick={async () => {
              try {
                await logout?.();
                dialog.current?.close();
              } catch {
                setError("Disconnect failed. Try again.");
              }
            }}
          >
            <LogOut size={18} /> Disconnect
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
    </>
  );
}
