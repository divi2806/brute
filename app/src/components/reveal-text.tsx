import { Fragment, type CSSProperties } from "react";

export function RevealText({
  text,
  delay = 0,
  step = 55,
}: {
  text: string;
  delay?: number;
  step?: number;
}) {
  return text.split(" ").map((word, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span
        className="reveal-word"
        style={
          { "--reveal-delay": `${delay + index * step}ms` } as CSSProperties
        }
      >
        {word}
      </span>
    </Fragment>
  ));
}
