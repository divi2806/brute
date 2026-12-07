import { Heading, Ledger } from "./ui";
import { receipt, usd } from "./content/market";
export function Lifecycle() {
  const trade = receipt(2, 0.02);
  const steps: { title: string; body: string; rows: [string, string][] }[] = [
    {
      title: "Fund the vault",
      body: "Mint test BRUTE from the faucet and deposit it into the protocol vault.",
      rows: [
        ["Deposit", "100 BRUTE"],
        ["Free collateral", "100 BRUTE"],
      ],
    },
    {
      title: "Size the long",
      body: "Choose SOL/USD and set the size to twice the collateral you commit.",
      rows: [
        ["Margin", "100 BRUTE"],
        ["Exposure", usd(trade.size)],
      ],
    },
    {
      title: "Open on Solana",
      body: "The program verifies the entry mark and credits the opening fee to its protocol reserve.",
      rows: [
        ["Entry fee", trade.fee.toFixed(2) + " BRUTE"],
        ["Position margin", (100 - trade.fee).toFixed(2) + " BRUTE"],
      ],
    },
    {
      title: "Settle the trade",
      body: "If SOL rises 2%, a long earns on its full exposure. Closing releases margin plus P&L, adjusted for funding.",
      rows: [
        ["Price P&L", "+" + trade.pnl.toFixed(2) + " BRUTE"],
        ["Returned", trade.equity.toFixed(2) + " BRUTE"],
      ],
    },
  ];
  return (
    <section className="br-section" id="how-it-works">
      <header className="br-intro">
        <Heading label="Trade lifecycle">
          Follow 100 BRUTE through one long.
        </Heading>
        <p>
          A worked example on SOL/USD with a 2× position, a 2% rise and zero
          accrued funding.
        </p>
      </header>
      <ol className="br-steps br-flush">
        {steps.map((s, i) => (
          <li key={s.title}>
            <span className="br-step-no">0{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <Ledger rows={s.rows} />
          </li>
        ))}
      </ol>
    </section>
  );
}
