import {
  ArrowDownLeft,
  ArrowUpRight,
  Layers,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { PriceTick } from "./price-tick";
import { type MarketConfig } from "@/lib/feeds";
import { formatPnl, formatUsd, MICRO } from "@/lib/utils";

type Position = {
  side: number;
  sizeUsd: { toString(): string };
  collateralUsd: { toString(): string };
  entryPriceMicroUsd: { toString(): string };
};

export function TerminalPosition({
  market,
  position,
  mark,
  loading,
  busy,
  onClose,
  onTriggers,
}: {
  market: MarketConfig;
  position: Position | null;
  mark: number | null;
  loading: boolean;
  busy: boolean;
  onClose: () => void;
  onTriggers: () => void;
}) {
  if (!position)
    return (
      <p className="activity-empty" role="status">
        {loading ? (
          <Loader2 size={18} className="animate-spin" />
        ) : (
          <Layers size={18} />
        )}
        {loading
          ? "Loading position…"
          : "No open position in " + market.symbol + "."}
      </p>
    );

  const long = Number(position.side) === 0;
  const entry = Number(position.entryPriceMicroUsd) / MICRO;
  const size = Number(position.sizeUsd) / MICRO;
  const margin = Number(position.collateralUsd) / MICRO;
  const pnl =
    mark !== null && entry > 0
      ? Math.trunc(((long ? 1 : -1) * size * (mark - entry) * MICRO) / entry) / MICRO || 0
      : null;
  const roi = pnl !== null && margin > 0 ? (pnl / margin) * 100 : null;
  const direction = long ? "long" : "short";
  const tone =
    pnl === null || pnl === 0 ? undefined : pnl > 0 ? "positive" : "negative";

  return (
    <section
      className="position-summary"
      aria-label={market.symbol + " open position"}
    >
      <header className="activity-heading">
        <div className="position-market">
          <img src={market.icon} alt="" width={34} height={34} />
          <h3>{market.symbol}</h3>
          <span className="direction-tag" data-tone={direction}>
            {long ? <ArrowUpRight size={14} /> : <ArrowDownLeft size={14} />}
            {long ? "Long" : "Short"}
          </span>
        </div>
        <button
          className="activity-action close-position"
          onClick={onClose}
          disabled={busy || mark === null}
        >
          {mark === null ? "Awaiting settlement oracle" : "Close position"}
        </button>
      </header>
      <div className="position-performance">
        <span className="activity-label">Unrealized P&amp;L</span>
        <div data-tone={tone}>
          <strong>
            <PriceTick
              value={pnl}
              label={pnl === null ? "—" : formatPnl(pnl)}
            />
          </strong>
          {roi !== null && (
            <span>
              {roi > 0 ? "+" : ""}
              {Math.abs(roi) > 0 && Math.abs(roi) < 0.01 ? roi.toPrecision(1) : roi.toFixed(2)}%
            </span>
          )}
        </div>
      </div>
      <dl className="position-facts">
        <div>
          <dt>Position size</dt>
          <dd>{formatUsd(size)}</dd>
        </div>
        <div>
          <dt>Margin</dt>
          <dd>{formatUsd(margin)}</dd>
        </div>
        <div>
          <dt>Entry price</dt>
          <dd>{formatUsd(entry)}</dd>
        </div>
        <div>
          <dt>Settlement mark</dt>
          <dd>{mark === null ? "—" : formatUsd(mark)}</dd>
        </div>
      </dl>
      <button className="activity-link" onClick={onTriggers}>
        <SlidersHorizontal size={14} /> Manage take profit / stop loss
      </button>
    </section>
  );
}
