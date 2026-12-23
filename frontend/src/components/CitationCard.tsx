"use client";

import type { CitationRef } from "@/lib/types";

interface CitationCardProps {
  citation: CitationRef;
}

export function CitationCard({ citation }: CitationCardProps) {
  const isGraph = citation.source_type === "graph";
  return (
    <article className="py-3.5 text-sm first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h5 className="font-semibold text-slate-900 dark:text-white">
          <span className="mr-1.5 font-mono text-xs text-blue-700 dark:text-blue-400">
            [{citation.ref_id}]
          </span>
          {citation.title}
        </h5>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isGraph ? "Ontology rule" : "Policy document"}
          {citation.section ? ` · ${citation.section}` : ""}
        </span>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        {citation.excerpt}
      </p>
      <p className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">
        {citation.source}
      </p>
    </article>
  );
}
