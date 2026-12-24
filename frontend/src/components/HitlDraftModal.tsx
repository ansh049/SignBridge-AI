"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowRight, CheckCircle2, X } from "lucide-react";
import type { CitationRef, TicketDraftResult } from "@/lib/types";

interface HitlDraftModalProps {
  open: boolean;
  draft: TicketDraftResult;
  citations: CitationRef[];
  submitting: boolean;
  submittedId: string | null;
  error: string | null;
  onClose: () => void;
  onSubmit: () => void;
}

export function HitlDraftModal({
  open,
  draft,
  citations,
  submitting,
  submittedId,
  error,
  onClose,
  onSubmit,
}: HitlDraftModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-pop w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              Human approval required
            </p>
            <h3
              id="hitl-modal-title"
              className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white"
            >
              Review request draft
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm">
          <dl className="grid gap-3">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Service</dt>
              <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {draft.service_type ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Request summary</dt>
              <dd className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-200">
                {draft.description ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Current status</dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                {draft.status.replace("_", " ")}
              </dd>
            </div>
          </dl>

          {draft.required_documents.length > 0 && (
            <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Required documents
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
                {draft.required_documents.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </div>
          )}

          {draft.missing_fields.length > 0 && (
            <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              Staff may confirm optional details: {draft.missing_fields.join(", ")}.
            </p>
          )}

          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Citations attached: {citations.map((c) => c.ref_id).join(", ") || "None"}. No official
            action happens until authorized staff approve this request.
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {submittedId && (
            <div className="animate-pop space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Draft queued for staff review
              </p>
              <p>
                Reference ID: <code className="font-mono font-bold">{submittedId}</code>
              </p>
              <Link
                href="/staff-approvals"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950 dark:text-emerald-300"
              >
                Open Staff Approvals
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {submittedId ? "Done" : "Cancel"}
          </button>
          {!submittedId && (
            <button
              type="button"
              disabled={submitting}
              onClick={onSubmit}
              className="inline-flex h-10 items-center rounded-lg bg-amber-600 px-5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              {submitting ? "Submitting…" : "Send for Staff Approval"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
