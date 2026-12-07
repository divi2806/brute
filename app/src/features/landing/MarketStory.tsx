import { useRef, useState } from "react";
import { useScroll, useMotionValueEvent, useReducedMotion } from "motion/react";
import { days, session, sources, pct, move, usd } from "./content/market";
import { Heading, Source } from "./ui";
const moments = [
  {
    title: "The opening print",
    field: "open",
    detail: "A long opened here takes the day’s move against this entry price.",
  },
  {
    title: "The session low",
    field: "low",
    detail: "This was the deepest drop from a daily open in the entire month.",
  },
  {
    title: "The closing print",
    field: "close",
    detail:
      "SOL recovered part of the decline. A trader who ran out of margin earlier could miss that recovery.",
  },
] as const;
export function MarketStory() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 55%", "end 65%"],
  });
  const reduced = useReducedMotion();
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (!reduced) setActive(Math.min(2, Math.max(0, Math.floor(v * 3))));
  });
  const focusDays =
    active === 0
      ? days
      : days.filter((day) => Math.abs(day.day - session.day) <= 3);
  const step = active === 0 ? 25 : 10;
  const floor =
    Math.floor(Math.min(...focusDays.map((d) => d.low)) / step) * step;
  const ceiling =
    Math.ceil(Math.max(...focusDays.map((d) => d.high)) / step) * step;
  const y = (v: number) => 200 - ((v - floor) / (ceiling - floor)) * 175;
  const x = (d: number) =>
    18 + ((d - focusDays[0].day) * 405) / (focusDays.length - 1);
  const selected = session[moments[active].field];
  return (
    <section className="br-section br-story" id="sol-study">
      <header className="br-intro">
        <Heading label="Market study · February 2025">
          The close hid the deepest part of the drop.
        </Heading>
        <p>
          On February 24, SOL fell {pct(move).slice(1)} from its opening price
          on Coinbase. Follow the daily candle to see what that meant for an
          open position.
        </p>
      </header>
      <div className="br-story-body" ref={ref}>
        <figure className="br-sticky">
          <figcaption className="br-strip">
            <span>SOL / USD</span>
            <span>{active === 0 ? "FEB 2025" : "21–27 FEB 2025"} · 1D</span>
          </figcaption>
          <div className="br-readout">
            <strong>{usd(selected)}</strong>
            <span>
              {moments[active].title}
              <br />
              24 Feb 2025
            </span>
          </div>
          <svg
            viewBox="0 0 500 226"
            role="img"
            aria-label={
              focusDays.length +
              " daily SOL candles with the February 24 " +
              moments[active].field +
              " highlighted at " +
              usd(selected)
            }
          >
            {[floor, (floor + ceiling) / 2, ceiling].map((v) => (
              <g key={v}>
                <line
                  x1="12"
                  x2="437"
                  y1={y(v)}
                  y2={y(v)}
                  className="br-gridline"
                />
                <text x="451" y={y(v) + 4}>
                  {v}
                </text>
              </g>
            ))}
            <rect
              x={x(session.day) - 7}
              y="12"
              width="14"
              height="190"
              fill="#252525"
            />
            {focusDays.map((d) => (
              <g key={d.day} stroke={d.day === session.day ? "#fff" : "#999"}>
                <line
                  x1={x(d.day)}
                  x2={x(d.day)}
                  y1={y(d.low)}
                  y2={y(d.high)}
                />
                <rect
                  x={x(d.day) - 3.2}
                  width="6.4"
                  y={Math.min(y(d.open), y(d.close))}
                  height={Math.max(1, Math.abs(y(d.open) - y(d.close)))}
                  fill={d.close < d.open ? "#888" : "#101010"}
                />
              </g>
            ))}
            <line
              x1={x(session.day)}
              x2="436"
              y1={y(selected)}
              y2={y(selected)}
              className="br-cursor"
            />
            <circle cx={x(session.day)} cy={y(selected)} r="3" fill="#fff" />
            {(active === 0
              ? [1, 7, 14, 21, 28]
              : [21, 22, 23, 24, 25, 26, 27]
            ).map((d) => (
              <text key={d} x={x(d) - 5} y="221">
                {String(d).padStart(2, "0")}
              </text>
            ))}
          </svg>
          <div className="br-caption">
            <Source href={sources.month}>Coinbase Exchange</Source>
            <span>Daily OHLC · UTC</span>
          </div>
        </figure>
        <div className="br-moments">
          {moments.map((m, i) => (
            <button
              key={m.field}
              aria-pressed={active === i}
              onClick={() => setActive(i)}
            >
              <span className="br-label">{m.title}</span>
              <strong>{usd(session[m.field])}</strong>
              <span>{m.detail}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
