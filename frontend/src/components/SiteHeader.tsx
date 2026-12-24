"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Studio" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/staff-approvals", label: "Approvals" },
  { href: "/analytics", label: "Analytics" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[#f4f5f2]/92 backdrop-blur-md transition-colors dark:bg-[#0b0f0d]/92">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-5 sm:px-8">
        {/* Zone 1: Single text wordmark */}
        <Link
          href="/"
          className="font-display text-xl font-semibold tracking-tight text-[#131a17] transition-colors hover:text-[#0b6b53] whitespace-nowrap shrink-0 dark:text-white dark:hover:text-emerald-400"
        >
          SignBridge AI
        </Link>

        {/* Zone 2: Clean single-line links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-8 text-sm font-medium md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : !item.href.includes("#") && pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? "text-[#0b6b53] dark:text-emerald-400"
                    : "text-[#4b5952] hover:text-[#131a17] dark:text-[#98a8a0] dark:hover:text-white"
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-[21px] h-[2px] origin-left bg-[#0b6b53] transition-transform duration-200 dark:bg-emerald-400 ${
                    isActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                  }`}
                />
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/#workspace"
            className="hidden rounded-lg bg-[#0b6b53] px-4 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#08523f] active:scale-[0.98] whitespace-nowrap shrink-0 sm:inline-flex dark:bg-emerald-500 dark:text-[#06241b] dark:hover:bg-emerald-400"
          >
            Start Studio
          </Link>
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] text-[#131a17] transition hover:bg-[var(--surface-subtle)] md:hidden dark:text-white"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="animate-pop border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-[#e4f1ec] text-[#0b6b53] dark:bg-[#102a21] dark:text-emerald-400"
                      : "text-[#4b5952] hover:bg-[var(--surface-subtle)] hover:text-[#131a17] dark:text-[#98a8a0] dark:hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/#workspace"
              onClick={() => setMenuOpen(false)}
              className="mt-2 rounded-lg bg-[#0b6b53] px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-[#08523f] dark:bg-emerald-500 dark:text-[#06241b]"
            >
              Start Studio
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
