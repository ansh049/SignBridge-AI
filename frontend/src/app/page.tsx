"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  LayoutGrid,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { CopilotPanel } from "@/components/CopilotPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { TextToIslPanel } from "@/components/TextToIslPanel";
import { WebcamSignCapture } from "@/components/WebcamSignCapture";
import { fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

type StudioTab = "all" | "sign" | "translate" | "copilot";

const WORKFLOW_STEPS: Array<{
  num: string;
  title: string;
  summary: string;
  target: StudioTab;
}> = [
  {
    num: "01",
    title: "Capture signs privately",
    summary: "Hand and posture landmarks stay in your browser — raw video never leaves the device.",
    target: "sign",
  },
  {
    num: "02",
    title: "Check confidence clearly",
    summary: "Reliability scoring flags uncertain gestures and suggests repeating before acting.",
    target: "sign",
  },
  {
    num: "03",
    title: "Translate staff replies",
    summary: "Turn English or Hindi speech and text into clear step-by-step ISL gloss sequences.",
    target: "translate",
  },
  {
    num: "04",
    title: "Verify policy & approve",
    summary: "Look up cited campus procedures and queue service requests for human staff review.",
    target: "copilot",
  },
];

const KEY_METRICS = [
  { value: "1.82 ms", label: "Median inference speed", detail: "CPU smoke benchmark" },
  { value: "0 MB", label: "Raw video uploaded", detail: "Landmarks extracted locally" },
  { value: "100%", label: "Policy lookup accuracy", detail: "50-question evaluation" },
  { value: "38 signs", label: "Starter ISL dictionary", detail: "English & Hindi mapped" },
];

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<StudioTab>("all");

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
          setError(err instanceof Error ? err.message : "Service unavailable");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const jumpToWorkspace = (nextTab: StudioTab) => {
    setTab(nextTab);
    const el = document.getElementById("workspace");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const tabs: { id: StudioTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: "all", label: "Full Studio", icon: LayoutGrid },
    { id: "sign", label: "Sign to Text", icon: Camera },
    { id: "translate", label: "Speech to ISL", icon: MessageSquareText },
    { id: "copilot", label: "Policy Copilot", icon: Bot },
  ];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-7xl px-5 pb-20 pt-10 sm:px-8 lg:pt-14">
        {/* Split Editorial Hero */}
        <section className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="animate-rise text-sm font-medium text-blue-700 dark:text-blue-400">
              Indian Sign Language · Two-way accessibility studio
            </p>
            <h1
              className="animate-rise animate-rise-1 mt-4 font-display text-4xl font-bold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.5rem] dark:text-white"
              style={{ textWrap: "balance" }}
            >
              Clear, dignified conversations at every public counter.
            </h1>
            <p className="animate-rise animate-rise-2 mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              Bridge Indian Sign Language, English, and Hindi in real time. Verify
              official policies with cited sources and prepare service requests for
              human staff approval.
            </p>

            <div className="animate-rise animate-rise-3 mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => jumpToWorkspace("all")}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition-all duration-150 hover:bg-blue-800 hover:shadow-lg hover:shadow-blue-700/20 active:scale-[0.98] whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Start Live Studio
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#how-it-works"
                className="inline-flex h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-200 dark:hover:bg-slate-800/80"
              >
                See how it works
              </a>
            </div>

            <div className="animate-rise animate-rise-4 mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Browser-only video processing
              </span>
              <span aria-hidden="true">·</span>
              <span>English &amp; Hindi support</span>
              <span aria-hidden="true">·</span>
              <span>Human-approved requests</span>
            </div>
          </div>

          <div className="animate-rise animate-rise-2 relative min-h-[300px] overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-800 via-blue-950 to-slate-900 sm:min-h-[380px] lg:col-span-6 lg:h-full dark:border-slate-800">
            <img
              src="/images/hero_isl_counter.jpg"
              alt="A university student and staff member communicating warmly in Indian Sign Language across a sunlit service counter."
              referrerPolicy="no-referrer"
              className="animate-ken-burns h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white">
              <p className="text-xs font-medium text-blue-200">
                Built for campus desks, banks &amp; hospitals
              </p>
              <p className="mt-1 font-display text-lg font-semibold leading-snug">
                Two-way sign translation paired with verified service guidance.
              </p>
            </div>
          </div>
        </section>

        {/* Full-Width Key Facts Strip */}
        <section
          aria-label="Key system figures"
          className="animate-rise animate-rise-3 mt-12 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
        >
          {KEY_METRICS.map((m) => (
            <div key={m.label} className="p-6">
              <p className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-3xl dark:text-white">
                {m.value}
              </p>
              <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">
                {m.label}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {m.detail}
              </p>
            </div>
          ))}
        </section>

        {/* Visual How-It-Works Flow */}
        <section id="how-it-works" className="scroll-mt-24 pt-20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-xl">
              <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
                How it works
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                Four clear steps from gesture to action
              </h2>
            </div>
            <Link
              href="/how-it-works"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 transition hover:underline whitespace-nowrap shrink-0 dark:text-blue-400"
            >
              Read full walkthrough
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((step, index) => (
              <button
                key={step.num}
                type="button"
                onClick={() => jumpToWorkspace(step.target)}
                className="studio-panel studio-panel-interactive group relative flex flex-col justify-between rounded-2xl p-6 text-left"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {step.num}
                    </span>
                    {index < WORKFLOW_STEPS.length - 1 && (
                      <ArrowRight
                        aria-hidden="true"
                        className="animate-flow-arrow hidden h-4 w-4 text-slate-400 transition-colors group-hover:text-blue-700 lg:block dark:text-slate-600 dark:group-hover:text-blue-400"
                      />
                    )}
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold text-slate-900 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {step.summary}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 transition-transform group-hover:translate-x-1 dark:text-blue-400">
                  Open tool
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Interactive Workspace */}
        <section id="workspace" className="scroll-mt-20 pt-20">
          <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 dark:border-slate-800">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
                  Interactive workspace
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Two-way translation &amp; policy assistant
                </h2>
              </div>
              <span
                role="status"
                className={`text-xs font-medium ${
                  health
                    ? "text-emerald-700 dark:text-emerald-400"
                    : error
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {health
                  ? "Built-in API connected"
                  : error
                    ? "Backend offline"
                    : "Connecting to service…"}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Interactive segmented filter tabs */}
              <div
                role="tablist"
                aria-label="Workspace view"
                className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-800 dark:bg-slate-900"
              >
                {tabs.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setTab(t.id)}
                      className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      }`}
                    >
                      <t.icon
                        className={`h-3.5 w-3.5 ${
                          active ? "text-blue-700 dark:text-blue-400" : "text-slate-400"
                        }`}
                      />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <AccessibilityControls />
            </div>
          </div>

          <div className="mt-8 grid items-start gap-6 lg:grid-cols-12">
            {(tab === "all" || tab === "sign") && (
              <section
                key={`sign-${tab}`}
                className={`studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 ${
                  tab === "sign" ? "lg:col-span-12" : "lg:col-span-7"
                }`}
              >
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                      Visitor to staff · Local landmark detection
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      Live Sign Capture
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No raw video leaves your browser
                  </p>
                </div>
                <WebcamSignCapture />
              </section>
            )}

            {(tab === "all" || tab === "translate") && (
              <section
                key={`translate-${tab}`}
                className={`studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 ${
                  tab === "translate" ? "lg:col-span-12" : "lg:col-span-5"
                }`}
              >
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      Staff to visitor · English &amp; Hindi
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      Speech or Text to ISL
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Voice or typed input
                  </p>
                </div>
                <TextToIslPanel />
              </section>
            )}

            {(tab === "all" || tab === "copilot") && (
              <section
                key={`copilot-${tab}`}
                className="studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 lg:col-span-12"
              >
                <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      Verified policy lookup · Human review required
                    </p>
                    <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      Policy Copilot &amp; Request Drafting
                    </h3>
                  </div>
                  <Link
                    href="/staff-approvals"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 transition hover:underline dark:text-amber-400"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Open approval queue
                  </Link>
                </div>
                <CopilotPanel />
              </section>
            )}
          </div>
        </section>

        {/* Quiet Editorial Footer */}
        <footer className="mt-20 flex flex-col items-start justify-between gap-6 border-t border-slate-200 pt-8 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
          <div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              SignBridge AI
            </p>
            <p className="mt-1 max-w-md leading-relaxed">
              Assistive baseline ISL communication studio. Sample policies and smoke
              benchmarks are shown transparently for evaluation.
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-6 font-medium">
            <a href="#workspace" className="transition hover:text-slate-900 dark:hover:text-white">
              Studio
            </a>
            <Link href="/staff-approvals" className="transition hover:text-slate-900 dark:hover:text-white">
              Approvals
            </Link>
            <Link href="/analytics" className="transition hover:text-slate-900 dark:hover:text-white">
              Analytics
            </Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
