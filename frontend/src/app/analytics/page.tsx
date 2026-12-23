import Link from "next/link";

const OFFLINE_MEASUREMENTS = [
  { label: "ONNX Model Size (Smoke BiLSTM)", value: "714.44 KB", note: "opset 17, dynamic batch" },
  { label: "PyTorch vs ONNX Parity", value: "9.54e-7", note: "max abs diff (tol 1e-4)" },
  { label: "CPU Latency (p50 / p95 / p99)", value: "1.82 / 2.75 / 3.18 ms", note: "100 runs, batch=1 (smoke)" },
  { label: "Backend Unit Tests", value: "29 / 29 passed", note: "pytest + ruff 0 errors" },
  { label: "ML & Ingestion Tests", value: "11 / 11 passed", note: "Stage 3, 4 & 7 suites" },
  { label: "INCLUDE-50 Zenodo Manifest", value: "46 zips · 52.85 GB", note: "DOI 10.1145/3394171.3413528" },
];

export default function AnalyticsPage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-sky-400">
            Observability &amp; Measured Benchmarks
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Analytics Dashboard</h1>
        </div>
        <nav className="flex gap-3 text-xs">
          <Link href="/" className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
            Dashboard
          </Link>
          <Link href="/staff-approvals" className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
            Staff Approvals
          </Link>
        </nav>
      </header>

      <div className="mt-6 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
        <strong>Measurement Honesty Notice:</strong> Offline values below are real measured results from
        synthetic smoke models and Stage 1–10 verification runs — <em>not</em> real INCLUDE-50 ISL accuracy
        benchmarks. Production accuracy metrics will populate after GPU training on extracted INCLUDE-50 videos.
      </div>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {OFFLINE_MEASUREMENTS.map((m) => (
          <article key={m.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <p className="text-xs text-slate-400">{m.label}</p>
            <p className="mt-2 font-mono text-2xl font-bold text-white">{m.value}</p>
            <p className="mt-1 text-[11px] text-slate-500">{m.note}</p>
          </article>
        ))}
      </section>

      <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900/50 p-5 text-xs text-slate-300">
        <h2 className="text-sm font-semibold text-white">Live Evaluation Targets (Stage 12)</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-400">
          <li>Real INCLUDE-50 Top-1, Top-5, Macro-F1 &amp; Confusion Matrix (requires dataset extraction).</li>
          <li>Google ADK AgentEvaluator golden tool-trajectory suite.</li>
          <li>DeepEval 50-question GraphRAG suite (≥10 refusal cases; initial threshold 0.70 → 0.85).</li>
          <li>Prometheus live metrics scraped from <code>GET /metrics</code>.</li>
        </ul>
      </section>
    </main>
  );
}
