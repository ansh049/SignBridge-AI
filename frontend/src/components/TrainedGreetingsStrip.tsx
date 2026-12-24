"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";

const TRAINED_GREETINGS = [
  { id: "hello", label: "Hello", hindi: "नमस्ते", samples: 21, group: "Greeting" },
  { id: "how-are-you", label: "How are you", hindi: "आप कैसे हैं", samples: 21, group: "Question" },
  { id: "alright", label: "Alright", hindi: "ठीक है", samples: 21, group: "Response" },
  { id: "good-morning", label: "Good Morning", hindi: "सुप्रभात", samples: 21, group: "Greeting" },
  { id: "good-afternoon", label: "Good afternoon", hindi: "शुभ दोपहर", samples: 22, group: "Greeting" },
  { id: "good-evening", label: "Good evening", hindi: "शुभ संध्या", samples: 21, group: "Greeting" },
  { id: "good-night", label: "Good night", hindi: "शुभ रात्रि", samples: 21, group: "Farewell" },
  { id: "thank-you", label: "Thank you", hindi: "धन्यवाद", samples: 21, group: "Courtesy" },
  { id: "pleased", label: "Pleased", hindi: "प्रसन्न", samples: 21, group: "Courtesy" },
];

interface TrainedGreetingsStripProps {
  onSelectPhrase: () => void;
}

export function TrainedGreetingsStrip({ onSelectPhrase }: TrainedGreetingsStripProps) {
  const [selectedId, setSelectedId] = useState(TRAINED_GREETINGS[0].id);
  const selected =
    TRAINED_GREETINGS.find((g) => g.id === selectedId) ?? TRAINED_GREETINGS[0];

  return (
    <section
      aria-label="Trained INCLUDE-50 greeting vocabulary"
      className="pt-24"
    >
      <div className="grid items-stretch gap-8 lg:grid-cols-12">
        {/* Left: Editorial hands visual */}
        <div className="civic-panel relative min-h-[300px] overflow-hidden rounded-3xl lg:col-span-5">
          <img
            src="/images/isl_hands_studio.jpg"
            alt="Close-up studio photograph of hands performing a welcoming Indian Sign Language gesture against a deep pine-emerald wall."
            referrerPolicy="no-referrer"
            className="animate-ken-burns h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#091813]/90 via-[#091813]/30 to-transparent"
          />
          <div
            key={selected.id}
            className="animate-stage-enter absolute inset-x-0 bottom-0 p-7 text-white"
          >
            <p className="font-mono text-xs text-emerald-300 tabular-nums">
              {selected.group} · {selected.samples} INCLUDE-50 videos
            </p>
            <p className="mt-2 font-display text-3xl font-semibold leading-tight">
              {selected.label}
            </p>
            <p className="mt-1 text-base text-emerald-100/90">{selected.hindi}</p>
            <button
              type="button"
              onClick={onSelectPhrase}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#0b3d30] transition hover:bg-emerald-50 active:scale-[0.98]"
            >
              Open Speech to ISL
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Clean interactive vocabulary list */}
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            <p className="text-sm font-medium text-[#0b6b53] dark:text-emerald-400">
              Real trained model vocabulary
            </p>
            <h2
              className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#131a17] sm:text-[2.25rem] dark:text-white"
              style={{ textWrap: "balance" }}
            >
              Nine INCLUDE-50 greetings trained on GPU
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#4b5952] sm:text-base dark:text-[#98a8a0]">
              Our latest checkpoint trained on 190 real ISL videos across 9 everyday
              greetings with 92.86% test accuracy and 1.51 ms median ONNX inference.
              Select any sign to preview its Hindi meaning and launch the translator.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-x-8 border-t border-[var(--border)] sm:grid-cols-2 lg:grid-cols-3">
            {TRAINED_GREETINGS.map((item) => {
              const active = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`group flex flex-col items-start border-b py-4 text-left transition-all duration-150 ${
                    active
                      ? "border-[#0b6b53] dark:border-emerald-400"
                      : "border-[var(--border)] hover:border-[#0b6b53]/50"
                  }`}
                >
                  <span
                    className={`font-display text-lg font-medium transition-colors ${
                      active
                        ? "text-[#0b6b53] dark:text-emerald-400"
                        : "text-[#131a17] group-hover:text-[#0b6b53] dark:text-white dark:group-hover:text-emerald-400"
                    }`}
                  >
                    {item.label}
                  </span>
                  <span className="mt-0.5 text-xs text-[#4b5952] tabular-nums dark:text-[#98a8a0]">
                    {item.hindi} · {item.samples} clips
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
