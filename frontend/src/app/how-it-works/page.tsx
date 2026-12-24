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
      "MediaPipe extracts compact 220-D hand and upper-body landmark coordinates directly inside the browser frame by frame.",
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
      "A safe JSON reliability auditor checks hand visibility, occlusion, motion stability, and top-2 probability margin.",
    outcome:
      "If a gesture looks ambiguous, the screen politely asks the signer to repeat it before any action is prepared.",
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
      "ISL is a rich natural language with regional variation. Gloss output and 9-class INCLUDE-50 metrics are labeled clearly.",
  },
];

export default function HowItWorksPage() {
  const [activeId, setActiveId] = useState(WALKTHROUGH[0].id);
  const current = WALKTHROUGH.find((s) => s.id === activeId) ?? WALKTHROUGH[0];

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-7">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
              System walkthrough
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[#131a17] sm:text-5xl dark:text-white">
              How SignBridge AI works
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#4b5952] sm:text-base dark:text-[#98a8a0]">
              A clear guide to how local sign capture, reliability auditing, two-way English
              and Hindi translation, and human-approved requests work together safely.
            </p>
          </div>
          <AccessibilityControls />
        </div>

        {/* Animated Two-Way Flow Diagram */}
        <section
          aria-label="Two-way flow diagram"
          className="civic-panel animate-rise mt-8 rounded-3xl p-6 sm:p-9"
        >
          <p className="text-xs font-semibold text-[#4b5952] dark:text-[#98a8a0]">
            Two-way communication flow at a glance
          </p>
          <div className="mt-6 grid items-center gap-4 md:grid-cols-7">
            <div className="rounded-2xl bg-[#e4f1ec] p-5 text-center md:col-span-2 dark:bg-[#102a21]">
              <p className="text-xs font-semibold text-[#0b6b53] dark:text-emerald-300">
                Visitor
              </p>
              <p className="mt-1.5 font-display text-lg font-semibold text-[#131a17] dark:text-white">
                Indian Sign Language
              </p>
              <p className="mt-1 text-xs text-[#4b5952] dark:text-[#98a8a0]">
                220-D browser landmarks
              </p>
            </div>

            <div className="relative flex items-center justify-center">
              <span className="hidden h-px w-full overflow-hidden bg-[var(--border)] md:block">
                <span
                  aria-hidden="true"
                  className="animate-signal-travel block h-full w-1/2 bg-gradient-to-r from-transparent via-[#0b6b53] to-transparent dark:via-emerald-400"
                />
              </span>
              <ArrowRight className="animate-flow-arrow h-5 w-5 rotate-90 text-[#0b6b53] md:hidden dark:text-emerald-400" />
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5 text-center md:col-span-1">
              <p className="text-xs font-semibold text-[#4b5952] dark:text-[#98a8a0]">
                Check
              </p>
              <p className="mt-1.5 font-display text-base font-semibold text-[#131a17] dark:text-white">
                Audit + SOP
              </p>
            </div>

            <div className="relative flex items-center justify-center">
              <span className="hidden h-px w-full overflow-hidden bg-[var(--border)] md:block">
                <span
                  aria-hidden="true"
                  className="animate-signal-travel block h-full w-1/2 bg-gradient-to-r from-transparent via-[#0b6b53] to-transparent dark:via-emerald-400"
                />
              </span>
              <ArrowRight className="animate-flow-arrow h-5 w-5 rotate-90 text-[#0b6b53] md:hidden dark:text-emerald-400" />
            </div>

            <div className="rounded-2xl bg-[#f7efe3] p-5 text-center md:col-span-2 dark:bg-[#2a2114]">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Counter Staff
              </p>
              <p className="mt-1.5 font-display text-lg font-semibold text-[#131a17] dark:text-white">
                EN / HI &amp; Approval
              </p>
              <p className="mt-1 text-xs text-[#5d4a30] dark:text-amber-200/80">
                Replies &amp; reviews drafts
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Step Explorer */}
        <section className="mt-12 grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <p className="mb-3 text-xs font-semibold text-[#4b5952] dark:text-[#98a8a0]">
              Select a stage to inspect
            </p>
            {WALKTHROUGH.map((step) => {
              const active = step.id === activeId;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveId(step.id)}
                  className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-all duration-150 ${
                    active
                      ? "border-[#0b6b53] bg-[#0b6b53] text-white shadow-sm dark:border-emerald-400 dark:bg-emerald-500 dark:text-[#06241b]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[#131a17] hover:border-[#0b6b53]/40 dark:text-white"
                  }`}
                >
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      active
                        ? "text-emerald-100 dark:text-[#06241b]"
                        : "text-[#0b6b53] dark:text-emerald-400"
                    }`}
                  >
                    {step.num}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p
                      className={`mt-0.5 text-xs ${
                        active
                          ? "text-emerald-100/90 dark:text-[#06241b]/80"
                          : "text-[#4b5952] dark:text-[#98a8a0]"
                      }`}
                    >
                      {step.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            key={current.id}
            className="civic-panel animate-stage-enter flex flex-col justify-between rounded-3xl p-7 sm:p-9 lg:col-span-8"
          >
            <div>
              <div className="flex items-center gap-4">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#e4f1ec] text-[#0b6b53] dark:bg-[#102a21] dark:text-emerald-400">
                  <current.icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-mono text-xs font-semibold text-[#0b6b53] tabular-nums dark:text-emerald-400">
                    Stage {current.num} of 04
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-[#131a17] sm:text-3xl dark:text-white">
                    {current.title}
                  </h2>
                </div>
              </div>

              <div className="mt-7 grid gap-6 border-t border-[var(--border)] pt-6 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold text-[#131a17] dark:text-white">
                    What the user does
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[#4b5952] dark:text-[#b2c1ba]">
                    {current.userAction}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#131a17] dark:text-white">
                    What runs safely
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[#4b5952] dark:text-[#b2c1ba]">
                    {current.systemStep}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#131a17] dark:text-white">
                    Result you see
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[#4b5952] dark:text-[#b2c1ba]">
                    {current.outcome}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0b6b53] dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Included in the interactive Studio
              </span>
              <Link
                href={current.ctaHref}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0b6b53] px-5 text-xs font-semibold text-white transition hover:bg-[#08523f] whitespace-nowrap shrink-0 dark:bg-emerald-500 dark:text-[#06241b] dark:hover:bg-emerald-400"
              >
                {current.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* Privacy & Safety Guarantees */}
        <section className="mt-20 border-t border-[var(--border)] pt-14">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
              Safety by design
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[#131a17] dark:text-white">
              Clear guardrails users can trust
            </h2>
          </div>

          <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {GUARANTEES.map((g) => (
              <article
                key={g.title}
                className="border-t border-[var(--border)] pt-6"
              >
                <g.icon className="h-5 w-5 text-[#0b6b53] dark:text-emerald-400" />
                <h3 className="mt-3 text-base font-semibold text-[#131a17] dark:text-white">
                  {g.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4b5952] dark:text-[#98a8a0]">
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
