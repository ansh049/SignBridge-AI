"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, Search } from "lucide-react";

interface SignEntry {
  source: string;
  video_url: string | null;
  category: string;
}

interface ManifestPayload {
  signs: Record<string, SignEntry>;
}

interface IslDictionaryDrawerProps {
  onSelectGloss: (gloss: string) => void;
}

export function IslDictionaryDrawer({ onSelectGloss }: IslDictionaryDrawerProps) {
  const [open, setOpen] = useState(false);
  const [signs, setSigns] = useState<Array<{ gloss: string } & SignEntry>>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || signs.length > 0) return;
    let active = true;
    fetch("/signs/manifest.json")
      .then((res) => {
        if (!res.ok) throw new Error("Could not load sign dictionary.");
        return res.json() as Promise<ManifestPayload>;
      })
      .then((data) => {
        if (!active) return;
        const rows = Object.entries(data.signs ?? {}).map(([gloss, meta]) => ({
          gloss,
          ...meta,
        }));
        rows.sort((a, b) => a.gloss.localeCompare(b.gloss));
        setSigns(rows);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Dictionary unavailable.");
      });
    return () => {
      active = false;
    };
  }, [open, signs.length]);

  const categories = useMemo(() => {
    const unique = new Set(signs.map((s) => s.category));
    return ["all", ...Array.from(unique).sort()];
  }, [signs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return signs.filter((s) => {
      if (category !== "all" && s.category !== category) return false;
      if (!q) return true;
      return (
        s.gloss.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.source.toLowerCase().includes(q)
      );
    });
  }, [signs, search, category]);

  return (
    <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60"
      >
        <span className="inline-flex items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
          Browse starter ISL dictionary (38 signs)
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="animate-pop mt-3 space-y-3 rounded-xl bg-slate-50/80 p-3.5 dark:bg-slate-800/40">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <span className="sr-only">Search signs</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sign, category, or source…"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium capitalize text-slate-700 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat} className="capitalize">
                  {cat === "all" ? "All categories" : cat}
                </option>
              ))}
            </select>
          </div>

          {loadError && (
            <p className="text-xs text-rose-700 dark:text-rose-300">{loadError}</p>
          )}

          {!loadError && filtered.length === 0 && (
            <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
              No signs match &ldquo;{search}&rdquo;.
            </p>
          )}

          <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {filtered.map((item) => (
              <button
                key={item.gloss}
                type="button"
                onClick={() => onSelectGloss(item.gloss.replaceAll("_", " ").toLowerCase())}
                title={`${item.category} · ${item.source} — click to add`}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-left transition hover:border-teal-600 hover:bg-teal-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-teal-500 dark:hover:bg-teal-950/50"
              >
                <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                  {item.gloss}
                </span>
                <span className="ml-1.5 text-[10px] capitalize text-slate-400">
                  {item.category}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
