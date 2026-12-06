import { createPublicKey, verify } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { triggerMessage, type TriggerIntent } from "./trigger-intent";

export function authorizedTrigger(
  intent: TriggerIntent,
  signature: unknown,
  now = Date.now(),
) {
  if (
    typeof signature !== "string" ||
    !Number.isSafeInteger(intent.timestamp) ||
    intent.timestamp > now + 5000 ||
    now - intent.timestamp > 120000
  )
    return false;
  try {
    const bytes = Buffer.from(signature, "base64");
    if (bytes.length !== 64 || bytes.toString("base64") !== signature)
      return false;
    const publicKey = createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        new PublicKey(intent.owner).toBuffer(),
      ]),
      type: "spki",
      format: "der",
    });
    return verify(null, Buffer.from(triggerMessage(intent)), publicKey, bytes);
  } catch {
    return false;
  }
}
