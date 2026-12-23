"use client";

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
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              Human-in-the-Loop Approval Required
            </p>
            <h3 id="hitl-modal-title" className="mt-1 text-lg font-bold text-white">
              Ticket Draft Preview
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
            <p className="text-slate-400">Service Type</p>
            <p className="font-semibold text-white">{draft.service_type ?? "—"}</p>
            <p className="mt-2 text-slate-400">Request Description</p>
            <p className="text-slate-200">{draft.description ?? "—"}</p>
            <p className="mt-2 text-slate-400">Status</p>
            <span className="inline-block rounded bg-amber-500/20 px-2 py-0.5 font-mono text-amber-300">
              {draft.status}
            </span>
          </div>

          {draft.required_documents.length > 0 && (
            <div>
              <p className="font-semibold text-slate-300">Required Documents</p>
              <ul className="mt-1 list-disc pl-5 text-slate-400">
                {draft.required_documents.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </div>
          )}

          {draft.missing_fields.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 text-amber-200">
              Missing optional applicant fields: {draft.missing_fields.join(", ")}
            </div>
          )}

          <p className="text-[11px] text-slate-400">
            Evidence citations attached: {citations.map((c) => c.ref_id).join(", ") || "None"}.
            Submitting saves this draft for authorized staff review and triggers the n8n
            approval Wait node. No official action is executed automatically.
          </p>

          {error && (
            <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-2 text-rose-200">
              {error}
            </div>
          )}

          {submittedId && (
            <div className="rounded border border-emerald-500/40 bg-emerald-950/30 p-2 text-emerald-200">
              Draft queued for staff review: <code className="font-mono">{submittedId}</code>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </button>
          {!submittedId && (
            <button
              type="button"
              disabled={submitting}
              onClick={onSubmit}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? "Sending..." : "Submit Draft for Staff Approval"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
