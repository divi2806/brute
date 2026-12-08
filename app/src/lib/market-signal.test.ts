import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../app/api/agent/signal/route";
import { FEEDS } from "./feeds";

test("Analyze retains the original provider and momentum paths", async t => {
  const originalKey = process.env.OPENCODE_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  t.after(() => {
    if (anthropicKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = anthropicKey;
    if (originalKey === undefined) delete process.env.OPENCODE_API_KEY;
    else process.env.OPENCODE_API_KEY = originalKey;
  });

  const now = Math.floor(Date.now() / 1000);
  let clock = now;
  t.mock.method(Date, "now", () => clock * 1000);
  const bucket = Math.floor(now / 300) * 300;
  let published = now;
  let candleCount = 18;
  let recentClose = 103;
  let mode = "valid";
  let modelCalls = 0;
  const externalSignal = { bias: "LONG", confidence: 60, entry: 100, invalidation: 99, takeProfit: 102, rationale: "Test result" };
  t.mock.method(globalThis, "fetch", async (url: string | URL) => {
    const path = String(url);
    if (path.includes("/v2/updates/price/latest")) return Response.json({ parsed: [{ id: FEEDS.SOL_USD.slice(2), price: { price: "10000", expo: -2, conf: "1", publish_time: published } }] });
    if (path.includes("/shims/tradingview/history")) {
      const closes = Array.from({ length: candleCount }, (_, i) => i < 12 ? 100 : recentClose);
      return Response.json({ s: "ok", t: closes.map((_, i) => bucket - (candleCount - i - 1) * 300), o: closes, h: closes, l: closes, c: closes });
    }
    if (path === "https://api.anthropic.com/v1/messages") {
      modelCalls++;
      return Response.json({ content: [{ type: "text", text: JSON.stringify(externalSignal) }] });
    }
    if (path.endsWith("/chat/completions")) {
      modelCalls++;
      if (mode === "offline") throw new Error("offline");
      const content = mode === "valid" ? JSON.stringify(externalSignal) : "{}";
      return Response.json({ choices: [{ message: { content } }] });
    }
    return new Response(null, { status: 503 });
  });
  const analyze = async (marketKey = "SOLUSD") => {
    const response = await POST(new Request("http://localhost/api/agent/signal", {
      method: "POST", body: JSON.stringify({ marketKey }),
    }));
    return { status: response.status, ...await response.json() };
  };

  delete process.env.OPENCODE_API_KEY;
  const long = await analyze();
  assert.equal(long.source, "fallback");
  assert.equal(long.signal.bias, "LONG");
  assert.equal(long.signal.entry, 100);
  assert.equal(long.signal.confidence, 72);
  assert.equal(long.signal.takeProfit, 101.2);
  recentClose = 97;
  assert.equal((await analyze()).signal.bias, "SHORT");
  recentClose = 100;
  assert.equal((await analyze()).signal.bias, "WAIT");
  assert.equal(modelCalls, 0);

  process.env.OPENCODE_API_KEY = "local-test";
  const model = await analyze();
  assert.equal(model.source, "opencode");
  assert.deepEqual(model.signal, externalSignal);
  assert.equal((await analyze()).source, "opencode");
  for (mode of ["offline", "invalid"]) {
    clock += 31;
    published = clock;
    assert.equal((await analyze()).source, "fallback");
  }
  process.env.ANTHROPIC_API_KEY = "test-claude";
  const claude = await analyze();
  assert.equal(claude.source, "anthropic");
  assert.deepEqual(claude.signal, externalSignal);
  published -= 120;
  const stale = await analyze();
  assert.equal(stale.signal.bias, "WAIT");
  assert.equal(stale.signal.entry, null);
  assert.equal(stale.signal.confidence, null);
  published = clock;
  candleCount = 10;
  assert.equal((await analyze()).signal.entry, null);
  assert.equal(modelCalls, 4);
  assert.equal((await analyze("invalid")).status, 400);
});
