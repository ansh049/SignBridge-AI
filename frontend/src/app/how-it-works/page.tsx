"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Lock,
  MessageSquareText,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { SiteHeader } from "@/components/SiteHeader";

const WALKTHROUGH = [
  {
    id: "capture",
    num: "01",
    title: "Capture signs on-device",
    subtitle: "Privacy starts before anything is sent",
    icon: Camera,
    userAction:
      "The visitor faces the counter webcam and signs naturally. Nothing is recorded or uploaded as video.",
    systemStep:
      "MediaPipe extracts compact hand and posture landmark coordinates directly inside the browser frame by frame.",
    outcome:
      "Only lightweight JSON coordinates leave the device — 0 MB of raw video is ever transmitted or stored.",
    ctaLabel: "Try Live Sign Capture",
    ctaHref: "/#workspace",
  },
  {
    id: "audit",
    num: "02",
    title: "Audit confidence clearly",
    subtitle: "Never silently accept an unclear sign",
    icon: ShieldCheck,
    userAction:
      "Staff view the predicted sign alongside an easy-to-read certainty score and plain-language reasoning.",
    systemStep:
      "A separate reliability auditor checks hand visibility, occlusion, motion stability, and prediction margin.",
    outcome:
      "If a gesture looks ambiguous, the screen clearly asks the signer to repeat it before any action is prepared.",
    ctaLabel: "Preview Reliability Audit",
    ctaHref: "/#workspace",
  },
  {
    id: "translate",
    num: "03",
    title: "Reply in English or Hindi",
    subtitle: "Two-way communication at counter speed",
    icon: MessageSquareText,
    userAction:
      "The staff member speaks into the mic or types a short reply in English or Hindi (Devanagari script).",
    systemStep:
      "Deterministic SOV gloss rules map words to the starter ISL dictionary, synonyms, or letter-by-letter fingerspelling.",
    outcome:
      "An animated playback stage displays each sign step clearly with pause, replay, timeline jump, and speed controls.",
    ctaLabel: "Try Speech to ISL",
    ctaHref: "/#workspace",
  },
  {
    id: "approve",
    num: "04",
    title: "Verify policy & approve",
    subtitle: "Human oversight on every official request",
    icon: FileCheck2,
    userAction:
      "The copilot checks campus SOP rules and documents, then prepares a structured draft if a service is requested.",
    systemStep:
      "If no verified policy matches, the copilot refuses to guess. Matched requests enter the queue as pending review.",
    outcome:
      "Authorized staff inspect attached citations, add notes, and approve or reject with a timestamped audit log.",
    ctaLabel: "Open Staff Approvals",
    ctaHref: "/staff-approvals",
  },
];

const GUARANTEES = [
  {
    icon: EyeOff,
    title: "No raw video leaves the browser",
    description:
      "Webcam frames stay strictly in local memory. Only normalized skeletal coordinates are used for recognition.",
  },
  {
    icon: Scale,
    title: "Grounded answers or honest refusal",
    description:
      "Every policy response cites ontology rules or SOP sections. Out-of-scope questions are refused instead of fabricated.",
  },
  {
    icon: Lock,
    title: "No autonomous official actions",
    description:
      "Request drafts always pause in pending review until an authorized staff officer records an explicit decision.",
  },
  {
    icon: ArrowLeftRight,
    title: "Transparent baseline limits",
    description:
      "ISL is a rich natural language with regional variation. Gloss output and smoke benchmarks are labeled clearly.",
  },
];

export default function HowItWorksPage() {
  const [activeId, setActiveId] = useState(WALKTHROUGH[0].id);
  const current = WALKTHROUGH.find((s) => s.id === activeId) ?? WALKTHROUGH[0];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              System walkthrough
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
              How SignBridge AI works
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
              A step-by-step look at how live sign capture, reliability checking, two-way English
              and Hindi translation, and human-approved requests fit together safely.
            </p>
          </div>
          <AccessibilityControls />
        </div>

        {/* Visual End-to-End Architecture Flow Diagram */}
        <section
          aria-label="Two-way flow diagram"
          className="studio-panel animate-rise mt-8 rounded-2xl p-6 sm:p-8"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Two-way communication flow at a glance
          </p>
          <div className="mt-5 grid items-center gap-3 md:grid-cols-7">
            <div className="rounded-xl bg-blue-50 p-4 text-center md:col-span-2 dark:bg-blue-950/50">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                Visitor
              </p>
              <p className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                Indian Sign Language
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Local camera landmarks
              </p>
            </div>

            <div className="flex items-center justify-center text-slate-400 dark:text-slate-500">
              <ArrowRight className="animate-flow-arrow h-5 w-5 rotate-90 md:rotate-0" />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center md:col-span-1 dark:border-slate-700 dark:bg-slate-800/70">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Engine
              </p>
              <p className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                Audit + Policy
              </p>
            </div>

            <div className="flex items-center justify-center text-slate-400 dark:text-slate-500">
              <ArrowRight className="animate-flow-arrow h-5 w-5 rotate-90 md:rotate-0" />
            </div>

            <div className="rounded-xl bg-teal-50 p-4 text-center md:col-span-2 dark:bg-teal-950/50">
              <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
                Counter Staff
              </p>
              <p className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                EN / HI &amp; Approval
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Replies &amp; reviews drafts
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Step Explorer */}
        <section className="mt-12 grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <p className="mb-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Select a stage to inspect
            </p>
            {WALKTHROUGH.map((step) => {
              const active = step.id === activeId;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveId(step.id)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-all duration-150 ${
                    active
                      ? "border-blue-700 bg-white shadow-sm dark:border-blue-500 dark:bg-slate-900"
                      : "border-transparent bg-slate-100/70 hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900"
                  }`}
                >
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      active
                        ? "text-blue-700 dark:text-blue-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {step.num}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {step.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            key={current.id}
            className="studio-panel animate-slide-card flex flex-col justify-between rounded-2xl p-6 sm:p-8 lg:col-span-8"
          >
            <div>
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                  <current.icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                    Stage {current.num} of 04
                  </p>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    {current.title}
                  </h2>
                </div>
              </div>

              <div className="mt-6 grid gap-5 border-t border-slate-100 pt-6 sm:grid-cols-3 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    What the user does
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {current.userAction}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    What runs safely
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {current.systemStep}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Result you see
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {current.outcome}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Built into the interactive Studio
              </span>
              <Link
                href={current.ctaHref}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-xs font-semibold text-white transition hover:bg-blue-800 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {current.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Privacy & Safety Guarantees */}
        <section className="mt-16 border-t border-slate-200 pt-12 dark:border-slate-800">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Safety by design
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              Clear guardrails users can trust
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {GUARANTEES.map((g) => (
              <article key={g.title} className="studio-panel rounded-2xl p-6">
                <g.icon className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                <h3 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
                  {g.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {g.description}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
