export const questions = [
  [
    "What do I need to try Brute?",
    "Connect a Solana devnet wallet with devnet SOL for transaction fees. The faucet in Settings supplies test BRUTE. Deposit it as collateral before opening a position.",
  ],
  [
    "Do I own the stock, metal or token?",
    "A perpetual gives you exposure to the change in its quoted price. Your collateral and settlement stay in BRUTE. Buying an equity perpetual gives you no shares, dividends or voting rights.",
  ],
  [
    "What happens if the price feed goes stale?",
    "The program checks the signed oracle update when it processes your transaction. Opening, closing and liquidation require an acceptable price. A stale update can delay your exit.",
  ],
  [
    "How does funding affect my position?",
    "Brute tracks the imbalance between long and short open interest. The funding index changes over time. Your side, size and holding period determine the funding credited or deducted at settlement.",
  ],
  [
    "When can a position be liquidated?",
    "When margin plus price P&L, adjusted for funding, falls below the market’s maintenance requirement, a liquidator can close the position. The threshold depends on the instrument and your exposure.",
  ],
] as const;
