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

type AnalyticsTab = "all" | "model" | "speed" | "eval";

const HEADLINE_KPI = [
  { value: "92.86%", label: "Test Top-1 accuracy", note: "9 INCLUDE-50 greetings · 28 clips" },
  { value: "96.43%", label: "Test Top-5 accuracy", note: "Macro F1: 92.73% · T4 GPU" },
  { value: "1.51 ms", label: "Mean ONNX latency", note: "p95: 1.65 ms · 2.7 MB model" },
  { value: "100%", label: "Policy eval score", note: "50-question GraphRAG set" },
];

const LATENCY_BARS = [
  { label: "p50 (median)", ms: 1.50, maxMs: 5, note: "Typical single-window inference" },
  { label: "mean", ms: 1.51, maxMs: 5, note: "100 benchmark runs · batch size 1" },
  { label: "p95", ms: 1.65, maxMs: 5, note: "95% of requests finish under this" },
  { label: "p99", ms: 1.79, maxMs: 5, note: "Slowest 1% tail latency" },
];

const INCLUDE_CLASSES = [
  "Hello",
  "How are you",
  "Alright",
  "Morning",
  "Afternoon",
  "Evening",
  "Night",
  "Thank you",
  "Pleased",
];

// Actual test confusion matrix from the Colab T4 GPU INCLUDE-50 Greetings run (n=28)
const CONFUSION_MATRIX: number[][] = [
  [2, 0, 0, 0, 1, 0, 0, 0, 0],
  [0, 3, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 3, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 2, 0, 0, 0, 1, 0],
  [0, 0, 0, 0, 4, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 3, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 3, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 3, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 3],
];

const EVAL_SCORES = [
  { name: "Answerable recall", value: "100%", note: "All valid policy prompts matched", pct: 100 },
  { name: "Citation coverage", value: "100%", note: "Every answer backed by sources", pct: 100 },
  { name: "Refusal accuracy", value: "100%", note: "15 of 15 out-of-scope prompts refused", pct: 100 },
];

const VERIFICATION_ROWS = [
  { item: "INCLUDE-50 Greetings BiLSTM", category: "ML Training", result: "92.86% Top-1", detail: "190 videos · 9 classes · T4 GPU (8.37s)" },
  { item: "Macro F1 / Top-5 accuracy", category: "ML Training", result: "92.73% / 96.43%", detail: "Best epoch 31 of 39 ran · ECE 0.1769" },
  { item: "ONNX export & parity", category: "Model", result: "2.38e-6 diff", detail: "2,705.72 KB · opset 17 · target < 1e-4" },
  { item: "SHAP reliability auditor", category: "Safety", result: "Brier 0.0413", detail: "27 real val records (3 errors, threshold 0.67)" },
  { item: "50-question policy eval", category: "GraphRAG", result: "50 / 50 passed", detail: "Answerable, citation & refusal coverage" },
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
      confusion_matrix: { labels: INCLUDE_CLASSES, matrix: CONFUSION_MATRIX },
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

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-7xl px-5 pb-24 pt-10 sm:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-7">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
              Measured results
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[#131a17] sm:text-5xl dark:text-white">
              Analytics &amp; Evaluation
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#4b5952] sm:text-base dark:text-[#98a8a0]">
              Real INCLUDE-50 Greetings training metrics (Tesla T4 GPU), ONNX inference speed,
              SHAP reliability calibration, and 50-question policy safety scores.
            </p>
          </div>
          <AccessibilityControls />
        </div>

        {/* Transparent scope notice */}
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
          <strong className="font-semibold">Scope note:</strong> ML accuracy and confusion matrix
          reflect the 9-class INCLUDE-50 Greetings subset (190 videos: 135 train / 27 val / 28 test).
          Add more Zenodo archives to expand to all 50+ classes.
        </p>

        {/* Headline KPI Strip */}
        <section
          aria-label="Key evaluation highlights"
          className="civic-panel animate-rise mt-6 grid grid-cols-2 divide-y divide-[var(--border)] rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0"
        >
          {HEADLINE_KPI.map((kpi) => (
            <div key={kpi.label} className="p-6">
              <p className="font-mono text-2xl font-semibold tracking-tight text-[#131a17] tabular-nums sm:text-3xl dark:text-white">
                {kpi.value}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-[#131a17] dark:text-[#e6ece9]">
                {kpi.label}
              </p>
              <p className="mt-0.5 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                {kpi.note}
              </p>
            </div>
          ))}
        </section>

        {/* Segmented Filter */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1">
            {(
              [
                { id: "all", label: "Overview" },
                { id: "model", label: "Confusion Matrix" },
                { id: "speed", label: "Inference Speed" },
                { id: "eval", label: "Policy Evaluation" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  tab === t.id
                    ? "bg-[var(--surface)] text-[#131a17] shadow-sm dark:text-white"
                    : "text-[#4b5952] hover:text-[#131a17] dark:text-[#98a8a0] dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[#131a17] transition hover:bg-[var(--surface-subtle)] dark:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[#131a17] transition hover:bg-[var(--surface-subtle)] dark:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Confusion Matrix Heatmap */}
        {(tab === "all" || tab === "model") && (
          <section className="civic-panel animate-stage-enter mt-6 overflow-hidden rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#131a17] dark:text-white">
                  Held-out test confusion matrix (28 videos)
                </h2>
                <p className="mt-1 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                  Rows show the actual sign · columns show what the model predicted (26 of 28 correct)
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#0b6b53] tabular-nums dark:text-emerald-400">
                2 errors: Hello→Afternoon, Morning→Thank you
              </span>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[640px] border-separate border-spacing-1 text-center text-xs">
                <thead>
                  <tr>
                    <th className="p-2 text-left font-medium text-[#4b5952] dark:text-[#98a8a0]">
                      Actual \ Pred
                    </th>
                    {INCLUDE_CLASSES.map((cls) => (
                      <th
                        key={cls}
                        className="p-2 font-medium text-[#4b5952] dark:text-[#98a8a0]"
                      >
                        {cls}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CONFUSION_MATRIX.map((row, rIdx) => (
                    <tr key={INCLUDE_CLASSES[rIdx]}>
                      <td className="p-2 text-left font-semibold text-[#131a17] whitespace-nowrap dark:text-white">
                        {INCLUDE_CLASSES[rIdx]}
                      </td>
                      {row.map((val, cIdx) => {
                        const isDiag = rIdx === cIdx;
                        const cellClass =
                          val === 0
                            ? "bg-[var(--surface-subtle)]/60 text-[#4b5952]/50 dark:text-[#98a8a0]/40"
                            : isDiag
                              ? "bg-[#0b6b53] font-semibold text-white dark:bg-emerald-500 dark:text-[#06241b]"
                              : "bg-amber-200 font-semibold text-amber-950 dark:bg-amber-700/70 dark:text-amber-50";
                        return (
                          <td
                            key={`${rIdx}-${cIdx}`}
                            className={`rounded-md p-2.5 font-mono tabular-nums transition-transform hover:scale-105 ${cellClass}`}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Speed + Policy Eval Row */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {(tab === "all" || tab === "speed") && (
            <section
              className={`civic-panel animate-stage-enter rounded-3xl p-6 sm:p-8 ${
                tab === "speed" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#131a17] dark:text-white">
                    ONNX inference latency
                  </h2>
                  <p className="mt-0.5 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                    100 runs · batch size 1 · scale: 0–5 ms
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#0b6b53] tabular-nums dark:text-emerald-400">
                  Target &lt; 100 ms
                </span>
              </div>

              <div className="mt-6 space-y-5">
                {LATENCY_BARS.map((bar, idx) => (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#131a17] dark:text-white">
                        {bar.label}
                      </span>
                      <span className="font-mono font-semibold text-[#131a17] tabular-nums dark:text-white">
                        {bar.ms.toFixed(2)} ms
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className="animate-bar-grow h-full rounded-full bg-[#0b6b53] dark:bg-emerald-400"
                        style={{
                          width: `${(bar.ms / bar.maxMs) * 100}%`,
                          animationDelay: `${idx * 90}ms`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-[#4b5952] dark:text-[#98a8a0]">
                      {bar.note}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {(tab === "all" || tab === "eval") && (
            <section
              className={`civic-panel animate-stage-enter rounded-3xl p-6 sm:p-8 ${
                tab === "eval" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <div className="border-b border-[var(--border)] pb-4">
                <h2 className="font-display text-xl font-semibold text-[#131a17] dark:text-white">
                  50-question policy lookup eval
                </h2>
                <p className="mt-0.5 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                  Hybrid GraphRAG · sample institutional ontology
                </p>
              </div>

              <div className="mt-6 flex flex-col items-center gap-7 sm:flex-row">
                <div className="relative h-36 w-36 shrink-0">
                  <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="12"
                      className="stroke-[var(--surface-subtle)]"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      style={
                        {
                          "--ring-circ": `${circumference}`,
                          "--ring-target": "0",
                        } as React.CSSProperties
                      }
                      className="animate-ring-draw stroke-[#0b6b53] dark:stroke-emerald-400"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono text-2xl font-semibold text-[#131a17] tabular-nums dark:text-white">
                      100%
                    </span>
                    <span className="text-[11px] text-[#4b5952] dark:text-[#98a8a0]">
                      50 / 50
                    </span>
                  </div>
                </div>

                <div className="w-full flex-1 space-y-4">
                  {EVAL_SCORES.map((item, idx) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[#131a17] dark:text-white">
                          {item.name}
                        </span>
                        <span className="font-mono font-semibold text-[#0b6b53] tabular-nums dark:text-emerald-400">
                          {item.value}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div
                          className="animate-bar-grow h-full rounded-full bg-[#0b6b53] dark:bg-emerald-400"
                          style={{
                            width: `${item.pct}%`,
                            animationDelay: `${120 + idx * 90}ms`,
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[#4b5952] dark:text-[#98a8a0]">
                        {item.note}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Summary Table */}
        <section className="civic-panel animate-stage-enter mt-6 overflow-hidden rounded-3xl">
          <div className="border-b border-[var(--border)] px-6 py-5">
            <h2 className="font-display text-xl font-semibold text-[#131a17] dark:text-white">
              Training &amp; verification log
            </h2>
            {live && (
              <p className="mt-1 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                Live workspace: {live.dictionary.total_signs} starter signs ·{" "}
                {live.queue_summary.total} draft{live.queue_summary.total === 1 ? "" : "s"}{" "}
                ({live.queue_summary.pending_review} pending) ·{" "}
                {live.safety.graphrag_questions_passed}/{live.safety.graphrag_questions_total} policy checks passed
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-[var(--border)] text-xs font-medium text-[#4b5952] dark:text-[#98a8a0]">
                <tr>
                  <th className="px-6 py-3.5">Check or artifact</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Details</th>
                  <th className="px-6 py-3.5 text-right">Measured result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {VERIFICATION_ROWS.map((row) => (
                  <tr
                    key={row.item}
                    className="transition-colors hover:bg-[var(--surface-subtle)]/50"
                  >
                    <td className="px-6 py-4 font-semibold text-[#131a17] dark:text-white">
                      {row.item}
                    </td>
                    <td className="px-6 py-4 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                      {row.category}
                    </td>
                    <td className="px-6 py-4 text-xs text-[#4b5952] dark:text-[#b2c1ba]">
                      {row.detail}
                    </td>
                    <td className="px-6 py-4 text-right font-mono text-xs font-semibold text-[#131a17] tabular-nums dark:text-white">
                      {row.result}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
