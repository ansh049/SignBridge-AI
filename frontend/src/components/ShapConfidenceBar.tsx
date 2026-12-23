"use client";

import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ReliabilityAudit } from "@/lib/types";

interface ShapConfidenceBarProps {
  predictedSign: string;
  confidence: number;
  reliability: ReliabilityAudit | null;
}

export function ShapConfidenceBar({
  predictedSign,
  confidence,
  reliability,
}: ShapConfidenceBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(confidence * 100)));
  const isUncertain = reliability?.reliability_status === "uncertain";

  return (
    <div aria-live="polite" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Detected sign
          </p>
          <p
            key={predictedSign || "empty"}
            className="animate-pop mt-0.5 font-mono text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            {predictedSign || "—"}
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
            isUncertain
              ? "text-amber-700 dark:text-amber-400"
              : reliability
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {isUncertain ? (
            <AlertTriangle className="h-4 w-4" />
          ) : reliability ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <Info className="h-4 w-4" />
          )}
          <span>
            {reliability
              ? isUncertain
                ? "Uncertain — ask signer to repeat"
                : "Reliable reading"
              : "Awaiting camera or sample preview"}
          </span>
        </div>
      </div>

      {/* Compositor-only scaleX confidence bar */}
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-600 dark:text-slate-400">
            Recognition confidence
          </span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
            {pct}%
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            key={`conf-${predictedSign}-${pct}`}
            className={`animate-bar-grow h-full rounded-full ${
              isUncertain
                ? "bg-amber-500"
                : reliability
                  ? "bg-blue-700 dark:bg-blue-500"
                  : "bg-slate-300 dark:bg-slate-700"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {reliability && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Why the system gave this rating
            </span>
            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
              Uncertainty risk: {Math.round(reliability.unreliable_probability * 100)}%
            </span>
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {reliability.explanation}
          </p>

          {reliability.top_factors.length > 0 && (
            <ul className="space-y-2.5 pt-1">
              {reliability.top_factors.map((f, idx) => {
                const factorPct = Math.round(
                  Math.min(1, Math.max(0.08, Math.abs(f.shap_impact) * 3.2)) * 100
                );
                const increasesRisk = f.shap_impact >= 0;
                return (
                  <li key={f.feature} className="text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {f.feature}
                      </span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          increasesRisk
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-emerald-700 dark:text-emerald-400"
                        }`}
                      >
                        {increasesRisk ? "Raises risk" : "Improves clarity"} ·{" "}
                        {f.shap_impact >= 0 ? "+" : ""}
                        {f.shap_impact}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        key={`${predictedSign}-${f.feature}`}
                        className={`animate-bar-grow h-full rounded-full ${
                          increasesRisk ? "bg-amber-500" : "bg-emerald-600 dark:bg-emerald-500"
                        }`}
                        style={{
                          width: `${factorPct}%`,
                          animationDelay: `${idx * 70}ms`,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
