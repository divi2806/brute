import { useEffect, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import { useInView, useReducedMotion } from "motion/react";
import { MARKETS } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";
import { useQuotes } from "../hooks";
import { sol, usd } from "../content/market";
import { Cipher, Counter } from "./Visuals";

const cells = Array.from({ length: 96 }, (_, i) => ({
  market: MARKETS[(i * 5 + Math.floor(i / 12)) % MARKETS.length],
  art: [3, 21, 48, 62, 85, 95].includes(i),
  label: [6, 12, 22, 26, 32, 44, 48, 51, 70, 80, 91].includes(i),
}));
const integer = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export function Workflow() {
  const area = useRef<HTMLElement>(null),
    grid = useRef<HTMLDivElement>(null);
  const visible = useInView(area, { amount: 0.35 }),
    reduced = useReducedMotion();
  const [cycle, setCycle] = useState(0),
    [hot, setHot] = useState(-1);
  const [marketKey, setMarketKey] = useState(sol.key),
    [margin, setMargin] = useState("100"),
    [leverage, setLeverage] = useState(2),
    [short, setShort] = useState(false);
  const market = MARKETS.find((m) => m.key === marketKey)!,
    prices = useQuotes();
  const valid =
    margin.trim() !== "" &&
    Number.isFinite(Number(margin)) &&
    Number(margin) > 0 &&
    Number(margin) <= 1e7;
  const notional = valid ? Number(margin) * leverage : 0;
  useEffect(() => {
    if (!visible || reduced) return;
    setCycle((n) => n + 1);
    const timer = setInterval(() => setCycle((n) => n + 1), 2600);
    return () => clearInterval(timer);
  }, [visible, reduced]);
  function pointer(e: PointerEvent<HTMLElement>) {
    if (e.pointerType === "touch" || !grid.current) return;
    const r = grid.current.getBoundingClientRect();
    const col = Math.floor(((e.clientX - r.left) / r.width) * 12),
      row = Math.floor(((e.clientY - r.top) / r.height) * 8);
    setHot(col >= 0 && col < 12 && row >= 0 && row < 8 ? row * 12 + col : -1);
  }
  return (
    <section
      ref={area}
      id="workflow"
      className="bf-workflow"
      onPointerMove={pointer}
      onPointerLeave={() => setHot(-1)}
    >
      <div ref={grid} className="bf-grid" aria-hidden="true">
        {cells.map((c, i) => {
          const active =
            hot >= 0 &&
            Math.abs((i % 12) - (hot % 12)) +
              Math.abs(Math.floor(i / 12) - Math.floor(hot / 12)) <=
              1;
          return (
            <div
              key={i}
              data-active={active}
              className={c.art ? "bf-grid-art" : undefined}
              style={
                c.art
                  ? {
                      backgroundPosition:
                        (i % 5) * 24 + "% " + (i % 7) * 15 + "%",
                    }
                  : undefined
              }
            >
              {c.label && <b>{c.market.symbol.split("/")[0]}</b>}
              {active && (
                <span>
                  {prices[c.market.key]
                    ? usd(prices[c.market.key].price)
                    : c.market.symbol}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="bf-grid-side bf-side-left" aria-hidden="true">
        →<Cipher text="BRUTE" cycle={cycle} />
      </div>
      <div className="bf-grid-side bf-side-right" aria-hidden="true">
        <Cipher text={market.symbol.split("/")[0]} cycle={cycle} />←
      </div>
      <div className="bf-calculator">
        <h2>Size a position</h2>
        <div className="bf-field bf-from">
          <label htmlFor="bf-margin">Collateral</label>
          <div className="bf-field-row">
            <input
              type="number"
              id="bf-margin"
              aria-invalid={!valid}
              min=".01"
              max="10000000"
              step="any"
              inputMode="decimal"
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
            />
            <span className="bf-unit">BRUTE</span>
          </div>
          <small>Devnet margin</small>
        </div>
        <button
          className="bf-flip"
          aria-label={"Switch to " + (short ? "long" : "short")}
          onClick={() => {
            setShort((s) => !s);
            setCycle((n) => n + 1);
          }}
        >
          ⇅
        </button>
        <div className="bf-field bf-to">
          <label htmlFor="bf-market">{short ? "Short" : "Long"} exposure</label>
          <div className="bf-field-row">
            <strong>
              <Counter value={notional} format={integer} />
            </strong>
            <select
              aria-label="Position market"
              id="bf-market"
              value={marketKey}
              onChange={(e) => {
                const next = MARKETS.find((m) => m.key === e.target.value)!;
                setMarketKey(next.key);
                setLeverage((n) => Math.min(n, next.maxLeverage));
                setCycle((n) => n + 1);
              }}
            >
              {MARKETS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.symbol.split("/")[0]}
                </option>
              ))}
            </select>
          </div>
          <div className="bf-field-foot">
            <small>{valid ? "USD notional" : "Enter a positive margin"}</small>
            <label>
              Leverage{" "}
              <select
                aria-label="Example leverage"
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
              >
                {Array.from({ length: market.maxLeverage }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}×
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <Link className="bf-launch" href={marketPath(market)}>
          Open {market.symbol} terminal
        </Link>
      </div>
    </section>
  );
}
