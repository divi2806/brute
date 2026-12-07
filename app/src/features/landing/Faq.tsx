import { useState } from "react";
import { questions } from "./content/faq";
import { Heading } from "./ui";
export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="questions" className="br-section br-split br-faq">
      <div>
        <Heading label="Trader questions">Before you open a position.</Heading>
      </div>
      <div>
        {questions.map(([q, a], i) => (
          <article key={q} data-open={open === i}>
            <h3>
              <button
                aria-expanded={open === i}
                aria-controls={"br-answer-" + i}
                onClick={() => setOpen(open === i ? null : i)}
              >
                {q}
                <span aria-hidden="true" />
              </button>
            </h3>
            <div
              className="br-answer"
              aria-hidden={open !== i}
              id={"br-answer-" + i}
            >
              <div>
                <p>{a}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
