import { useInView } from "motion/react";
import { useRef } from "react";
import { useReferenceFeed } from "@/components/market-depth";
import { Heading, Ledger, Source } from "./ui";
import { usd, utc, sources } from "./content/market";
import { useQuotes } from "./hooks";
function Book() {
  const { book, status } = useReferenceFeed("SOL");
  const rows = [
    ...(book?.levels[1].slice(0, 3) ?? [])
      .reverse()
      .map((l) => ({ ...l, side: "Ask" })),
    ...(book?.levels[0].slice(0, 3) ?? []).map((l) => ({ ...l, side: "Bid" })),
  ];
  return (
    <>
      <div className="br-minihead">
        <span>Side</span>
        <span>Price · USD</span>
        <span>Size · SOL</span>
      </div>
      {rows.length ? (
        rows.map((r) => (
          <div className="br-minirow" key={r.side + r.px}>
            <span>{r.side}</span>
            <span>{"$" + r.px}</span>
            <span>{Number(r.sz).toLocaleString("en-US")}</span>
          </div>
        ))
      ) : (
        <p className="br-wait">
          {status === "Offline"
            ? "Reference depth unavailable."
            : "Waiting for reference depth."}
        </p>
      )}
      <div className="br-caption">
        <Source href={sources.depth}>Hyperliquid</Source>
        <span>{book ? utc(book.time / 1000) : status}</span>
      </div>
    </>
  );
}
export function PriceFormation() {
  const quote = useQuotes().SOLUSD;
  const ref = useRef<HTMLElement>(null),
    visible = useInView(ref, { margin: "200px", once: true });
  return (
    <section className="br-section" ref={ref} id="oracle-pricing">
      <header className="br-intro">
        <Heading label="Price formation">
          Read the book. Check the oracle.
        </Heading>
        <p>
          The SOL terminal puts external bids, asks and trades beside the chart.
          Brute uses a verified Pyth update when your transaction reaches
          Solana.
        </p>
      </header>
      <div className="br-two br-flush">
        <article>
          <div className="br-label">Reference venue</div>
          <h3>Resting SOL orders</h3>
          {visible ? (
            <Book />
          ) : (
            <p className="br-wait">Waiting for reference depth.</p>
          )}
        </article>
        <article>
          <div className="br-label">Execution oracle</div>
          <h3>Pyth SOL / USD</h3>
          <div className="br-price">{quote ? usd(quote.price) : "Pending"}</div>
          <Ledger
            rows={[
              [
                "Confidence interval",
                quote?.conf !== undefined
                  ? "± " + usd(quote.conf)
                  : "Awaiting feed",
              ],
              ["Published", quote ? utc(quote.publishTime) : "Awaiting feed"],
            ]}
          />
          <div className="br-caption">
            <Source href={sources.pyth}>Pyth price feed</Source>
          </div>
        </article>
      </div>
    </section>
  );
}
