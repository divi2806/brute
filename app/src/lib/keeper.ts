import { Connection, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { MARKETS, fetchPythPrice } from "@/lib/feeds";

export async function runKeeperOnce() {
  const connection = new Connection(
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? clusterApiUrl("devnet"),
    "confirmed",
  );
  const programId = new PublicKey(
    process.env.NEXT_PUBLIC_BRUTE_PROGRAM_ID ??
      "11111111111111111111111111111111",
  );

  const prices = await Promise.all(
    MARKETS.map(async (market) => ({
      market: market.symbol,
      price: await fetchPythPrice(market.feedKey),
    })),
  );

  return {
    cluster: connection.rpcEndpoint,
    programId: programId.toBase58(),
    checkedAt: new Date().toISOString(),
    prices,
  };
}
