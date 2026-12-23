"use client";

import type { CitationRef } from "@/lib/types";

interface CitationCardProps {
  citation: CitationRef;
}

export function CitationCard({ citation }: CitationCardProps) {
  const isGraph = citation.source_type === "graph";
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-100">
          [{citation.ref_id}] {citation.title}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
            isGraph
              ? "bg-violet-500/20 text-violet-300"
              : "bg-sky-500/20 text-sky-300"
          }`}
        >
          {citation.source_type}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        Source: <code className="text-slate-300">{citation.source}</code>
        {citation.section ? ` · Section: ${citation.section}` : ""}
      </p>
      <p className="mt-1.5 leading-relaxed text-slate-300">{citation.excerpt}</p>
    </div>
  );
}
