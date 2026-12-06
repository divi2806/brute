import idl from "./brute-idl.json";

export type TriggerIntent = {
  action: "create" | "cancel";
  owner: string;
  timestamp: number;
  id?: string;
  marketKey?: string;
  type?: string;
  side?: string;
  triggerPrice?: number;
  position?: string;
  openedAt?: number;
  sizeUsd?: number;
};

export function triggerMessage(intent: TriggerIntent) {
  const lines = [
    "Brute devnet trigger order",
    "Program: " + (process.env.NEXT_PUBLIC_BRUTE_PROGRAM_ID ?? idl.address),
    "Wallet: " + intent.owner,
    "Action: " + intent.action,
    "Issued: " + intent.timestamp,
  ];
  if (intent.action === "cancel") lines.push("Order: " + intent.id);
  else
    lines.push(
      "Market: " + intent.marketKey,
      "Position: " + intent.position,
      "Opened: " + intent.openedAt,
      "Direction: " + intent.side,
      "Trigger: " + intent.type,
      "Price USD: " + intent.triggerPrice,
      "Size USD: " + intent.sizeUsd,
    );
  return lines.join("\n");
}
