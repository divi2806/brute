"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Search, Settings2, X } from "lucide-react";
import { MARKETS } from "@/lib/feeds";
import { marketPath } from "@/lib/market-path";
import { CustomWalletConnect } from "./custom-wallet";

const destinations = [
  { href: "/markets", label: "Markets" },
  { href: "/trade", label: "Terminal" },
  { href: "/portfolio", label: "Portfolio" },
];

export function ExchangeHeader() {
  const pathname = usePathname();
  const editorial = ["/", "/guide", "/architecture"].includes(pathname);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const matches = MARKETS.filter((m) =>
    (m.name + " " + m.symbol + " " + m.category)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function openSearch() {
    setQuery("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (editorial) return;
    function shortcut(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) openSearch();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [editorial]);
  useEffect(() => {
    dialog.current?.close();
  }, [pathname]);
  if (editorial) return null;
  return (
    <header className="exchange-header" data-trading={pathname.startsWith("/trade") || undefined}>
      <div className="masthead">
        <Link href="/" aria-label="Brute home" className="wordmark">
          <img src="/icons/brute.svg" alt="" />
          Brute
        </Link>
        <nav className="exchange-nav" aria-label="Main navigation">
          {destinations.filter(item => !pathname.startsWith("/trade") || item.href !== "/markets").map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname.startsWith(item.href) ? "page" : undefined}
            >
              {pathname.startsWith("/trade") && item.href === "/trade" ? "Trade" : item.label}
            </Link>
          ))}
        </nav>
        <button
          className="command-search"
          onClick={openSearch}
          aria-label="Search all markets"
        >
          <Search size={16} />
          <span>Search markets</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="masthead-actions">
          <Link
            className="head-icon"
            href="/architecture"
            aria-label="Protocol architecture"
            title="Protocol architecture"
            aria-current={pathname === "/architecture" ? "page" : undefined}
          >
            <BookOpen size={17} />
          </Link>
          <Link
            className="head-icon"
            href="/settings"
            aria-label="Settings"
            title="Settings"
            aria-current={pathname === "/settings" ? "page" : undefined}
          >
            <Settings2 size={17} />
          </Link>
          <CustomWalletConnect />
        </div>
        <dialog
          className="search-dialog"
          ref={dialog}
          aria-label="Search all markets"
          onClick={(e) => {
            if (e.target === dialog.current) dialog.current.close();
          }}
        >
          <div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (matches[0]) {
                  dialog.current?.close();
                  router.push(marketPath(matches[0]));
                }
              }}
            >
              <Search size={18} />
              <input
                autoFocus
                aria-label="Search instruments"
                placeholder="Search by name, symbol or asset class"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => dialog.current?.close()}
              >
                <X size={17} />
              </button>
            </form>
            <div className="search-results">
              {matches.map((m) => (
                <Link
                  href={marketPath(m)}
                  key={m.key}
                  onClick={() => dialog.current?.close()}
                >
                  <img src={m.icon} alt="" />
                  <strong>{m.name}</strong>
                  <small>{m.symbol}</small>
                  <ArrowUpRight size={15} />
                </Link>
              ))}
              {!matches.length && <p>No matching markets.</p>}
            </div>
          </div>
        </dialog>
      </div>
    </header>
  );
}
