"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig } from "motion/react";
import { LandingQuotes, useSolHistory } from "@/features/landing/hooks";
import { Opening } from "@/features/landing/film/Opening";
import { Workflow } from "@/features/landing/film/Workflow";
import { Comparison, Mechanics } from "@/features/landing/film/Comparison";
import { Ending } from "@/features/landing/film/Ending";
import "@/features/landing/film/film.css";

const oldRoutes: Record<string, string> = {
  home: "/",
  markets: "/markets",
  trade: "/trade",
  portfolio: "/portfolio",
  settings: "/settings",
  architecture: "/architecture",
};
const guideSections = new Set([
  "primer",
  "sol-study",
  "position-sizing",
  "oracle-pricing",
  "how-it-works",
  "listed-title",
  "market-hours",
  "questions",
  "open-terminal",
]);
export function HomePage() {
  const ref = useRef<HTMLElement>(null);
  const router = useRouter();
  const history = useSolHistory();
  useEffect(() => {
    function restoreBookmark() {
      const hash = window.location.hash.slice(1);
      if (Object.hasOwn(oldRoutes, hash)) router.replace(oldRoutes[hash]);
      else if (guideSections.has(hash)) router.replace("/guide#" + hash);
    }
    restoreBookmark();
    window.addEventListener("hashchange", restoreBookmark);
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          entry.target.toggleAttribute("data-seen", entry.isIntersecting);
        });
      },
      { threshold: 0.08 },
    );
    ref.current
      ?.querySelectorAll(
        ".bf-plan,.bf-matrix,.bf-calculator,.bf-end-window,.bf-ending-text",
      )
      .forEach((el) => observer.observe(el));
    ref.current?.setAttribute("data-ready", "");
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", restoreBookmark);
    };
  }, [router]);
  return (
    <MotionConfig reducedMotion="user">
      <LandingQuotes>
        <main ref={ref} className="bf-film">
          <Opening history={history} />
          <Workflow />
          <Comparison />
          <Mechanics />
          <Ending history={history} />
        </main>
      </LandingQuotes>
    </MotionConfig>
  );
}
