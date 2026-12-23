"use client";

import { useState } from "react";
import { Bot, FileCheck2, ShieldAlert, Sparkles } from "lucide-react";
import { CitationCard } from "@/components/CitationCard";
import { HitlDraftModal } from "@/components/HitlDraftModal";
import { askCopilot, createHitlDraft } from "@/lib/api";
import type { AgentWorkflowResult } from "@/lib/types";

const PRESETS = [
  { label: "Bonafide Certificate", glosses: ["BONAFIDE", "CERTIFICATE", "REQUEST"], safe: true },
  { label: "College ID Card", glosses: ["ID_CARD", "REQUEST"], safe: true },
  { label: "Accessibility Office", glosses: ["WHERE", "ACCESSIBILITY", "OFFICE"], safe: true },
  { label: "Hostel Complaint", glosses: ["SERVICE", "COMPLAINT", "HOSTEL"], safe: true },
  { label: "Refusal Guardrail Test", glosses: ["MARS", "PARKING", "PASS"], safe: false },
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
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              p.safe
                ? "border-stone-200 bg-stone-50 text-stone-700 hover:border-blue-600/40 hover:bg-blue-50 hover:text-blue-800"
                : "border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-400"
            }`}
          >
            {p.safe ? (
              <Sparkles className="h-3 w-3 text-blue-700" />
            ) : (
              <ShieldAlert className="h-3 w-3 text-rose-700" />
            )}
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={glossInput}
          onChange={(e) => setGlossInput(e.target.value)}
          placeholder="Enter gloss sequence (e.g. BONAFIDE CERTIFICATE REQUEST)"
          className="flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 font-mono text-xs text-stone-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
        />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as "en" | "hi")}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-semibold text-stone-800"
        >
          <option value="en">EN</option>
          <option value="hi">HI</option>
        </select>
        <button
          type="button"
          onClick={() => void runQuery()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-800 active:scale-[0.99] disabled:opacity-50"
        >
          <Bot className="h-4 w-4" />
          {loading ? "Running Agents..." : "Ask Copilot"}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {result && (
        <div className="animate-rise space-y-4 rounded-2xl border border-stone-200 bg-stone-50 p-5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-white px-2.5 py-1 text-blue-800 ring-1 ring-blue-200">
              1. GlossNormalizer ✓
            </span>
            <span className="text-stone-400">→</span>
            <span
              className={`rounded-full bg-white px-2.5 py-1 ring-1 ${
                result.policy?.refusal_status
                  ? "text-rose-800 ring-rose-200"
                  : "text-indigo-800 ring-indigo-200"
              }`}
            >
              2. PolicyGraphRAG {result.policy?.refusal_status ? "(Refused)" : "✓"}
            </span>
            <span className="text-stone-400">→</span>
            <span className="rounded-full bg-white px-2.5 py-1 text-amber-800 ring-1 ring-amber-200">
              3. TicketDrafter ({result.ticket_draft?.status ?? "skipped"})
            </span>

            <span
              className={`ml-auto rounded-full px-3 py-0.5 font-mono text-[10px] font-bold uppercase ${
                result.status === "completed"
                  ? "bg-emerald-100 text-emerald-800"
                  : result.status === "refused"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-amber-100 text-amber-800"
              }`}
            >
              {result.status}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-stone-800">{result.final_answer}</p>

          {result.ticket_draft?.draft_created && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-700"
            >
              <FileCheck2 className="h-4 w-4" />
              Review Ticket Draft ({result.ticket_draft.status})
            </button>
          )}

          {result.citations.length > 0 && (
            <div className="space-y-2 border-t border-stone-200 pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Verified Citations ({result.citations.length})
              </p>
              <div className="grid gap-2.5 md:grid-cols-2">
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
