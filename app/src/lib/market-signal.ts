import type { Candle } from "./feeds";

export function signalFeatures(candles: Candle[], price: number, now: number) {
  const window = candles.slice(-18);
  if (window.length !== 18 || now - window[17].time > 600 || window[17].time > now + 2) return null;
  if (window.some((bar, index) => index > 0 && bar.time - window[index - 1].time !== 300)) return null;
  const priorAverage = window.slice(0, 12).reduce((sum, bar) => sum + bar.close, 0) / 12;
  const recentAverage = window.slice(12).reduce((sum, bar) => sum + bar.close, 0) / 6;
  return {
    price,
    candleCount: candles.length,
    recentAverage,
    priorAverage,
    momentumBps: (recentAverage - priorAverage) / priorAverage * 10000,
    rangeHigh: Math.max(...candles.map(bar => bar.high)),
    rangeLow: Math.min(...candles.map(bar => bar.low)),
  };
}

export type Signal = {
  bias: "LONG" | "SHORT" | "WAIT";
  confidence: number | null;
  entry: number | null;
  invalidation: number | null;
  takeProfit: number | null;
  rationale: string;
  riskNote?: string;
};

export function momentumSignal(features: NonNullable<ReturnType<typeof signalFeatures>>): Signal {
  const { price, momentumBps } = features;
  const bias = Math.abs(momentumBps) < 15 ? "WAIT" : momentumBps > 0 ? "LONG" : "SHORT";
  const direction = bias === "LONG" ? 1 : -1;
  return {
    bias,
    confidence: bias === "WAIT" ? 42 : Math.min(72, Math.round(48 + Math.abs(momentumBps) * 0.8)),
    entry: price,
    invalidation: bias === "WAIT" ? null : price * (1 - direction * 0.008),
    takeProfit: bias === "WAIT" ? null : price * (1 + direction * 0.012),
    rationale: bias === "WAIT" ? "The two five-minute closing-price averages are within 0.15%." :
      `The latest six five-minute closes average ${bias === "LONG" ? "above" : "below"} the previous twelve.`,
    riskNote: "Confidence is a momentum score. The levels are illustrative and require your review.",
  };
}

export function waitingSignal(rationale: string): Signal {
  return { bias: "WAIT", confidence: null, entry: null, invalidation: null, takeProfit: null, rationale };
}
