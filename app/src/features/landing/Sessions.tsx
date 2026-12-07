import { Heading, Source } from "./ui";
import { sources } from "./content/market";
export function Sessions() {
  return (
    <section className="br-section br-split" id="market-hours">
      <div>
        <Heading label="Trading sessions">
          The markets keep different hours.
        </Heading>
        <p>
          Crypto trades through the weekend. Apple and Tesla have a 6½-hour
          regular Nasdaq session on a full trading day. Holidays and early
          closes shorten the week.
        </p>
        <p>
          Brute checks the actual Pyth update on-chain. A price older than 60
          seconds or outside the program’s confidence limit prevents execution.
        </p>
        <Source href={sources.hours}>Nasdaq trading calendar</Source>
      </div>
      <figure className="br-calendar">
        <figcaption className="br-label">Regular session coverage</figcaption>
        <strong>
          {((32.5 / 168) * 100).toFixed(1)}
          <small>%</small>
        </strong>
        <p>of a full week falls within regular Nasdaq hours.</p>
        <div
          className="br-week"
          role="img"
          aria-label="Crypto trades continuously, Nasdaq regular hours are 9:30 to 16:00 New York on weekdays"
        >
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => (
            <div key={d}>
              <span>{d}</span>
              <i />
              <b>{i < 5 && <em />}</b>
            </div>
          ))}
        </div>
        <div className="br-calendar-key">
          <span>
            <i /> Crypto · 168 h
          </span>
          <span>
            <i /> Nasdaq regular · 32.5 h
          </span>
        </div>
        <div className="br-caption">
          <span>Full trading week</span>
          <span>New York time</span>
        </div>
      </figure>
    </section>
  );
}
