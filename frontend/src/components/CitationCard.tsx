"use client";

import type { CitationRef } from "@/lib/types";

interface CitationCardProps {
  citation: CitationRef;
}

export function CitationCard({ citation }: CitationCardProps) {
  const isGraph = citation.source_type === "graph";
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3.5 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-stone-900">
          [{citation.ref_id}] {citation.title}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
            isGraph ? "bg-indigo-100 text-indigo-800" : "bg-blue-100 text-blue-800"
          }`}
        >
          {citation.source_type}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-stone-500">
        Source: <code className="text-stone-700">{citation.source}</code>
        {citation.section ? ` · ${citation.section}` : ""}
      </p>
      <p className="mt-1.5 leading-relaxed text-stone-700">{citation.excerpt}</p>
    </div>
  );
}
