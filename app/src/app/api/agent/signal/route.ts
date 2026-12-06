import { NextResponse } from "next/server";
import { MARKETS, fetchPythPrice, getMarketStatus } from "@/lib/feeds";

type SignalRequest = {
  marketKey?: string;
};

const DEFAULT_BASE_URL = "https://opencode.ai/zen/v1";
const DEFAULT_MODEL = "kimi-k2.6";

async function fetchCandles(origin: string, marketKey: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(`${origin}/api/candles?market=${marketKey}&resolution=5&count=36`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = await response.json();
    return Array.isArray(payload.candles) ? payload.candles : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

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

function computeFeatures(candles: any[], price: number) {
  const closes = candles.map((c) => Number(c.close)).filter(Number.isFinite);
  const highs = candles.map((c) => Number(c.high)).filter(Number.isFinite);
  const lows = candles.map((c) => Number(c.low)).filter(Number.isFinite);
  const recent = closes.slice(-6);
  const prior = closes.slice(-18, -6);
  const recentAverage =
    recent.length > 0 ? recent.reduce((sum, value) => sum + value, 0) / recent.length : price;
  const priorAverage =
    prior.length > 0 ? prior.reduce((sum, value) => sum + value, 0) / prior.length : price;
  const momentumBps = priorAverage > 0 ? ((recentAverage - priorAverage) / priorAverage) * 10_000 : 0;
  return {
    price,
    candleCount: closes.length,
    recentAverage,
    priorAverage,
    momentumBps: Number(momentumBps.toFixed(2)),
    rangeHigh: highs.length ? Math.max(...highs) : price,
    rangeLow: lows.length ? Math.min(...lows) : price,
  };
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as SignalRequest;
  const market = MARKETS.find((item) => item.key === body.marketKey);
  if (!market) return NextResponse.json({ error: "Unknown market." }, { status: 400 });
  const apiKey = process.env.OPENCODE_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Live analysis is unavailable." }, { status: 503 });
  const origin = new URL(request.url).origin;
  const [price, candles] = await Promise.all([
    fetchPythPrice(market.feedKey).catch(() => null),
    fetchCandles(origin, market.key),
  ]);
  if (!price || candles.length < 18 || Math.abs(Date.now() / 1000 - price.publishTime) > 60 || Date.now() / 1000 - candles.at(-1).time > 600) return NextResponse.json({ error: "Fresh oracle and candle history required." }, { status: 503 });
  const status = getMarketStatus(market, price.publishTime);

  const baseUrl = process.env.LLM_BASE_URL ?? DEFAULT_BASE_URL;
  const model = process.env.LLM_MODEL ?? DEFAULT_MODEL;

  const features = computeFeatures(candles, price.price);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are Brute's devnet perps signal agent. Return compact JSON only. Educational signals only, not financial advice. If market is closed or oracle stale, use WAIT.",
        },
          {
            role: "user",
            content: JSON.stringify({
              market: market.symbol,
              category: market.category,
              maxLeverage: market.maxLeverage,
              price,
              status,
              features,
              requiredJson:
                "JSON only: bias LONG|SHORT|WAIT, confidence 0-100, entry, invalidation, takeProfit, rationale max 160 chars, riskNote max 140 chars.",
            }),
          },
        ],
      }),
    });
  } catch {
    clearTimeout(timeout);
    return NextResponse.json({ error: "Live analysis is unavailable." }, { status: 503 });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    return NextResponse.json({ error: "Live analysis is unavailable." }, { status: 503 });
  }

  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content ?? "";
  const signal = parseSignalContent(content);
  if (!signal || !["LONG", "SHORT", "WAIT"].includes(signal.bias) || !Number.isFinite(signal.confidence) || signal.confidence < 0 || signal.confidence > 100 || typeof signal.rationale !== "string") {
    return NextResponse.json({ error: "Analysis provider returned an incomplete response." }, { status: 502 });
  }

  return NextResponse.json({
    source: "opencode",
    model,
    market: market.symbol,
    status,
    signal,
  });
}
