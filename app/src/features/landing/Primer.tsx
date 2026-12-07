export function Primer() {
  return (
    <section
      className="br-section br-primer br-flush"
      id="primer"
      aria-label="How Brute works"
    >
      {[
        [
          "Instrument",
          "A perpetual tracks a price.",
          "Choose a market and take a long or short position. Your profit or loss follows its USD price. The contract has no expiry.",
        ],
        [
          "Collateral",
          "One balance across markets.",
          "Deposit devnet BRUTE. Choose how much to set aside as margin and how much market exposure to take against it.",
        ],
        [
          "Settlement",
          "A price verified on Solana.",
          "At entry and close, the program reads a signed Pyth update. The terminal shows when that price was published.",
        ],
      ].map(([label, title, body]) => (
        <article key={label}>
          <div className="br-label">{label}</div>
          <h3>{title}</h3>
          <p>{body}</p>
        </article>
      ))}
    </section>
  );
}
