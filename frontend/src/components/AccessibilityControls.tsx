"use client";

import { useEffect, useState } from "react";
import { Contrast, Moon, Sun, Type } from "lucide-react";
import { PWAInstallButton } from "@/components/PWAInstallButton";

export function AccessibilityControls() {
  const [dark, setDark] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    const savedDark = window.localStorage.getItem("sb-theme") === "dark";
    const savedLarge = window.localStorage.getItem("sb-large-text") === "1";
    const savedContrast = window.localStorage.getItem("sb-high-contrast") === "1";
    setDark(savedDark);
    setLargeText(savedLarge);
    setHighContrast(savedContrast);
    document.documentElement.classList.toggle("dark", savedDark);
    document.body.classList.toggle("large-text", savedLarge);
    document.body.classList.toggle("high-contrast", savedContrast);
  }, []);

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("sb-theme", next ? "dark" : "light");
  };

  const toggleLarge = () => {
    const next = !largeText;
    setLargeText(next);
    document.body.classList.toggle("large-text", next);
    window.localStorage.setItem("sb-large-text", next ? "1" : "0");
  };

  const toggleContrast = () => {
    const next = !highContrast;
    setHighContrast(next);
    document.body.classList.toggle("high-contrast", next);
    window.localStorage.setItem("sb-high-contrast", next ? "1" : "0");
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <PWAInstallButton />
      <button
        type="button"
        onClick={toggleLarge}
        aria-pressed={largeText}
        title="Toggle larger text size"
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition whitespace-nowrap shrink-0 ${
          largeText
            ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Type className="h-3.5 w-3.5" />
        Larger text
      </button>
      <button
        type="button"
        onClick={toggleContrast}
        aria-pressed={highContrast}
        title="Toggle high contrast mode"
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition whitespace-nowrap shrink-0 ${
          highContrast
            ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Contrast className="h-3.5 w-3.5" />
        Contrast
      </button>
      <button
        type="button"
        onClick={toggleDark}
        aria-pressed={dark}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-slate-800"
      >
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
    </div>
  );
}
