import { notFound } from "next/navigation";
import { TradingTerminal } from "@/components/trading-terminal";
import { MARKETS } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";

const instruments = new Map(
  MARKETS.map((market) => [marketPath(market).split("/").pop()!, market]),
);
type Props = { params: Promise<{ market: string }> };

export function generateStaticParams() {
  return Array.from(instruments.keys(), (market) => ({ market }));
}

export async function generateMetadata({ params }: Props) {
  const instrument = instruments.get((await params).market);
  return {
    title: instrument
      ? `${instrument.symbol} perpetual | Brute`
      : "Unknown market | Brute",
  };
}

export default async function MarketPage({ params }: Props) {
  const market = instruments.get((await params).market);
  if (!market) notFound();
  return <TradingTerminal key={market.key} selected={market} />;
}
