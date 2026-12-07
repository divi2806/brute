import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = new URL(process.argv[2]);
const idl = JSON.parse(await readFile(new URL("../src/lib/brute-idl.json", import.meta.url), "utf8"));

async function check(path, verify) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, path + " returned " + response.status);
  await verify(response);
  console.log("Passed", path);
}

const checks = [
  check("/trade/sol-usd", async response => assert.match(await response.text(), /SOL\/USD/i)),
  check("/api/health", async response => assert.equal((await response.json()).cluster, "devnet")),
  check("/api/ready", async response => assert.equal((await response.json()).ok, true)),
  check("/api/trades?market=SOL%2FUSD&limit=1", async response => {
    const result = await response.json();
    assert.equal(result.source, "postgres-indexed-anchor-events");
    assert.equal(result.programId, idl.address);
    assert.ok(Array.isArray(result.trades));
  }),
  check("/api/candles?market=SOLUSD&count=2", async response => {
    const result = await response.json();
    assert.ok(result.candles?.length && Number.isFinite(result.candles.at(-1).close));
    assert.ok(result.source);
  }),
  check("/api/orders", async response => {
    const result = await response.json();
    assert.ok(Array.isArray(result.orders));
    assert.equal(typeof result.canCreate, "boolean");
  }),
];
for (const result of await Promise.allSettled(checks)) {
  if (result.status === "rejected") {
    console.error(result.reason.message);
    process.exitCode = 1;
  }
}
