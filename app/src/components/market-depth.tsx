"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, ListFilter } from "lucide-react";
import { SkeletonRows } from "./skeleton";
import { PriceTick } from "./price-tick";
import { referenceInfo, referenceSymbol } from "@/lib/reference-market";
import type { MarketConfig } from "@/lib/feeds";

type Level = { px: string; sz: string };
type Book = { coin: string; time: number; levels: [Level[], Level[]] };
type Print = {
  coin: string;
  tid: number;
  time: number;
  px: string;
  sz: string;
  side: "A" | "B";
};
type Channel = "l2Book" | "trades";

export function useReferenceFeed(coin: string) {
  const [initialSnapshot, setInitialSnapshot] = useState(true);
  const [book, setBook] = useState<Book | null>(null);
  const [prints, setPrints] = useState<Print[]>([]);
  const [status, setStatus] = useState<
    "Connecting" | "Streaming" | "Snapshot" | "Offline"
  >("Connecting");
  useEffect(() => {
    const controller = new AbortController();
    let socket: WebSocket | undefined;
    let lastMessage = 0;
    let nextConnect = 0;
    let pending = false;
    function applyBook(next: Book) {
      if (
        next?.coin !== coin ||
        !Array.isArray(next.levels?.[0]) ||
        !Array.isArray(next.levels?.[1]) ||
        !Number.isFinite(next.time) ||
        Math.abs(Date.now() - next.time) > 30000 ||
        !next.levels.every((side) =>
          side.every(
            (level) =>
              Number.isFinite(Number(level.px)) &&
              Number(level.px) > 0 &&
              Number.isFinite(Number(level.sz)) &&
              Number(level.sz) > 0,
          ),
        )
      )
        return false;
      setBook((current) =>
        !current || next.time >= current.time ? next : current,
      );
      return true;
    }
    function applyTrades(next: Print[]) {
      if (!Array.isArray(next)) return;
      setPrints((current) => {
        const unique = new Map(
          current.map((print) => [print.time + ":" + print.tid, print]),
        );
        for (const print of next) {
          if (
            print.coin === coin &&
            Number.isFinite(print.tid) &&
            Number.isFinite(print.time) &&
            (print.side === "A" || print.side === "B") &&
            Number.isFinite(Number(print.px)) &&
            Number.isFinite(Number(print.sz)) &&
            Number(print.px) > 0 &&
            Number(print.sz) > 0
          )
            unique.set(print.time + ":" + print.tid, print);
        }
        return Array.from(unique.values())
          .sort((a, b) => b.time - a.time || b.tid - a.tid)
          .slice(0, 22);
      });
    }
    async function snapshot() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(7000),
      ]);
      const [depth, trades] = await Promise.allSettled([
        referenceInfo<Book>({ type: "l2Book", coin }, signal),
        referenceInfo<Print[]>({ type: "recentTrades", coin }, signal),
      ]);
      pending = false;
      if (controller.signal.aborted) return;
      setInitialSnapshot(false);
      const hasDepth = depth.status === "fulfilled" && applyBook(depth.value);
      if (trades.status === "fulfilled") applyTrades(trades.value);
      if (Date.now() - lastMessage > 9000)
        setStatus(hasDepth ? "Snapshot" : "Offline");
    }
    function connect() {
      if (controller.signal.aborted) return;
      nextConnect = Date.now() + 12000;
      socket = new WebSocket("wss://api.hyperliquid.xyz/ws");
      const stream = socket;
      stream.onopen = () => {
        for (const type of ["l2Book", "trades"] as Channel[])
          stream.send(
            JSON.stringify({
              method: "subscribe",
              subscription: { type, coin },
            }),
          );
      };
      stream.onmessage = (event) => {
        if (controller.signal.aborted || stream !== socket) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.channel === "l2Book" && msg.data?.coin === coin) {
            if (!applyBook(msg.data)) return;
            lastMessage = Date.now();
            setStatus("Streaming");
          } else if (msg.channel === "trades") applyTrades(msg.data);
        } catch {}
      };
      stream.onclose = () => {
        if (stream !== socket || controller.signal.aborted) return;
        lastMessage = 0;
        setStatus("Connecting");
        snapshot();
      };
      stream.onerror = () => stream.close();
    }
    function maintain() {
      if (document.hidden) return;
      if (Date.now() - lastMessage > 9000) {
        setBook((current) =>
          current && Date.now() - current.time <= 30000 ? current : null,
        );
        snapshot();
      }
      if (
        (!socket || socket.readyState === WebSocket.CLOSED) &&
        Date.now() >= nextConnect
      )
        connect();
    }
    maintain();
    const timer = window.setInterval(maintain, 5000);
    document.addEventListener("visibilitychange", maintain);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", maintain);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [coin]);
  return { book, prints, status, initialSnapshot };
}

const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 5 });
const dollars = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const price = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 5,
});
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function levels(
  rows: Level[],
  quoteUnits: boolean,
  tick: number,
  ask: boolean,
) {
  const grouped = new Map<number, number>();
  for (const row of rows) {
    const price = Number(row.px);
    const key = tick
      ? Number(
          (
            (ask
              ? Math.ceil(price / tick - 1e-9)
              : Math.floor(price / tick + 1e-9)) * tick
          ).toPrecision(12),
        )
      : price;
    grouped.set(
      key,
      (grouped.get(key) ?? 0) + Number(row.sz) * (quoteUnits ? price : 1),
    );
  }
  let total = 0;
  return Array.from(grouped)
    .slice(0, 8)
    .map(([px, size]) => {
      total += size;
      return { px, size, total };
    });
}

export function MarketDepth({ market }: { market: MarketConfig }) {
  const coin = referenceSymbol(market);
  const [view, setView] = useState<"book" | "trades">("book");
  const { book, prints, status, initialSnapshot } = useReferenceFeed(coin);
  const [quoteUnits, setQuoteUnits] = useState(true);
  const [grouping, setGrouping] = useState(0);
  const [visible, setVisible] = useState("Both");
  const bestBid = Number(book?.levels[0][0]?.px);
  const bestAsk = Number(book?.levels[1][0]?.px);
  const unit =
    Number.isFinite(bestBid) && bestBid > 0
      ? 10 ** (Math.floor(Math.log10(bestBid)) - 3)
      : 0;
  const tick = unit * grouping;
  const bids = levels(book?.levels[0] ?? [], quoteUnits, tick, false);
  const asks = levels(book?.levels[1] ?? [], quoteUnits, tick, true);
  const max = Math.max(bids.at(-1)?.total ?? 0, asks.at(-1)?.total ?? 0);
  const spread = bids.length && asks.length ? bestAsk - bestBid : null;
  const symbol = market.symbol.split("/")[0];
  function rows(side: "ask" | "bid", items: ReturnType<typeof levels>) {
    return items.map((level) => (
      <div className={"depth-row " + side} key={level.px}>
        <i style={{ width: (max ? (level.total / max) * 100 : 0) + "%" }} />
        <span>
          <small className="depth-direction">
            {side === "ask" ? "Ask" : "Bid"}
          </small>
          {price.format(level.px)}
        </span>
        <span>{(quoteUnits ? dollars : amount).format(level.size)}</span>
        <span>{(quoteUnits ? dollars : amount).format(level.total)}</span>
      </div>
    ));
  }
  return (
    <section className="depth-panel" aria-label="Reference market data">
      <nav className="desk-tabs" aria-label="Market data panels">
        <button aria-pressed={view === "book"} onClick={() => setView("book")}>
          Order book
        </button>
        <button
          aria-pressed={view === "trades"}
          onClick={() => setView("trades")}
        >
          Trades
        </button>
      </nav>
      <div className="depth-source">
        {view === "book" ? (
          <>
            <button
              className="book-units"
              title="Change size and total units"
              onClick={() => setQuoteUnits((value) => !value)}
            >
              <ArrowLeftRight size={14} />
              {quoteUnits ? "USD" : symbol}
            </button>
            <div className="book-controls">
              <select
                aria-label="Group price levels"
                value={grouping}
                onChange={(e) => setGrouping(Number(e.target.value))}
              >
                <option value={0}>Tick</option>
                {[1, 10, 100].map((value) => (
                  <option key={value} value={value}>
                    {unit ? price.format(unit * value) : "×" + value}
                  </option>
                ))}
              </select>
              <label title="Visible sides">
                <ListFilter size={16} />
                <select
                  aria-label="Visible order book sides"
                  value={visible}
                  onChange={(e) => setVisible(e.target.value)}
                >
                  {["Both", "Asks", "Bids"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
          </>
        ) : (
          <strong>Hyperliquid trades · {symbol}</strong>
        )}
      </div>
      {view === "book" ? (
        <>
          <div className="depth-head">
            <span>Price ($)</span>
            <span>Size ({quoteUnits ? "USD" : symbol})</span>
            <span>Total ({quoteUnits ? "USD" : symbol})</span>
          </div>
          {book && (asks.length > 0 || bids.length > 0) ? (
            <>
              <div
                className="depth-levels"
                role="group"
                aria-label="Asks"
                hidden={visible === "Bids"}
              >
                {rows("ask", [...asks].reverse())}
              </div>
              {prints[0] && (
                <div className="depth-last">
                  <strong><PriceTick value={Number(prints[0].px)} label={price.format(Number(prints[0].px))} /></strong>
                  <span>Last trade</span>
                  <time dateTime={new Date(prints[0].time).toISOString()}>{clock.format(prints[0].time)} UTC</time>
                </div>
              )}
              <div className="depth-spread">
                <span>Spread</span>
                <strong>{spread === null ? "—" : price.format(spread)}</strong>
                <small>
                  {spread === null
                    ? ""
                    : ((100 * spread) / ((bestAsk + bestBid) / 2)).toFixed(3) +
                      "%"}
                </small>
              </div>
              <div
                className="depth-levels"
                role="group"
                aria-label="Bids"
                hidden={visible === "Asks"}
              >
                {rows("bid", bids)}
              </div>
            </>
          ) : initialSnapshot && !book ? (
            <SkeletonRows label="Loading order book" rows={16} />
          ) : (
            <p className="tape-empty">No quoted depth available.</p>
          )}
        </>
      ) : (
        <>
          <div className="depth-head">
            <span>Price ($)</span>
            <span>Size ({symbol})</span>
            <span>Time (UTC)</span>
          </div>
          <div className="depth-tape">
            {prints.map((print) => (
              <div
                className={"depth-row " + (print.side === "B" ? "bid" : "ask")}
                key={print.time + ":" + print.tid}
                title={
                  print.side === "B" ? "Buyer initiated" : "Seller initiated"
                }
              >
                <span>
                  <small className="depth-direction">
                    {print.side === "B" ? "Buy" : "Sell"}
                  </small>
                  {price.format(Number(print.px))}
                </span>
                <span>{amount.format(Number(print.sz))}</span>
                <time>{clock.format(print.time)}</time>
              </div>
            ))}
            {!prints.length && (initialSnapshot
              ? <SkeletonRows label="Loading recent trades" rows={14} />
              : <p className="tape-empty">No recent prints available.</p>)}
          </div>
        </>
      )}
      <footer>
        <span className={"depth-status " + status.toLowerCase()}>
          <i />
          {status}
        </span>
        <span title="External market data. Brute settles against Pyth.">
          Hyperliquid reference
          {view === "book" && book?.time ? " · " + clock.format(book.time) + " UTC" : ""}
        </span>
      </footer>
    </section>
  );
}
