"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  EyeOff,
  LayoutGrid,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { CopilotPanel } from "@/components/CopilotPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { TextToIslPanel } from "@/components/TextToIslPanel";
import { TrainedGreetingsStrip } from "@/components/TrainedGreetingsStrip";
import { WebcamSignCapture } from "@/components/WebcamSignCapture";
import { fetchHealth } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

type StudioTab = "all" | "sign" | "translate" | "copilot";

const REAL_BENCHMARKS = [
  {
    value: "92.86%",
    label: "Test Top-1 accuracy",
    detail: "9 INCLUDE-50 greetings · 28 test clips",
  },
  {
    value: "1.51 ms",
    label: "Mean ONNX speed",
    detail: "2.38e-6 parity diff · 2.7 MB model",
  },
  {
    value: "0 MB",
    label: "Raw video uploaded",
    detail: "Landmarks stay in your browser",
  },
  {
    value: "100%",
    label: "Policy eval score",
    detail: "50-question grounded benchmark",
  },
];

const JOURNEY_STEPS: Array<{
  num: string;
  title: string;
  who: string;
  what: string;
  safety: string;
  target: StudioTab;
}> = [
  {
    num: "01",
    title: "Visitor signs privately",
    who: "Visitor at counter",
    what: "MediaPipe reads hand and upper-body pose coordinates right inside the browser tab.",
    safety: "Zero video frames are saved or sent over the network.",
    target: "sign",
  },
  {
    num: "02",
    title: "Confidence is audited",
    who: "Built-in reliability check",
    what: "A JSON tree auditor inspects hand visibility, motion stability, and top-2 probability margin.",
    safety: "Low-certainty signs prompt a polite repeat before any action.",
    target: "sign",
  },
  {
    num: "03",
    title: "Staff replies in ISL",
    who: "Counter staff member",
    what: "Spoken or typed English and Hindi sentences convert into clear step-by-step ISL gloss sequences.",
    safety: "Includes pause, replay, timeline jump, and speed controls.",
    target: "translate",
  },
  {
    num: "04",
    title: "Policy verified & approved",
    who: "Authorized officer",
    what: "Grounded SOP lookup answers with exact citations and drafts requests for human review.",
    safety: "Nothing official executes until staff sign in and approve.",
    target: "copilot",
  },
];

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<StudioTab>("sign");
  const [activeJourney, setActiveJourney] = useState(0);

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

  // Gentle auto-advance on the 4-step journey visualizer until user interacts
  const [pausedJourney, setPausedJourney] = useState(false);
  useEffect(() => {
    if (pausedJourney) return;
    const timer = window.setInterval(() => {
      setActiveJourney((prev) => (prev + 1) % JOURNEY_STEPS.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [pausedJourney]);

  const jumpToWorkspace = (nextTab: StudioTab) => {
    setTab(nextTab);
    const el = document.getElementById("workspace");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const tabs: {
    id: StudioTab;
    label: string;
    subtitle: string;
    icon: typeof LayoutGrid;
  }[] = [
    { id: "sign", label: "Visitor Signs", subtitle: "Camera → Text", icon: Camera },
    { id: "translate", label: "Staff Replies", subtitle: "Voice/Text → ISL", icon: MessageSquareText },
    { id: "copilot", label: "Policy & Drafts", subtitle: "Verified SOP Q&A", icon: Bot },
    { id: "all", label: "View All", subtitle: "Full counter view", icon: LayoutGrid },
  ];

  const journey = JOURNEY_STEPS[activeJourney];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-7xl px-5 pb-24 pt-10 sm:px-8 lg:pt-14">
        {/* Editorial Hero */}
        <section className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="animate-rise text-sm font-semibold text-[#0b6b53] dark:text-emerald-400">
              Indian Sign Language · Public-counter studio
            </p>
            <h1
              className="animate-rise animate-rise-1 mt-4 font-display text-4xl font-semibold leading-[1.06] tracking-tight text-[#131a17] sm:text-5xl lg:text-[3.75rem] dark:text-white"
              style={{ textWrap: "balance" }}
            >
              Every conversation understood with dignity.
            </h1>
            <p className="animate-rise animate-rise-2 mt-5 max-w-xl text-base leading-relaxed text-[#4b5952] sm:text-lg dark:text-[#98a8a0]">
              Translate Indian Sign Language, English, and Hindi face-to-face. Check
              recognition certainty clearly, answer policy questions with citations, and
              keep human staff in charge of every request.
            </p>

            <div className="animate-rise animate-rise-3 mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => jumpToWorkspace("sign")}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#0b6b53] px-6 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#08523f] hover:shadow-lg hover:shadow-[#0b6b53]/20 active:scale-[0.98] whitespace-nowrap shrink-0 dark:bg-emerald-500 dark:text-[#06241b] dark:hover:bg-emerald-400"
              >
                Open Live Studio
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#journey"
                className="inline-flex h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-[#131a17] transition hover:bg-[var(--surface-subtle)] whitespace-nowrap shrink-0 dark:text-white"
              >
                How it works
              </a>
            </div>

            <div className="animate-rise animate-rise-4 mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-[#4b5952] dark:text-[#98a8a0]">
              <span className="inline-flex items-center gap-1.5">
                <EyeOff className="h-3.5 w-3.5 text-[#0b6b53] dark:text-emerald-400" />
                Browser-only video
              </span>
              <span aria-hidden="true">·</span>
              <span>English &amp; Hindi</span>
              <span aria-hidden="true">·</span>
              <span>Staff-reviewed requests</span>
            </div>
          </div>

          <div className="animate-rise animate-rise-2 relative min-h-[320px] overflow-hidden rounded-3xl border border-[var(--border)] bg-[#0f241d] sm:min-h-[420px] lg:col-span-6 lg:h-full">
            <img
              src="/images/civic_kiosk_hero.jpg"
              alt="A deaf student and university staff member communicating warmly in Indian Sign Language across a sunlit service counter."
              referrerPolicy="no-referrer"
              className="animate-ken-burns h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#081712]/88 via-[#081712]/20 to-transparent"
            />
            {/* Floating minimal two-way bridge explainer inside hero frame */}
            <div className="animate-float-gentle absolute inset-x-5 bottom-5 rounded-2xl border border-white/15 bg-[#0c1f18]/80 p-5 text-white backdrop-blur-md sm:inset-x-6 sm:bottom-6">
              <div className="flex items-center justify-between gap-4 text-xs font-medium text-emerald-200">
                <span>Visitor signs ISL</span>
                <span className="relative h-px flex-1 overflow-hidden bg-white/20">
                  <span
                    aria-hidden="true"
                    className="animate-signal-travel absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-300 to-transparent"
                  />
                </span>
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span className="relative h-px flex-1 overflow-hidden bg-white/20">
                  <span
                    aria-hidden="true"
                    className="animate-signal-travel absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-300 to-transparent"
                  />
                </span>
                <span>Staff replies EN/HI</span>
              </div>
              <p className="mt-2.5 text-sm leading-snug text-white/95">
                Designed for campus help desks, hospitals, banks, and civic counters.
              </p>
            </div>
          </div>
        </section>

        {/* Full-Width Real Benchmarks Strip */}
        <section
          aria-label="Measured model and safety figures"
          className="animate-rise animate-rise-3 civic-panel mt-12 grid grid-cols-2 divide-y divide-[var(--border)] rounded-2xl sm:grid-cols-4 sm:divide-x sm:divide-y-0"
        >
          {REAL_BENCHMARKS.map((m) => (
            <div key={m.label} className="p-6 sm:p-7">
              <p className="font-mono text-2xl font-semibold tracking-tight text-[#131a17] tabular-nums sm:text-3xl dark:text-white">
                {m.value}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-[#131a17] dark:text-[#e6ece9]">
                {m.label}
              </p>
              <p className="mt-0.5 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                {m.detail}
              </p>
            </div>
          ))}
        </section>

        {/* Interactive Animated 4-Step Journey */}
        <section id="journey" className="scroll-mt-24 pt-24">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-xl">
              <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
                Understand the flow in seconds
              </p>
              <h2
                className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#131a17] sm:text-[2.25rem] dark:text-white"
                style={{ textWrap: "balance" }}
              >
                From hand gesture to approved action
              </h2>
            </div>
            <Link
              href="/how-it-works"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0b6b53] transition hover:underline whitespace-nowrap shrink-0 dark:text-emerald-400"
            >
              Read full guide
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div
            className="civic-panel mt-8 grid overflow-hidden rounded-3xl lg:grid-cols-12"
            onMouseEnter={() => setPausedJourney(true)}
            onMouseLeave={() => setPausedJourney(false)}
          >
            {/* Left step selector */}
            <div className="divide-y divide-[var(--border)] border-b border-[var(--border)] lg:col-span-5 lg:border-b-0 lg:border-r">
              {JOURNEY_STEPS.map((step, idx) => {
                const active = idx === activeJourney;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={() => {
                      setPausedJourney(true);
                      setActiveJourney(idx);
                    }}
                    className={`flex w-full items-start gap-4 px-6 py-5 text-left transition-colors ${
                      active
                        ? "bg-[#e4f1ec]/70 dark:bg-[#102a21]"
                        : "hover:bg-[var(--surface-subtle)]/70"
                    }`}
                  >
                    <span
                      className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                        active
                          ? "text-[#0b6b53] dark:text-emerald-400"
                          : "text-[#4b5952] dark:text-[#98a8a0]"
                      }`}
                    >
                      {step.num}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          active
                            ? "text-[#0b6b53] dark:text-emerald-400"
                            : "text-[#131a17] dark:text-white"
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                        {step.who}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right animated explanation stage */}
            <div
              key={journey.num}
              className="animate-stage-enter flex flex-col justify-between p-7 sm:p-10 lg:col-span-7"
            >
              <div>
                <p className="font-mono text-xs font-medium text-[#0b6b53] tabular-nums dark:text-emerald-400">
                  Step {journey.num} of 04 · {journey.who}
                </p>
                <h3 className="mt-3 font-display text-2xl font-semibold text-[#131a17] sm:text-3xl dark:text-white">
                  {journey.title}
                </h3>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#4b5952] dark:text-[#b2c1ba]">
                  {journey.what}
                </p>

                <div className="mt-6 flex items-start gap-3 border-t border-[var(--border)] pt-5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0b6b53] dark:text-emerald-400" />
                  <p className="text-sm text-[#131a17] dark:text-[#e6ece9]">
                    <span className="font-semibold">Built-in safeguard: </span>
                    {journey.safety}
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                {/* Progress bar */}
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {JOURNEY_STEPS.map((s, idx) => (
                    <span
                      key={s.num}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === activeJourney
                          ? "w-8 bg-[#0b6b53] dark:bg-emerald-400"
                          : "w-2 bg-[var(--border)]"
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => jumpToWorkspace(journey.target)}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0b6b53] px-4 text-xs font-semibold text-white transition hover:bg-[#08523f] active:scale-[0.98] dark:bg-emerald-500 dark:text-[#06241b] dark:hover:bg-emerald-400"
                >
                  Try this tool
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Guided Workspace */}
        <section id="workspace" className="scroll-mt-20 pt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
                Interactive counter workspace
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#131a17] sm:text-[2.25rem] dark:text-white">
                Choose who is speaking
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span
                role="status"
                className={`text-xs font-medium ${
                  health
                    ? "text-[#0b6b53] dark:text-emerald-400"
                    : error
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-[#4b5952] dark:text-[#98a8a0]"
                }`}
              >
                {health
                  ? "Service connected"
                  : error
                    ? "Backend offline"
                    : "Connecting…"}
              </span>
              <AccessibilityControls />
            </div>
          </div>

          {/* Clear 4-way role switcher */}
          <div
            role="tablist"
            aria-label="Workspace mode"
            className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4"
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
                  className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-150 ${
                    active
                      ? "border-[#0b6b53] bg-[#0b6b53] text-white shadow-md shadow-[#0b6b53]/15 dark:border-emerald-400 dark:bg-emerald-500 dark:text-[#06241b]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[#131a17] hover:border-[#0b6b53]/40 dark:text-white"
                  }`}
                >
                  <t.icon
                    className={`h-5 w-5 shrink-0 ${
                      active
                        ? "text-white dark:text-[#06241b]"
                        : "text-[#0b6b53] dark:text-emerald-400"
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{t.label}</span>
                    <span
                      className={`block truncate text-xs ${
                        active
                          ? "text-emerald-100 dark:text-[#06241b]/80"
                          : "text-[#4b5952] dark:text-[#98a8a0]"
                      }`}
                    >
                      {t.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
            {(tab === "all" || tab === "sign") && (
              <section
                key={`sign-${tab}`}
                className={`civic-panel animate-stage-enter rounded-3xl p-6 sm:p-8 ${
                  tab === "sign" ? "lg:col-span-12" : "lg:col-span-7"
                }`}
              >
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#0b6b53] dark:text-emerald-400">
                      Visitor to staff · On-device tracking
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold text-[#131a17] dark:text-white">
                      Live Sign Capture
                    </h3>
                  </div>
                  <p className="text-xs text-[#4b5952] dark:text-[#98a8a0]">
                    No raw video leaves your browser
                  </p>
                </div>
                <WebcamSignCapture />
              </section>
            )}

            {(tab === "all" || tab === "translate") && (
              <section
                key={`translate-${tab}`}
                className={`civic-panel animate-stage-enter rounded-3xl p-6 sm:p-8 ${
                  tab === "translate" ? "lg:col-span-12" : "lg:col-span-5"
                }`}
              >
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#0b6b53] dark:text-emerald-400">
                      Staff to visitor · English &amp; Hindi
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold text-[#131a17] dark:text-white">
                      Speech or Text to ISL
                    </h3>
                  </div>
                  <p className="text-xs text-[#4b5952] dark:text-[#98a8a0]">
                    Speak or type replies
                  </p>
                </div>
                <TextToIslPanel />
              </section>
            )}

            {(tab === "all" || tab === "copilot") && (
              <section
                key={`copilot-${tab}`}
                className="civic-panel animate-stage-enter rounded-3xl p-6 sm:p-8 lg:col-span-12"
              >
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Verified policy lookup · Human review required
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-semibold text-[#131a17] dark:text-white">
                      Policy Copilot &amp; Request Drafting
                    </h3>
                  </div>
                  <Link
                    href="/staff-approvals"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0b6b53] transition hover:underline dark:text-emerald-400"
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

        {/* Real Trained INCLUDE-50 Greetings Showcase */}
        <TrainedGreetingsStrip onSelectPhrase={() => jumpToWorkspace("translate")} />

        {/* Quiet Editorial Footer */}
        <footer className="mt-24 flex flex-col items-start justify-between gap-6 border-t border-[var(--border)] pt-8 text-xs text-[#4b5952] sm:flex-row sm:items-center dark:text-[#98a8a0]">
          <div>
            <p className="font-display text-base font-semibold text-[#131a17] dark:text-white">
              SignBridge AI
            </p>
            <p className="mt-1 max-w-md leading-relaxed">
              Privacy-first Indian Sign Language communication studio. INCLUDE-50 9-class
              greeting benchmarks and policy evaluations are reported transparently.
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-7 font-medium">
            <a href="#workspace" className="transition hover:text-[#131a17] dark:hover:text-white">
              Studio
            </a>
            <Link href="/how-it-works" className="transition hover:text-[#131a17] dark:hover:text-white">
              How It Works
            </Link>
            <Link href="/staff-approvals" className="transition hover:text-[#131a17] dark:hover:text-white">
              Approvals
            </Link>
            <Link href="/analytics" className="transition hover:text-[#131a17] dark:hover:text-white">
              Analytics
            </Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
