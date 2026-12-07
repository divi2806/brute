import assert from "node:assert/strict";
import { test } from "node:test";
import { days, move, receipt, savedBars, session } from "./market";

test("the February study compares both longs at the same observed low", () => {
  assert.equal(days.length, 28);
  assert.deepEqual(
    [session.day, session.open, session.low, session.close],
    [24, 167.95, 137.77, 141.79],
  );
  const baseline = receipt(2, move);
  const leveraged = receipt(5, move);
  assert.equal(baseline.equity.toFixed(2), "63.86");
  assert.equal(baseline.eligible, false);
  assert.equal(leveraged.equity.toFixed(2), "9.65");
  assert.equal(leveraged.eligible, true);
  assert.equal(leveraged.maintenance, 30);
  assert.equal(receipt(2, 0.02).equity, 103.8);
});
test("the offline tape contains one day of ordered quarter-hour candles", () => {
  assert.equal(savedBars.length, 96);
  for (const [index, bar] of savedBars.entries()) {
    assert.ok(bar.low <= Math.min(bar.open, bar.close));
    assert.ok(bar.high >= Math.max(bar.open, bar.close));
    if (index > 0) assert.equal(bar.time - savedBars[index - 1].time, 900);
  }
});
