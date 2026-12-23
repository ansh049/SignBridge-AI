"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CopilotPanel } from "@/components/CopilotPanel";
import { TextToIslPanel } from "@/components/TextToIslPanel";
import { WebcamSignCapture } from "@/components/WebcamSignCapture";
import { fetchHealth, API_BASE_URL } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((data) => {
        if (active) {
          setHealth(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Backend unreachable");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <header className="flex flex-col gap-4 border-b border-slate-800 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-sky-400">
            Stage 11 · Complete Two-Way Accessibility Platform
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">
            SignBridge AI
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-Time Indian Sign Language (ISL) Two-Way Accessibility Copilot
          </p>
          <nav className="mt-3 flex flex-wrap gap-2 text-xs">
            <Link
              href="/staff-approvals"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1 font-medium text-amber-200 hover:bg-amber-500/20"
            >
              Staff Approvals
            </Link>
            <Link
              href="/analytics"
              className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-1 font-medium text-sky-200 hover:bg-sky-500/20"
            >
              Analytics
            </Link>
          </nav>
        </div>

        <div
          className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2.5 text-sm"
          role="status"
          aria-live="polite"
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              health
                ? "bg-emerald-400"
                : error
                  ? "bg-rose-400"
                  : "bg-amber-400 animate-pulse"
            }`}
          />
          <div>
            <p className="font-medium text-slate-100">
              {health
                ? `Backend Connected (${health.status})`
                : error
                  ? "Backend Disconnected"
                  : "Checking backend..."}
            </p>
            <p className="text-xs text-slate-400">
              {health ? `${API_BASE_URL} · v${health.version}` : error ?? API_BASE_URL}
            </p>
          </div>
        </div>
      </header>

      <section className="mt-8 grid gap-6 lg:grid-cols-12">
        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-7">
          <span className="inline-block rounded-full bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-300">
            Direction A · Deaf User → Hearing Staff
          </span>
          <h2 className="mt-3 text-xl font-semibold text-white">
            Live ISL Sign Capture &amp; SHAP Audit
          </h2>
          <p className="mt-1 mb-4 text-xs text-slate-400">
            Isolated-sign classification using local MediaPipe landmarks, ONNX
            Runtime CPU inference, and a separate SHAP reliability auditor.
          </p>
          <WebcamSignCapture />
        </article>

        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-5">
          <span className="inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
            Direction B · Hearing Staff → Deaf User
          </span>
          <h2 className="mt-3 text-xl font-semibold text-white">
            Speech / Text → ISL Visual Playback
          </h2>
          <p className="mt-1 mb-4 text-xs text-slate-400">
            English or Hindi input converted into an ISL-oriented SOV gloss
            sequence with exact, synonym, and fingerspelling fallbacks.
          </p>
          <TextToIslPanel />
        </article>
      </section>

      <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <span className="inline-block rounded-full bg-violet-500/15 px-3 py-1 text-xs font-medium text-violet-300">
          Multi-Agent Copilot · GraphRAG + HITL Drafts
        </span>
        <h2 className="mt-3 text-xl font-semibold text-white">
          Policy Q&amp;A &amp; Human-Approved Ticket Drafting
        </h2>
        <p className="mt-1 mb-4 text-xs text-slate-400">
          Runs the 3-stage sequential workflow (GlossNormalizer → PolicyGraphRAG →
          TicketDrafter). Unsupported queries are explicitly refused, and drafts
          always require authorized staff approval.
        </p>
        <CopilotPanel />
      </section>
    </main>
  );
}
