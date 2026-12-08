import { NextResponse } from "next/server";
import { MARKETS, fetchPythPrice, getMarketStatus } from "@/lib/feeds";
import { fetchSettlementQuote, usableSettlementQuote } from "@/lib/market-snapshot";
import { marketCandles } from "@/lib/server-history";
import { devnetConnection } from "@/lib/server-rpc";
import { momentumSignal, signalFeatures, waitingSignal, type Signal } from "@/lib/market-signal";

const DEFAULT_BASE_URL = "https://opencode.ai/zen/v1";
const DEFAULT_MODEL = "kimi-k2.6";
const CLAUDE_MODEL = "claude-haiku-5-5";

function parseSignalContent(content: string) {
  const cleaned = content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

type Provider = "anthropic" | "opencode";
const instructions = "Use the supplied devnet market data to return only JSON with bias LONG, SHORT or WAIT, numeric confidence between 0 and 100, entry, invalidation and takeProfit as positive numbers or null, and short rationale and riskNote strings.";

async function modelSignal(provider: Provider, apiKey: string, model: string, input: object): Promise<Signal | null> {
  const messages = [{ role: "user", content: JSON.stringify(input) }];
  const anthropic = provider === "anthropic";
  const url = anthropic ? "https://api.anthropic.com/v1/messages" : (process.env.LLM_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/$/, "") + "/chat/completions";
  const headers = new Headers({ Authorization: "Bearer " + apiKey, "Content-Type": "application/json" });
  if (anthropic) headers.set("anthropic-version", "2026-10-21");
  const body = anthropic
    ? { model, max_tokens: 1024, system: instructions, messages, output_config: model === CLAUDE_MODEL ? { effort: "low" } : undefined }
    : { model, temperature: 0.2, messages: [{ role: "system", content: instructions }, ...messages] };
  try {
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    const payload = await response.json();
    const content = anthropic
      ? payload.content?.find((block: { type: string }) => block.type === "text")?.text
      : payload.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;
    const signal = parseSignalContent(content);
    if (!signal || !["LONG", "SHORT", "WAIT"].includes(signal.bias) ||
        !Number.isFinite(signal.confidence) || signal.confidence < 0 || signal.confidence > 100 ||
        typeof signal.rationale !== "string" || !signal.rationale.trim() ||
        (signal.riskNote != null && typeof signal.riskNote !== "string") ||
        ![signal.entry, signal.invalidation, signal.takeProfit].every(level => level == null || (Number.isFinite(level) && level > 0))) return null;
    return signal;
  } catch {
    return null;
  }
}

type ModelResult = { signal: Signal | null; price: number; publishTime: number };
const recent = new Map<string, { expires: number; result: Promise<ModelResult> }>();

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const market = MARKETS.find(item => item.key === body?.marketKey);
  if (!market) return NextResponse.json({ error: "Unknown market." }, { status: 400 });

  const [chain, hermes, history] = await Promise.all([
    fetchSettlementQuote(devnetConnection(), market).catch(() => null),
    fetchPythPrice(market.feedKey).catch(() => null),
    marketCandles(market, "5", 36).catch(() => null),
  ]);
  const now = Date.now() / 1000;
  const quote = usableSettlementQuote(chain, now) ? chain : hermes ?? chain;
  const context = {
    market: market.symbol,
    status: getMarketStatus(market, quote?.publishTime),
    oracleTime: quote?.publishTime ?? null,
    oraclePrice: quote?.price ?? null,
    confidenceBps: quote?.conf != null && quote.price > 0 ? 10000 * quote.conf / quote.price : null,
    candleSource: history?.source ?? null,
  };
  const wait = (reason: string) => NextResponse.json({ ...context, source: "fallback", signal: waitingSignal(reason) });
  if (!usableSettlementQuote(quote, now)) return wait("Waiting for a fresh Pyth price within the confidence limit.");
  const candles = history?.candles ?? [];
  const features = signalFeatures(candles, quote.price, now);
  if (!features) return wait("Waiting for a recent, continuous series of five-minute candles.");

  const provider = process.env.ANTHROPIC_API_KEY ? "anthropic" : "opencode";
  const model = provider === "anthropic" ? process.env.ANTHROPIC_MODEL || CLAUDE_MODEL : process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const key = provider === "anthropic" ? process.env.ANTHROPIC_API_KEY : process.env.OPENCODE_API_KEY;
  if (key) {
    const cacheKey = market.key + ":" + provider;
    let entry = recent.get(cacheKey);
    if (!entry || entry.expires <= Date.now()) {
      const result = modelSignal(provider, key, model, { ...context, price: quote, features })
        .then(signal => ({ signal, price: quote.price, publishTime: quote.publishTime }));
      entry = { expires: Date.now() + 30000, result };
      recent.set(cacheKey, entry);
    }
    const analysis = await entry.result;
    if (!usableSettlementQuote(quote, Date.now() / 1000)) return wait("The Pyth price expired during analysis. Analyze again for the latest price.");
    if (analysis.signal && Date.now() / 1000 - analysis.publishTime <= 60) {
      return NextResponse.json({ ...context, source: provider, model, signalPrice: analysis.price, signalTime: analysis.publishTime, signal: analysis.signal });
    }
  }
  return NextResponse.json({ ...context, source: "fallback", signal: momentumSignal(features) });
}
