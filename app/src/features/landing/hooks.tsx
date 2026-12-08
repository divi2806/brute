import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMarketData } from "@/components/market-data";
import { loadMarketHistory, type History } from "@/lib/market-history";
import { savedBars, sol } from "./content/market";
type Quotes = ReturnType<typeof useMarketData>["prices"];
const QuoteContext = createContext<Quotes>({});
export const useQuotes = () => useContext(QuoteContext);
export function LandingQuotes({ children }: { children: ReactNode }) {
  const { prices } = useMarketData();
  const latest = useRef(prices);
  const [quotes, setQuotes] = useState(prices);
  useEffect(() => {
    latest.current = prices;
  }, [prices]);
  useEffect(() => {
    const timer = setInterval(() => setQuotes(latest.current), 400);
    return () => clearInterval(timer);
  }, []);
  return (
    <QuoteContext.Provider value={quotes}>{children}</QuoteContext.Provider>
  );
}
export function useSolHistory() {
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<History>({
    candles: savedBars,
    source: "Coinbase spot",
  });
  useEffect(() => {
    let disposed = false;
    async function refresh() {
      try {
        const next = await loadMarketHistory(sol, 15, 96);
        if (
          !disposed &&
          next.candles.length > 1 &&
          next.candles.at(-1)!.time >= savedBars.at(-1)!.time
        )
          setHistory(next);
      } catch {} finally {
        if (!disposed) setLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, []);
  return { ...history, loading, archived: history.candles === savedBars };
}
