"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { SiteHeader } from "@/components/SiteHeader";

interface LiveAnalyticsSnapshot {
  timestamp: string;
  runtime_mode: string;
  dictionary: { total_signs: number; video_clips_ready: number };
  queue_summary: { total: number; pending_review: number; approved: number; rejected: number };
  safety: { graphrag_eval_score: number; graphrag_questions_passed: number; graphrag_questions_total: number };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

type AnalyticsTab = "all" | "speed" | "eval" | "suites";

const HEADLINE_KPI = [
  { value: "1.82 ms", label: "Median CPU latency", note: "Smoke BiLSTM · batch 1" },
  { value: "100%", label: "Policy eval score", note: "50-question GraphRAG set" },
  { value: "45 / 45", label: "Automated tests", note: "Backend, ML & ingestion" },
  { value: "52.85 GB", label: "INCLUDE-50 manifest", note: "46 archives indexed" },
];

const LATENCY_BARS = [
  { label: "p50 (median)", ms: 1.82, maxMs: 5, note: "Typical single-window inference" },
  { label: "p95", ms: 2.75, maxMs: 5, note: "95% of requests finish under this" },
  { label: "p99", ms: 3.18, maxMs: 5, note: "Slowest 1% tail latency (100 runs)" },
];

const EVAL_SCORES = [
  { name: "Answerable recall", value: "100%", note: "All valid policy prompts matched", pct: 100 },
  { name: "Citation coverage", value: "100%", note: "Every answer backed by sources", pct: 100 },
  { name: "Refusal accuracy", value: "100%", note: "15 of 15 out-of-scope prompts refused", pct: 100 },
  { name: "Overall score", value: "100%", note: "Combined 50-question benchmark", pct: 100 },
];

const VERIFICATION_ROWS = [
  { item: "ONNX export size", category: "Model", result: "714.44 KB", detail: "opset 17, dynamic batch" },
  { item: "PyTorch vs ONNX parity", category: "Model", result: "9.54e-7", detail: "Max abs diff (tolerance 1e-4)" },
  { item: "Backend unit & eval tests", category: "Testing", result: "34 / 34 passed", detail: "pytest + ruff 0 errors" },
  { item: "ML & ingestion suites", category: "Testing", result: "11 / 11 passed", detail: "Stage 3, 4 & 7 suites" },
  { item: "INCLUDE-50 Zenodo manifest", category: "Dataset", result: "46 zips · 52.85 GB", detail: "DOI 10.1145/3394171.3413528" },
];

export default function AnalyticsPage() {
  const [tab, setTab] = useState<AnalyticsTab>("all");
  const [live, setLive] = useState<LiveAnalyticsSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/analytics/live")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LiveAnalyticsSnapshot | null) => {
        if (active && data) setLive(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const exportCsv = () => {
    const header = ["Check or artifact", "Category", "Measured result", "Details"];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...VERIFICATION_ROWS.map((r) =>
        [r.item, r.category, r.result, r.detail].map(escapeCsvCell).join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "signbridge-verification-summary.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      headline_kpi: HEADLINE_KPI,
      eval_scores: EVAL_SCORES,
      verification_rows: VERIFICATION_ROWS,
      live_snapshot: live,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "signbridge-analytics-report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const ringRadius = 56;
  const circumference = 2 * Math.PI * ringRadius;
  const overallFraction = 1.0;
  const dashOffset = circumference * (1 - overallFraction);

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-7xl px-5 pb-20 pt-10 sm:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Measured benchmarks
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
              Analytics &amp; Evaluation
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Clear latency, policy-safety, and test verification numbers recorded from offline
              smoke runs and evaluation suites.
            </p>
          </div>
          <AccessibilityControls />
        </div>

        {/* Honest notice */}
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <strong className="font-semibold">Measurement note:</strong> Values below are real
          measured results from synthetic smoke models and Stage 1–12 verification runs — not
          production INCLUDE-50 ISL accuracy benchmarks.
        </p>

        {/* Headline KPI Strip */}
        <section
          aria-label="Key evaluation highlights"
          className="animate-rise mt-6 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
        >
          {HEADLINE_KPI.map((kpi) => (
            <div key={kpi.label} className="p-6">
              <p className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-3xl dark:text-white">
                {kpi.value}
              </p>
              <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                {kpi.label}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {kpi.note}
              </p>
            </div>
          ))}
        </section>

        {/* Filter Tabs */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: "all", label: "All Benchmarks" },
                { id: "speed", label: "Inference Speed" },
                { id: "eval", label: "Policy Evaluation" },
                { id: "suites", label: "Test & Dataset Log" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Charts Row */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* CPU Latency Comparison Chart */}
          {(tab === "all" || tab === "speed") && (
            <section
              className={`studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 ${
                tab === "speed" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    CPU inference latency
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Measured across 100 runs at batch size 1 (scale: 0–5 ms)
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  Target &lt; 50 ms
                </span>
              </div>

              <div className="mt-6 space-y-5">
                {LATENCY_BARS.map((bar, idx) => (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {bar.label}
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                        {bar.ms.toFixed(2)} ms
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="animate-bar-grow h-full rounded-full bg-blue-700 dark:bg-blue-500"
                        style={{
                          width: `${(bar.ms / bar.maxMs) * 100}%`,
                          animationDelay: `${idx * 80}ms`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {bar.note}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 50-Question GraphRAG Evaluation Ring + Breakdown */}
          {(tab === "all" || tab === "eval") && (
            <section
              className={`studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 ${
                tab === "eval" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    50-question policy lookup eval
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Hybrid GraphRAG · sample institutional ontology
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                {/* Crisp SVG Donut Gauge */}
                <div className="relative h-36 w-36 shrink-0">
                  <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="12"
                      className="stroke-slate-100 dark:stroke-slate-800"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      className="stroke-emerald-600 transition-all duration-700 ease-out dark:stroke-emerald-400"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                      100%
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Overall
                    </span>
                  </div>
                </div>

                {/* Metric breakdown bars */}
                <div className="w-full flex-1 space-y-3.5">
                  {EVAL_SCORES.slice(0, 3).map((item, idx) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {item.name}
                        </span>
                        <span className="font-mono font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {item.value}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="animate-bar-grow h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                          style={{
                            width: `${item.pct}%`,
                            animationDelay: `${100 + idx * 80}ms`,
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.note}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Structured Verification & Artifact Table */}
        {(tab === "all" || tab === "suites") && (
          <section className="studio-panel animate-slide-card mt-6 overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Verification &amp; dataset summary
                </h2>
                {live && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Live workspace: {live.dictionary.total_signs} starter signs ·{" "}
                    {live.queue_summary.total} queued draft{live.queue_summary.total === 1 ? "" : "s"}{" "}
                    ({live.queue_summary.pending_review} pending) ·{" "}
                    {live.safety.graphrag_questions_passed}/{live.safety.graphrag_questions_total} policy checks passed
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={exportJson}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-6 py-3">Check or artifact</th>
                    <th className="px-6 py-3">Category</th>
                    <th className="px-6 py-3">Details</th>
                    <th className="px-6 py-3 text-right">Measured result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {VERIFICATION_ROWS.map((row) => (
                    <tr
                      key={row.item}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-6 py-3.5 font-medium text-slate-900 dark:text-white">
                        {row.item}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {row.category}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {row.detail}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                        {row.result}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
