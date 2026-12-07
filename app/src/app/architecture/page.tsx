import { SiteNav } from "@/features/landing/film/SiteNav";
import "@/features/landing/guide.css";
import {
  Bot,
  CandlestickChart,
  Database,
  Radio,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { architecture } from "@/lib/architecture";

const simpleStack = [
  {
    title: "Wallet",
    body: "User connects a Solana devnet wallet and signs deposits, opens, closes, and withdrawals.",
    icon: Wallet,
  },
  {
    title: "Trading App",
    body: "Next.js terminal shows real-time Pyth prices, candles, positions, TP/SL orders, and account state.",
    icon: CandlestickChart,
  },
  {
    title: "Backend APIs",
    body: "API routes handle faucet minting, AI signals, indexed trade history, candles, and trigger-order storage.",
    icon: Database,
  },
  {
    title: "Pyth Oracles",
    body: "Hermes streams display prices. On-chain Pyth accounts verify execution and settlement prices.",
    icon: Radio,
  },
  {
    title: "Brute Program",
    body: "Anchor program manages BRUTE collateral, positions, liquidations, risk checks, fees, and settlement.",
    icon: ShieldCheck,
  },
  {
    title: "AI + Keeper",
    body: "AI gives read-only signals. The keeper watches DB trigger orders and closes positions on devnet.",
    icon: Bot,
  },
];

export default function ArchitecturePage() {
  return (
    <main className="bf-film bf-editorial">
      <SiteNav />
      <div className="bf-protocol">
        <header className="bf-protocol-hero">
          <div className="bf-tag">Protocol architecture</div>
          <h1>Wallet to settlement.</h1>
          <p>Follow a trade from your wallet through Pyth price verification to the Brute collateral vault on Solana devnet.</p>
        </header>
        <div className="bf-stripe" aria-hidden="true" />
        <section aria-label="Protocol components" className="bf-matrix">
          {simpleStack.map(({ title, body, icon: Icon }) => (
            <article key={title}>
              <Icon size={24} aria-hidden="true" />
              <h2>{title}</h2>
              <p>{body}</p>
            </article>
          ))}
        </section>
        <div className="bf-protocol-details">
          <section>
            <h2>Trade lifecycle</h2>
            <ol>{architecture.flows.map(flow => <li key={flow}>{flow}</li>)}</ol>
          </section>
          <section>
            <h2>What runs where</h2>
            {architecture.layers.map(layer => (
              <div key={layer.name}>
                <h3>{layer.name}</h3>
                <ul>{layer.items.slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul>
              </div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
