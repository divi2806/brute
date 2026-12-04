import { MarketBoard } from "@/components/market-board";

export const metadata = { title: "Markets | Brute" };

export default async function MarketsPage({
  searchParams,
}: {
  searchParams: Promise<{ asset?: string; view?: string }>;
}) {
  const { asset, view } = await searchParams;
  return <MarketBoard category={asset} watchlist={view === "watchlist"} />;
}
