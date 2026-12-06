import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { PublicKey } from "@solana/web3.js";
import { triggerMessage, type TriggerIntent } from "./trigger-intent";
import { authorizedTrigger } from "./verify-trigger";

test("trigger authorization binds the wallet, position, price, action and expiry", () => {
  const pair = generateKeyPairSync("ed25519");
  const owner = new PublicKey(
    pair.publicKey.export({ type: "spki", format: "der" }).subarray(-32),
  ).toBase58();
  const timestamp = Date.now();
  const intent: TriggerIntent = {
    action: "create",
    owner,
    timestamp,
    marketKey: "SOLUSD",
    position: owner,
    openedAt: Math.floor(timestamp / 1000),
    sizeUsd: 200,
    type: "STOP_LOSS",
    side: "LONG",
    triggerPrice: 48,
  };
  const signature = sign(
    null,
    Buffer.from(triggerMessage(intent)),
    pair.privateKey,
  ).toString("base64");
  assert.ok(authorizedTrigger(intent, signature, timestamp));
  assert.equal(
    authorizedTrigger({ ...intent, triggerPrice: 50 }, signature, timestamp),
    false,
  );
  assert.equal(
    authorizedTrigger({ ...intent, openedAt: 1 }, signature, timestamp),
    false,
  );
  assert.equal(
    authorizedTrigger(
      { ...intent, action: "cancel", id: "other" },
      signature,
      timestamp,
    ),
    false,
  );
  assert.equal(authorizedTrigger(intent, signature, timestamp + 120001), false);
  assert.equal(authorizedTrigger(intent, "invalid", timestamp), false);
});
