"use client";

import { SkeletonValue } from "./skeleton";
import { useEffect, useState } from "react";
import { Button } from "./button";

type Status = { amount: number; walletBalance: number; reason?: string; retryAt?: number };
type Props = {
  address?: string;
  busy: boolean;
  runAction: (action: () => Promise<string>, successMessage: string) => Promise<void>;
};

export function FaucetButton({ address, busy, runAction }: Props) {
  const [snapshot, setSnapshot] = useState<{ address: string; status: Status } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);
  const status = snapshot?.address === address ? snapshot?.status : undefined;
  const retryAt = status?.retryAt;

  useEffect(() => {
    if (!address || busy) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const res = await fetch("/api/faucet?address=" + address, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!res.ok) throw new Error();
        const next: Status = await res.json();
        if (!controller.signal.aborted) { setSnapshot({ address: address!, status: next }); setUnavailable(false); }
      } catch {
        if (!controller.signal.aborted) { setSnapshot(null); setUnavailable(true); }
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [address, busy, revision]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setRevision(value => value + 1), Math.max(1000, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);

  const nextClaim = retryAt && new Date(retryAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="mt-3 grid gap-2">
      {address && status && <p className="text-xs text-muted-foreground">Wallet balance · {status.walletBalance.toLocaleString()} BRUTE</p>}
      <Button className="w-full" variant="secondary" disabled={!address || busy || !status || !!status.reason}
        onClick={() => runAction(async () => {
          try {
            const res = await fetch("/api/faucet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error || "Faucet unavailable.");
            return payload.signature;
          } finally { setRevision(value => value + 1); }
        }, "Test BRUTE minted")}>
        {status?.reason === "pending" ? "Confirming mint…" : status?.reason === "wallet" ? "Already claimed" : status?.reason === "capacity" ? "Faucet at capacity" : status ? `Claim ${status.amount.toLocaleString()} BRUTE` : address && !unavailable ? <SkeletonValue label="Checking faucet availability" /> : "Claim test BRUTE"}
      </Button>
      {nextClaim && status?.reason !== "pending" && <p className="text-xs text-muted-foreground">Next claim · {nextClaim}</p>}
      {address && unavailable && <button type="button" className="text-xs underline" onClick={() => setRevision(value => value + 1)}>Retry faucet status</button>}
    </div>
  );
}
