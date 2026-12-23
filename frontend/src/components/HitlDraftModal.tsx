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
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hitl-modal-title"
    >
      <div className="animate-pop w-full max-w-lg rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              Human-in-the-Loop Approval Required
            </p>
            <h3 id="hitl-modal-title" className="mt-1 text-lg font-bold text-stone-900">
              Ticket Draft Preview
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            Close
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-stone-500">Service Type</p>
            <p className="font-semibold text-stone-900">{draft.service_type ?? "—"}</p>
            <p className="mt-2 text-stone-500">Request Description</p>
            <p className="text-stone-800">{draft.description ?? "—"}</p>
            <p className="mt-2 text-stone-500">Status</p>
            <span className="mt-0.5 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
              {draft.status}
            </span>
          </div>

          {draft.required_documents.length > 0 && (
            <div>
              <p className="font-semibold text-stone-800">Required Documents</p>
              <ul className="mt-1 list-disc pl-5 text-stone-600">
                {draft.required_documents.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </div>
          )}

          {draft.missing_fields.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
              Missing optional applicant fields: {draft.missing_fields.join(", ")}
            </div>
          )}

          <p className="text-[11px] text-stone-500">
            Citations attached: {citations.map((c) => c.ref_id).join(", ") || "None"}. Submitting
            saves this draft for authorized staff review and triggers the n8n Wait node. No official
            action executes automatically.
          </p>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-rose-800">
              {error}
            </div>
          )}

          {submittedId && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-900">
              Draft queued for staff review: <code className="font-mono font-bold">{submittedId}</code>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            Cancel
          </button>
          {!submittedId && (
            <button
              type="button"
              disabled={submitting}
              onClick={onSubmit}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {submitting ? "Sending..." : "Submit Draft for Staff Approval"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
