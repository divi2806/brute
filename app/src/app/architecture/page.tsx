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
    <>
      <main className="exchange-main space-y-6">
        <header className="architecture-intro">
          <span className="eyebrow">Protocol architecture</span>
          <h1>Wallet to settlement</h1>
          <p>
            Follow a trade from the wallet through Pyth price verification to
            the Brute collateral vault on Solana devnet.
          </p>
        </header>
        <section className="architecture-stack">
          {simpleStack.map(({ title, body, icon: Icon }) => (
            <article key={title}>
              <Icon size={24} />
              <h2>{title}</h2>
              <p>{body}</p>
            </article>
          ))}
        </section>
        <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="rounded-xl border border-border bg-muted/45 p-5">
            <p className="text-xs uppercase text-muted-foreground">
              Trade lifecycle
            </p>
            <div className="mt-4 space-y-2">
              {architecture.flows.map((flow, index) => (
                <div
                  key={flow}
                  className="flex gap-3 rounded-md border border-border/60 bg-background/40 p-3"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-muted font-mono text-[11px] font-bold text-foreground">
                    {index + 1}
                  </span>
                  <span className="text-sm text-muted-foreground">{flow}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/45 p-5">
            <p className="text-xs uppercase text-muted-foreground">
              What runs where
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {architecture.layers.slice(0, 4).map((layer) => (
                <div
                  key={layer.name}
                  className="rounded-lg border border-border bg-background/40 p-4"
                >
                  <h2 className="text-sm font-bold">{layer.name}</h2>
                  <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                    {layer.items.slice(0, 3).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
