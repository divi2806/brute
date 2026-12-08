import idl from "./brute-idl.json";

export const architecture = {
  product: "Brute",
  network: "Solana Devnet",
  collateral: "BRUTE SPL token",
  programId: process.env.NEXT_PUBLIC_BRUTE_PROGRAM_ID ?? idl.address,
  mint: process.env.NEXT_PUBLIC_BRUTE_MINT ?? null,
  layers: [
    {
      name: "Frontend Terminal",
      items: [
        "Wallet connection",
        "Pyth Hermes live prices",
        "Pyth Benchmarks candles",
        "Order confirmation",
        "Portfolio and positions",
        "AI signal panel",
      ],
    },
    {
      name: "Backend API",
      items: [
        "/api/candles for historical OHLC",
        "/api/trades for devnet program activity",
        "/api/health for RPC status",
        "/api/agent/signal for Claude or OpenCode market analysis",
        "/api/architecture for product map",
      ],
    },
    {
      name: "Solana Program",
      items: [
        "BRUTE collateral vault",
        "User collateral accounts",
        "Market PDAs",
        "Position PDAs",
        "Open and close position instructions",
        "Liquidation instruction",
        "Risk limits and oracle freshness checks",
      ],
    },
    {
      name: "Oracle Layer",
      items: [
        "Pyth push oracle accounts for execution",
        "Pyth Hermes SSE for real-time display",
        "Pyth Benchmarks for chart history",
        "Feed-id, owner, freshness, and confidence validation",
      ],
    },
  ],
  flows: [
    "Connect wallet",
    "Mint or deposit BRUTE collateral",
    "Select market",
    "Stream display price from Hermes",
    "Confirm order with price age and confidence",
    "Program verifies Pyth push account on-chain",
    "Position PDA is opened",
    "PnL updates from live mark price",
    "Close or liquidate with fresh oracle verification",
    "Collateral settles back to user account",
  ],
};
