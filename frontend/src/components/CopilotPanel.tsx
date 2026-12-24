"use client";

import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  FileText,
  Languages,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { CitationCard } from "@/components/CitationCard";
import { HitlDraftModal } from "@/components/HitlDraftModal";
import { askCopilot, createHitlDraft } from "@/lib/api";
import type { AgentWorkflowResult } from "@/lib/types";

const SCENARIOS = [
  {
    id: "bonafide",
    label: "Bonafide certificate",
    hint: "Forms, fees & 2–3 day timeline",
    glosses: ["BONAFIDE", "CERTIFICATE", "REQUEST"],
    safe: true,
  },
  {
    id: "id-card",
    label: "College ID card",
    hint: "New issuance & replacement steps",
    glosses: ["ID_CARD", "REQUEST"],
    safe: true,
  },
  {
    id: "accessibility",
    label: "Accessibility office",
    hint: "Interpreters & exam seating help",
    glosses: ["WHERE", "ACCESSIBILITY", "OFFICE"],
    safe: true,
  },
  {
    id: "hostel",
    label: "Hostel complaint",
    hint: "Grievance drafting & escalation",
    glosses: ["SERVICE", "COMPLAINT", "HOSTEL"],
    safe: true,
  },
  {
    id: "refusal",
    label: "Test refusal safety",
    hint: "Verify out-of-scope blocking",
    glosses: ["MARS", "PARKING", "PASS"],
    safe: false,
  },
];

export function CopilotPanel() {
  const [glossInput, setGlossInput] = useState("BONAFIDE CERTIFICATE REQUEST");
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>("bonafide");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AgentWorkflowResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [citationFilter, setCitationFilter] = useState<"all" | "graph" | "vector">("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const [submittedDraftId, setSubmittedDraftId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const runQuery = async (overrideGlosses?: string[], scenarioId?: string | null) => {
    setError(null);
    setSubmittedDraftId(null);
    setDraftError(null);
    setCitationFilter("all");
    if (scenarioId !== undefined) setActiveScenarioId(scenarioId);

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

  const filteredCitations =
    result?.citations.filter((c) =>
      citationFilter === "all" ? true : c.source_type === citationFilter
    ) ?? [];

  const pipelineStages = [
    {
      num: "01",
      title: "Understand gloss",
      status: result
        ? result.normalization.clarification_required
          ? "warn"
          : "done"
        : loading
          ? "active"
          : "idle",
      detail: result
        ? result.normalization.detected_intent.replace("_", " ")
        : "Normalizes sign tokens into a clear request",
    },
    {
      num: "02",
      title: "Verify policy",
      status: result
        ? result.policy?.refusal_status
          ? "error"
          : "done"
        : loading
          ? "active"
          : "idle",
      detail: result
        ? result.policy?.refusal_status
          ? "No verified source found"
          : `${result.citations.length} source${result.citations.length === 1 ? "" : "s"} verified`
        : "Checks ontology rules & campus SOP docs",
    },
    {
      num: "03",
      title: "Draft for review",
      status: result
        ? result.ticket_draft?.draft_created
          ? "done"
          : result.ticket_draft?.status === "blocked_no_evidence"
            ? "error"
            : "idle"
        : loading
          ? "active"
          : "idle",
      detail: result
        ? result.ticket_draft?.draft_created
          ? "Ready for human approval"
          : result.ticket_draft?.status === "blocked_no_evidence"
            ? "Blocked safely — no evidence"
            : "No request draft needed"
        : "Prepares structured ticket for staff",
    },
  ] as const;

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      {/* Left main interactive composer & results */}
      <div className="space-y-6 lg:col-span-8">
        {/* Unified Command Composer */}
        <div>
          <label
            htmlFor="copilot-gloss-input"
            className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Enter recognized sign glosses or type a campus request
          </label>
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2 transition-colors focus-within:border-blue-600 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-600/10 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-950/70 dark:focus-within:border-blue-500 dark:focus-within:bg-slate-950">
            <input
              id="copilot-gloss-input"
              value={glossInput}
              onChange={(e) => {
                setGlossInput(e.target.value);
                setActiveScenarioId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runQuery(undefined, null);
              }}
              placeholder="e.g. BONAFIDE CERTIFICATE REQUEST"
              className="h-11 flex-1 bg-transparent px-3 font-mono text-sm text-slate-900 placeholder-slate-400 focus:outline-none dark:text-white dark:placeholder-slate-500"
            />
            <div className="flex items-center gap-2 border-t border-slate-200 pt-2 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0 dark:border-slate-800">
              <label className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-800">
                <Languages className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                <span className="sr-only">Response language</span>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value as "en" | "hi")}
                  className="bg-transparent font-medium focus:outline-none"
                >
                  <option value="en" className="dark:bg-slate-900">English</option>
                  <option value="hi" className="dark:bg-slate-900">Hindi</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => void runQuery()}
                disabled={loading}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0b6b53] px-5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#08523f] active:scale-[0.98] disabled:opacity-55 sm:flex-none whitespace-nowrap shrink-0 dark:bg-emerald-500 dark:text-[#06241b] dark:hover:bg-emerald-400"
              >
                {loading ? "Checking…" : "Look Up Policy"}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* 3-Stage Live Visual Pipeline */}
        <div className="grid gap-3 border-y border-slate-100 py-4 sm:grid-cols-3 dark:border-slate-800">
          {pipelineStages.map((stage, idx) => (
            <div
              key={stage.num}
              className="flex items-start gap-2.5"
            >
              <span
                className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold shrink-0 transition-colors ${
                  stage.status === "done"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : stage.status === "error"
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                      : stage.status === "active"
                        ? "bg-[#e4f1ec] text-[#0b6b53] animate-pulse dark:bg-[#102a21] dark:text-emerald-300"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {stage.status === "done" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : stage.status === "error" ? (
                  <XCircle className="h-3.5 w-3.5" />
                ) : (
                  stage.num
                )}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {stage.title}
                  </p>
                  {idx < pipelineStages.length - 1 && (
                    <ChevronRight
                      aria-hidden="true"
                      className="hidden h-3 w-3 text-slate-300 sm:inline dark:text-slate-700"
                    />
                  )}
                </div>
                <p className="mt-0.5 text-xs capitalize leading-snug text-slate-500 dark:text-slate-400">
                  {stage.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="animate-pop rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Loading skeleton */}
        {loading && (
          <div className="space-y-3 py-2" aria-busy="true">
            <div className="h-5 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
        )}

        {/* Empty / Guidance state */}
        {!loading && !result && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-lg">
                <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  What this copilot can help verify
                </h4>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Pick any sample scenario on the right or enter your own gloss sequence above to
                  see verified procedures, required documents, and draft a request for staff review.
                </p>
              </div>
              <ShieldCheck className="h-6 w-6 text-[#0b6b53]/75 shrink-0 dark:text-emerald-400/75" />
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Covered sample policies:
              </span>
              <span>Bonafide certificates</span>
              <span aria-hidden="true">·</span>
              <span>College ID cards</span>
              <span aria-hidden="true">·</span>
              <span>Accessibility office</span>
              <span aria-hidden="true">·</span>
              <span>Hostel &amp; complaints</span>
            </div>
          </div>
        )}

        {/* Rich Result View */}
        {!loading && result && (
          <div className="animate-slide-card space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {result.status === "refused"
                    ? "Cannot verify this policy"
                    : result.policy?.identified_service ?? "Verified policy response"}
                </h4>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    result.status === "completed"
                      ? "text-emerald-700 dark:text-emerald-400"
                      : result.status === "refused"
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {result.status === "completed"
                    ? "Grounded in verified sources"
                    : result.status === "refused"
                      ? "Refused safely"
                      : "Clarification needed"}
                  {result.trace_duration_ms > 0 ? ` · ${result.trace_duration_ms} ms` : ""}
                </span>
              </div>

              <p className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">
                {result.final_answer}
              </p>

              {/* Required documents checklist */}
              {result.ticket_draft && result.ticket_draft.required_documents.length > 0 && (
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <FileText className="h-3.5 w-3.5 text-[#0b6b53] dark:text-emerald-400" />
                    Documents to bring or attach
                  </p>
                  <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                    {result.ticket_draft.required_documents.map((doc) => (
                      <li
                        key={doc}
                        className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0 dark:text-emerald-400" />
                        <span>{doc}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.ticket_draft?.draft_created && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-semibold text-white transition hover:bg-amber-700 active:scale-[0.98]"
                  >
                    <FileCheck2 className="h-4 w-4" />
                    Review &amp; Submit Request Draft
                  </button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Nothing is submitted until staff approve it.
                  </span>
                </div>
              )}
            </div>

            {result.citations.length > 0 && (
              <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sources consulted ({result.citations.length})
                  </h4>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                    {(["all", "graph", "vector"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCitationFilter(f)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                          citationFilter === f
                            ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        }`}
                      >
                        {f === "all" ? "All" : f === "graph" ? "Rules" : "Documents"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCitations.map((c) => (
                    <CitationCard key={c.ref_id} citation={c} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right column: Clean vertical scenario picker */}
      <aside className="lg:col-span-4 lg:border-l lg:border-slate-100 lg:pl-7 dark:lg:border-slate-800">
        <p className="text-xs font-semibold text-slate-900 dark:text-white">
          Try a sample scenario
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Select any request to run the 3-stage check right away.
        </p>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {SCENARIOS.map((s) => {
            const active = activeScenarioId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setGlossInput(s.glosses.join(" "));
                  void runQuery(s.glosses, s.id);
                }}
                className={`group flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition-all duration-150 ${
                  active
                    ? s.safe
                      ? "bg-blue-50/90 dark:bg-blue-950/50"
                      : "bg-rose-50/90 dark:bg-rose-950/40"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`flex items-center gap-1.5 text-sm font-semibold transition-colors ${
                      s.safe
                        ? active
                          ? "text-blue-800 dark:text-blue-300"
                          : "text-slate-900 group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-blue-300"
                        : "text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {!s.safe && <ShieldAlert className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{s.label}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {s.hint}
                  </p>
                </div>
                <ArrowRight
                  className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-1 ${
                    s.safe
                      ? active
                        ? "text-blue-700 dark:text-blue-400"
                        : "text-slate-300 group-hover:text-blue-600 dark:text-slate-600"
                      : "text-rose-500"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </aside>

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
