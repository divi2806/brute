"use client";

import { useEffect, useRef } from "react";

export function PriceTick({
  value,
  label,
}: {
  value: number | null;
  label: string;
}) {
  const element = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (
      before === null ||
      value === null ||
      before === value ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animation = element.current?.animate(
      [
        { color: value > before ? "#70d7aa" : "#ff958e", offset: 0 },
        { color: value > before ? "#70d7aa" : "#ff958e", offset: 0.45 },
        { color: "inherit" },
      ],
      { duration: 620, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [value]);
  return (
    <span className="price-tick" ref={element}>
      {label}
    </span>
  );
}
