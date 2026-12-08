"use client";

import { useEffect, useState } from "react";
import { referenceInfo, subscribeReference } from "@/lib/reference-market";

type Context = {
  markPx: string;
  prevDayPx: string;
  dayNtlVlm: string;
  funding: string;
  openInterest: string;
};
type Stats = {
  mark: number;
  change: number;
  volume: number;
  funding: number;
  interest: number;
};

export function useReferenceStats(coin: string) {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let lastStream = 0;
    function apply(ctx: Context) {
      const fields = [
        ctx.markPx,
        ctx.prevDayPx,
        ctx.dayNtlVlm,
        ctx.funding,
        ctx.openInterest,
      ];
      if (
        !fields.every(
          (field) =>
            typeof field === "string" &&
            field.trim() &&
            Number.isFinite(Number(field)),
        )
      )
        throw new Error("Incomplete market data");
      const [mark, previous, volume, funding, interest] = fields.map(Number);
      if (mark <= 0 || previous <= 0 || volume < 0 || interest < 0)
        throw new Error("Invalid market data");
      setStats({
        mark,
        change: (mark / previous - 1) * 100,
        volume,
        funding: funding * 100,
        interest: interest * mark,
      });
    }
    const unsubscribe = subscribeReference<{ coin: string; ctx: Context }>(
      { type: "activeAssetCtx", coin },
      (data) => {
        if (data.coin !== coin || controller.signal.aborted) return;
        apply(data.ctx);
        lastStream = Date.now();
      },
      () => {
        lastStream = 0;
      },
    );
    async function refresh() {
      try {
        if (Date.now() - lastStream < 10000) return;
        const dex = coin.includes(":") ? coin.split(":")[0] : "";
        const [meta, markets] = await referenceInfo<
          [{ universe: { name: string }[] }, Context[]]
        >(
          { type: "metaAndAssetCtxs", dex },
          AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        );
        const ctx =
          markets[meta.universe.findIndex((item) => item.name === coin)];
        if (!ctx) throw new Error("Missing market");
        if (!controller.signal.aborted && Date.now() - lastStream > 10000)
          apply(ctx);
      } catch {
        if (!controller.signal.aborted && Date.now() - lastStream > 10000)
          setStats(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    }
    refresh();
    return () => {
      unsubscribe();
      controller.abort();
      clearTimeout(timer);
    };
  }, [coin]);
  return stats;
}
