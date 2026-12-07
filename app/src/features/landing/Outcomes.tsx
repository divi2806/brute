import { useState } from "react";
import { Heading, Ledger } from "./ui";
import { move, pct, receipt, session, usd, sol } from "./content/market";
export function Outcomes() {
  const [multiple, setMultiple] = useState(5);

  return (
    <section className="br-section" id="position-sizing">
      <header className="br-intro">
        <Heading label="Margin study">
          Same SOL candle. Two different positions.
        </Heading>
        <p>
          Give each long 100 BRUTE at the February 24 open. Change the second
          position’s leverage to see how much equity would remain at the low.
        </p>
      </header>
      <div className="br-receipts br-flush">
        {[2, multiple].map((lev, i) => {
          const row = receipt(lev, move);
          return (
            <article key={i}>
              <header className="br-receipt-head">
                <h3>{lev}× long</h3>
                {i === 1 ? (
                  <label>
                    Leverage{" "}
                    <select
                      value={multiple}
                      onChange={(e) => setMultiple(Number(e.target.value))}
                    >
                      {Array.from({ length: sol.maxLeverage }, (_, j) => (
                        <option key={j} value={j + 1}>
                          {j + 1}×
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span className="br-label">Baseline</span>
                )}
              </header>
              <Ledger
                rows={[
                  ["Starting margin", "100.00 BRUTE"],
                  ["Exposure", usd(row.size)],
                  ["Opening fee", row.fee.toFixed(2) + " BRUTE"],
                  ["Trading P&L", row.pnl.toFixed(2) + " BRUTE"],
                  ["Maintenance", row.maintenance.toFixed(2) + " BRUTE"],
                ]}
              />
              <div className="br-result">
                <span className="br-label">Equity at session low</span>
                <strong>
                  {row.equity.toFixed(2)} <small>BRUTE</small>
                </strong>
                <div className="br-gauge">
                  <i style={{ width: Math.min(100, row.maintenance) + "%" }} />
                  <b
                    style={{
                      left: Math.max(0, Math.min(100, row.equity)) + "%",
                    }}
                  />
                </div>
                <span>
                  {row.eligible ? "Below maintenance" : "Above maintenance"} ·
                  boundary {usd(session.open * (1 + row.boundary))}
                </span>
              </div>
            </article>
          );
        })}
      </div>
      <p className="br-note">
        Historical model using the Coinbase open and low ({pct(move)}), a{" "}
        {sol.takerFeeBps / 100}% entry fee and zero funding. Hatching shows
        equity below maintenance. Brute checks liquidation eligibility against
        Pyth.
      </p>
    </section>
  );
}
