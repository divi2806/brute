import { useMarketData } from "@/components/market-data";
import { SkeletonValue } from "@/components/skeleton";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Search, ArrowUpRight } from "lucide-react";
import { getMarketStatus, MARKETS } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";
import { formatUsd } from "@/lib/utils";
import { Heading } from "./ui";
import { utc } from "./content/market";
import { useQuotes } from "./hooks";
const categories = ["All markets", "Crypto", "Equities", "Metals", "Forex"];
export function Terms() {
  const { snapshotLoading } = useMarketData();
  const prices = useQuotes();
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState("All markets");
  const markets = MARKETS.filter(
    (m) =>
      (category === "All markets" || m.category === category) &&
      (m.name + " " + m.symbol)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="br-section" id="listed-title">
      <header className="br-intro">
        <Heading label="Market directory">
          Eight markets. The terms of each trade.
        </Heading>
        <p>
          Compare leverage limits, entry fees and maintenance requirements. Open
          an instrument to view its chart and order ticket.
        </p>
      </header>
      <div className="br-controls">
        <div className="br-filters" aria-label="Asset class">
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <label>
          <Search size={15} />
          <input
            type="search"
            aria-label="Search listed markets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search markets"
          />
        </label>
      </div>
      <p className="br-swipe">
        Scroll the table to see fees and margin limits.
      </p>
      <div
        className="br-table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Market terms, scroll horizontally to see all columns"
      >
        <table>
          <caption className="sr-only">
            Listed perpetuals, latest Pyth quotes and configured market terms
          </caption>
          <thead>
            <tr>
              {[
                "Instrument",
                "Pyth price",
                "Published · UTC",
                "Max leverage",
                "Entry fee",
                "Maintenance",
              ].map((t) => (
                <th key={t} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => {
              const quote = prices[m.key];
              return (
                <tr key={m.key}>
                  <th scope="row">
                    <Link href={marketPath(m)}>
                      <Image
                        unoptimized
                        width="24"
                        height="24"
                        loading="lazy"
                        alt=""
                        src={m.icon}
                      />
                      <span>
                        {m.name}
                        <small>{m.symbol}</small>
                      </span>
                      <ArrowUpRight size={13} />
                    </Link>
                  </th>
                  <td>
                    {quote ? formatUsd(quote.price) : snapshotLoading ? <SkeletonValue /> : "Awaiting feed"}
                    {quote && !getMarketStatus(m, quote.publishTime).isOpen && (
                      <small className="br-delayed">Last published</small>
                    )}
                  </td>
                  <td>
                    {quote ? (
                      <time
                        dateTime={new Date(
                          quote.publishTime * 1000,
                        ).toISOString()}
                      >
                        {utc(quote.publishTime).slice(0, -4)}
                      </time>
                    ) : (
                      snapshotLoading ? <SkeletonValue /> : "—"
                    )}
                  </td>
                  <td>{m.maxLeverage}×</td>
                  <td>{(m.takerFeeBps / 100).toFixed(2)}%</td>
                  <td>{(m.maintMarginBps / 100).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {markets.length === 0 && (
        <p className="br-note">No matching instruments.</p>
      )}
    </section>
  );
}
