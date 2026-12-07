import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { useRef, type ReactNode } from "react";

const button = cva("br-button", {
  variants: { kind: { primary: "br-primary", outline: "br-outline" } },
});
export function Actions({
  secondary = "How it works",
  href = "#how-it-works",
}: {
  secondary?: string;
  href?: string;
}) {
  return (
    <div className="br-actions">
      <Link className={cn(button({ kind: "primary" }))} href="/trade/sol-usd">
        Open terminal <ArrowUpRight size={16} />
      </Link>
      <Link className={cn(button({ kind: "outline" }))} href={href}>
        {secondary}
      </Link>
    </div>
  );
}
function Word({
  word,
  index,
  count,
  progress,
}: {
  word: string;
  index: number;
  count: number;
  progress: MotionValue<number>;
}) {
  const color = useTransform(
    progress,
    [index / count, (index + 1) / count],
    ["#ababab", "#f3f3f3"],
  );
  return <motion.span style={{ color }}>{word} </motion.span>;
}
export function Heading({
  label,
  children,
}: {
  label: string;
  children: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 95%", "end 66%"],
  });
  const progress = useSpring(scrollYProgress, { stiffness: 95, damping: 24 });
  const words = children.split(" ");
  return (
    <>
      <div className="br-label">{label}</div>
      <h2 ref={ref} aria-label={children}>
        <span aria-hidden="true">
          {words.map((word, index) => (
            <Word
              key={index}
              {...{ word, index, progress, count: words.length }}
            />
          ))}
        </span>
      </h2>
    </>
  );
}
export function Ledger({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="br-ledger">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Source({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a className="br-source" href={href}>
      {children}
      <ArrowUpRight size={12} />
    </a>
  );
}
