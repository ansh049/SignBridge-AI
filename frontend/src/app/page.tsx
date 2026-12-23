"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Bot,
  Camera,
  Contrast,
  Hand,
  LayoutGrid,
  MessageSquareText,
  ShieldCheck,
  Type,
} from "lucide-react";
import { CopilotPanel } from "@/components/CopilotPanel";
import { TextToIslPanel } from "@/components/TextToIslPanel";
import { WebcamSignCapture } from "@/components/WebcamSignCapture";
import { API_BASE_URL, fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

type StudioTab = "all" | "sign" | "translate" | "copilot";

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<StudioTab>("all");
  const [highContrast, setHighContrast] = useState(false);
  const [largeText, setLargeText] = useState(false);

  useEffect(() => {
    document.body.classList.toggle("high-contrast", highContrast);
  }, [highContrast]);

  useEffect(() => {
    document.body.classList.toggle("large-text", largeText);
  }, [largeText]);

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

  const tabs: { id: StudioTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: "all", label: "Full Studio", icon: LayoutGrid },
    { id: "sign", label: "ISL → Text", icon: Camera },
    { id: "translate", label: "Speech → ISL", icon: MessageSquareText },
    { id: "copilot", label: "AI Copilot", icon: Bot },
  ];

  return (
    <div className="min-h-screen">
      {/* Crisp Editorial Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#e4e1da] bg-[#f6f5f1]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
              <Hand className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <p className="text-[15px] font-bold tracking-tight text-stone-900">
                SignBridge AI
              </p>
              <p className="text-[11px] font-medium text-stone-500">
                Accessibility Studio
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/staff-approvals"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 transition hover:border-amber-600/40 hover:text-amber-800"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
              Approvals
            </Link>
            <Link
              href="/analytics"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 transition hover:border-blue-600/40 hover:text-blue-700"
            >
              <BarChart3 className="h-3.5 w-3.5 text-blue-700" />
              Analytics
            </Link>

            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-medium transition ${
                largeText
                  ? "border-stone-900 bg-stone-900 text-white"
                  : "border-[#e4e1da] bg-white text-stone-700 hover:bg-stone-100"
              }`}
              title="Toggle larger text"
            >
              <Type className="h-3.5 w-3.5" />
              A+
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-medium transition ${
                highContrast
                  ? "border-stone-900 bg-stone-900 text-white"
                  : "border-[#e4e1da] bg-white text-stone-700 hover:bg-stone-100"
              }`}
              title="Toggle high contrast"
            >
              <Contrast className="h-3.5 w-3.5" />
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold ${
                health
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : error
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
              role="status"
              title={health ? `${API_BASE_URL} · v${health.version}` : error ?? API_BASE_URL}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health ? "bg-emerald-600" : error ? "bg-rose-600" : "bg-amber-500 animate-pulse"
                }`}
              />
              {health ? "Connected" : error ? "Offline" : "Checking"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Clean Editorial Hero + Metrics Row */}
        <section className="animate-rise grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
              Indian Sign Language · Two-Way Copilot
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-stone-900 sm:text-5xl sm:leading-[1.08]">
              Clear, dignified communication for every public counter.
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
              Real-time local landmark recognition, SHAP reliability auditing,
              English/Hindi reverse gloss playback, grounded policy Q&amp;A, and
              human-approved service requests.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 lg:col-span-5">
            {[
              { label: "ONNX p50", value: "1.82 ms", icon: Activity },
              { label: "50Q Score", value: "93.3%", icon: ShieldCheck },
              { label: "Video Sent", value: "0 MB", icon: Camera },
            ].map((item) => (
              <div key={item.label} className="bento-card rounded-2xl p-4">
                <item.icon className="h-4 w-4 text-stone-400" />
                <p className="mt-2 font-mono text-lg font-bold text-stone-900">
                  {item.value}
                </p>
                <p className="text-[11px] font-medium text-stone-500">
                  {item.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Tactile Mode Switcher */}
        <div className="animate-rise animate-rise-1 mt-8 inline-flex flex-wrap gap-1.5 rounded-2xl border border-[#e4e1da] bg-[#efede7] p-1.5">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-white text-stone-900 shadow-sm"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <t.icon className={`h-3.5 w-3.5 ${active ? "text-blue-700" : "text-stone-400"}`} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Workspace Bento Grid */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {(tab === "all" || tab === "sign") && (
            <section
              className={`bento-card animate-rise animate-rise-1 rounded-3xl p-6 ${
                tab === "sign" ? "lg:col-span-12" : "lg:col-span-7"
              }`}
            >
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-stone-100 pb-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                    Direction A · Deaf User → Staff
                  </span>
                  <h2 className="text-xl font-bold text-stone-900">
                    Live Sign Capture
                  </h2>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-700">
                  Local MediaPipe + ONNX
                </span>
              </div>
              <WebcamSignCapture />
            </section>
          )}

          {(tab === "all" || tab === "translate") && (
            <section
              className={`bento-card animate-rise animate-rise-2 rounded-3xl p-6 ${
                tab === "translate" ? "lg:col-span-12" : "lg:col-span-5"
              }`}
            >
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-stone-100 pb-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    Direction B · Staff → Deaf User
                  </span>
                  <h2 className="text-xl font-bold text-stone-900">
                    Speech / Text → ISL
                  </h2>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                  EN / HI
                </span>
              </div>
              <TextToIslPanel />
            </section>
          )}

          {(tab === "all" || tab === "copilot") && (
            <section className="bento-card animate-rise animate-rise-3 rounded-3xl p-6 lg:col-span-12">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                    Multi-Agent Copilot · Hybrid GraphRAG
                  </span>
                  <h2 className="text-xl font-bold text-stone-900">
                    Verified Policy Q&amp;A &amp; Ticket Drafting
                  </h2>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
                  Human Approval Required
                </span>
              </div>
              <CopilotPanel />
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
