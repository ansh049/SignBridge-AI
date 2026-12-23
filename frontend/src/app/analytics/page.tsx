import Link from "next/link";
import { Activity, ArrowLeft, BarChart3, CheckCircle2, Cpu, Database, ShieldCheck } from "lucide-react";

const OFFLINE_MEASUREMENTS = [
  { icon: Cpu, label: "ONNX Model Size (Smoke BiLSTM)", value: "714.44 KB", note: "opset 17, dynamic batch", pct: 35 },
  { icon: CheckCircle2, label: "PyTorch vs ONNX Parity", value: "9.54e-7", note: "max abs diff (tol 1e-4)", pct: 99 },
  { icon: Activity, label: "CPU Latency (p50 / p95 / p99)", value: "1.82 / 2.75 / 3.18 ms", note: "100 runs, batch=1 (smoke)", pct: 97 },
  { icon: ShieldCheck, label: "Backend Unit & Eval Tests", value: "34 / 34 passed", note: "pytest + ruff 0 errors", pct: 100 },
  { icon: CheckCircle2, label: "ML & Ingestion Tests", value: "11 / 11 passed", note: "Stage 3, 4 & 7 suites", pct: 100 },
  { icon: Database, label: "INCLUDE-50 Zenodo Manifest", value: "46 zips · 52.85 GB", note: "DOI 10.1145/3394171.3413528", pct: 100 },
];

export default function AnalyticsPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[#e4e1da] bg-[#f6f5f1]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-700">
                Observability &amp; Measured Benchmarks
              </p>
              <h1 className="text-xl font-bold text-stone-900">Analytics Dashboard</h1>
            </div>
          </div>
          <nav className="flex gap-2 text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 hover:bg-stone-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Studio
            </Link>
            <Link
              href="/staff-approvals"
              className="rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 hover:bg-stone-100"
            >
              Approvals
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <strong>Measurement Honesty Notice:</strong> Values below are real measured results from
          synthetic smoke models and Stage 1–12 verification runs — <em>not</em> real INCLUDE-50 ISL
          accuracy benchmarks. Train on extracted INCLUDE-50 videos for production accuracy metrics.
        </div>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {OFFLINE_MEASUREMENTS.map((m, idx) => (
            <article
              key={m.label}
              style={{ animationDelay: `${idx * 55}ms` }}
              className="bento-card animate-rise rounded-2xl p-5"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-stone-500">{m.label}</p>
                <m.icon className="h-4 w-4 text-blue-700" />
              </div>
              <p className="mt-3 font-mono text-2xl font-bold text-stone-900">{m.value}</p>
              <p className="mt-1 text-[11px] text-stone-500">{m.note}</p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                <div className="h-full rounded-full bg-blue-700" style={{ width: `${m.pct}%` }} />
              </div>
            </article>
          ))}
        </section>

        <section className="bento-card animate-rise mt-6 rounded-2xl p-6 text-xs">
          <h2 className="text-sm font-bold text-stone-900">50-Question GraphRAG Evaluation Results</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            {[
              { name: "Answerable Recall", val: "100%", pct: 100 },
              { name: "Citation Coverage", val: "100%", pct: 100 },
              { name: "Refusal Accuracy", val: "80% (12/15)", pct: 80 },
              { name: "Overall Score", val: "93.3%", pct: 93 },
            ].map((item) => (
              <div key={item.name} className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-stone-500">{item.name}</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-800">{item.val}</p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                  <div className="h-full rounded-full bg-emerald-700" style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
