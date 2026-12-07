import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAccumulatorUpdateData, parsePriceFeedMessage } from "@pythnetwork/price-service-sdk";
import { freshUpdateBatches } from "./oracle-updates";

function message(id: number, time: number, price = 10000n, confidence = 50n) {
  const bytes = Buffer.alloc(85);
  bytes.fill(id, 1, 33);
  bytes.writeBigInt64BE(price, 33);
  bytes.writeBigUInt64BE(confidence, 41);
  bytes.writeInt32BE(-2, 49);
  bytes.writeBigUInt64BE(BigInt(time), 53);
  return Buffer.concat([Buffer.from([0, bytes.length]), bytes, Buffer.from([0])]);
}

test("relay retains only requested fresh signed leaves with usable confidence", () => {
  const leaves = [message(1, 999), message(2, 900), message(3, 998), message(4, 999), message(5, 1003), message(6, 998, -2n), message(7, 999, 10000n, 51n), message(8, 995), message(1, 999)];
  const data = Buffer.concat([Buffer.from("504e4155010000000000", "hex"), Buffer.from([leaves.length]), ...leaves]);
  const due = new Map([1, 2, 3, 5, 6, 7, 8].map(id => [Buffer.alloc(32, id).toString("hex"), id === 8 ? 995 : 0]));
  const batches = freshUpdateBatches([data.toString("base64")], due, 1000);
  const ids = batches.flatMap(batch => parseAccumulatorUpdateData(Buffer.from(batch, "base64")).updates.map(update => parsePriceFeedMessage(update.message).feedId[0]));
  assert.deepEqual(ids, [1, 3]);
});
