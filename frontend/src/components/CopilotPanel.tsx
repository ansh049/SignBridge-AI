"use client";

import { useState } from "react";
import { CitationCard } from "@/components/CitationCard";
import { HitlDraftModal } from "@/components/HitlDraftModal";
import { askCopilot, createHitlDraft } from "@/lib/api";
import type { AgentWorkflowResult } from "@/lib/types";

const PRESETS = [
  { label: "Bonafide Certificate", glosses: ["BONAFIDE", "CERTIFICATE", "REQUEST"] },
  { label: "College ID Card", glosses: ["ID_CARD", "REQUEST"] },
  { label: "Accessibility Office", glosses: ["WHERE", "ACCESSIBILITY", "OFFICE"] },
  { label: "Unsupported (Refusal Test)", glosses: ["MARS", "PARKING", "PASS"] },
];

export function CopilotPanel() {
  const [glossInput, setGlossInput] = useState("BONAFIDE CERTIFICATE REQUEST");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AgentWorkflowResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const [submittedDraftId, setSubmittedDraftId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const runQuery = async (overrideGlosses?: string[]) => {
    setError(null);
    setSubmittedDraftId(null);
    setDraftError(null);
    const tokens =
      overrideGlosses ??
      glossInput
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);

    setLoading(true);
    try {
      const data = await askCopilot(tokens, lang);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Copilot request failed.");
    } finally {
      setLoading(false);
    }
  };

  const submitDraft = async () => {
    if (!result?.ticket_draft || !result.ticket_draft.draft_created) return;
    setSubmittingDraft(true);
    setDraftError(null);
    try {
      const saved = await createHitlDraft({
        session_id: result.session_id,
        service_type: result.ticket_draft.service_type ?? "Campus Service",
        description: result.ticket_draft.description ?? result.normalization.normalized_sentence,
        required_documents: result.ticket_draft.required_documents,
        policy_evidence: result.citations as unknown as Record<string, unknown>[],
      });
      setSubmittedDraftId(saved.id);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSubmittingDraft(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setGlossInput(p.glosses.join(" "));
              void runQuery(p.glosses);
            }}
            className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300 hover:border-sky-400 hover:text-white"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={glossInput}
          onChange={(e) => setGlossInput(e.target.value)}
          placeholder="Enter gloss sequence (e.g. BONAFIDE CERTIFICATE REQUEST)"
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
        />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as "en" | "hi")}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
        >
          <option value="en">EN</option>
          <option value="hi">HI</option>
        </select>
        <button
          type="button"
          onClick={() => void runQuery()}
          disabled={loading}
          className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {loading ? "Running Agents..." : "Ask Copilot"}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-slate-400">
              {result.workflow_id} · Intent: {result.normalization.detected_intent}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                result.status === "completed"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : result.status === "refused"
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-amber-500/20 text-amber-300"
              }`}
            >
              {result.status}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-slate-100">{result.final_answer}</p>

          {result.ticket_draft?.draft_created && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Review Ticket Draft ({result.ticket_draft.status})
            </button>
          )}

          {result.citations.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Grounded Evidence Citations ({result.citations.length})
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                {result.citations.map((c) => (
                  <CitationCard key={c.ref_id} citation={c} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {result?.ticket_draft && (
        <HitlDraftModal
          open={modalOpen}
          draft={result.ticket_draft}
          citations={result.citations}
          submitting={submittingDraft}
          submittedId={submittedDraftId}
          error={draftError}
          onClose={() => setModalOpen(false)}
          onSubmit={() => void submitDraft()}
        />
      )}
    </div>
  );
}
