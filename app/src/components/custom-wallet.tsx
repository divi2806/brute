"use client";

import { SkeletonValue } from "./skeleton";
import { useLayoutEffect, useId, useRef, useState } from "react";
import { Check, Copy, LogOut, Wallet } from "lucide-react";
import { truncateAddress } from "@/lib/utils";
import { useBruteWallet } from "./wallet-context";

export function CustomWalletConnect({ className = "" }: { className?: string }) {
  const { wallet, login, logout, ready, authenticated } = useBruteWallet();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const address = wallet?.publicKey.toBase58();

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      if (!panel.current || !trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel.current;
      panel.current.style.left = Math.max(8, Math.min(innerWidth - width - 8, rect.right - width)) + "px";
      panel.current.style.top = (rect.bottom + height + 16 <= innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - height - 8)) + "px";
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, error]);

  return (
    <>
      <button type="button" ref={trigger} className={`wallet-trigger ${className}`} disabled={!ready}
        title={login ? undefined : "Wallet connection is unavailable"}
        popoverTarget={authenticated ? id : undefined}
        aria-expanded={authenticated ? open : undefined}
        onClick={() => {
          if (!authenticated) return login?.();
          setCopied(false);
          setError("");
        }}>
        <Wallet size={15} />
        {!ready && login ? <SkeletonValue label="Loading wallet" /> : address ? truncateAddress(address) : authenticated ? "Wallet account" : "Connect wallet"}
      </button>
      {authenticated && <div id={id} ref={panel} popover="auto" className="br-wallet-popover" style={{ visibility: open ? "visible" : "hidden" }} role="group" aria-label="Wallet actions"
        onToggle={e => setOpen(e.currentTarget.matches(":popover-open"))}
        onBlur={e => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current) panel.current?.hidePopover();
        }}>
        <div className="br-wallet-info"><Wallet size={16} /><div><strong>{address ? truncateAddress(address, 6) : "Brute wallet"}</strong><span>Solana devnet</span></div></div>
        {address ? <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(address); setCopied(true); }
          catch { setError("Could not copy the address."); }
        }}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Address copied" : "Copy address"}</button>
          : <button type="button" onClick={() => { panel.current?.hidePopover(); login?.(); }}><Wallet size={16} />Connect a Solana wallet</button>}
        <button type="button" onClick={async () => {
          try { await logout?.(); panel.current?.hidePopover(); setOpen(false); trigger.current?.focus(); }
          catch { setError("Disconnect failed. Try again."); }
        }}><LogOut size={16} />Disconnect</button>
        {error && <p role="alert">{error}</p>}
      </div>}
    </>
  );
}
