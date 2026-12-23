"use client";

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
  const pct = Math.round(confidence * 100);
  const isUncertain = reliability?.reliability_status === "uncertain";

  return (
    <div
      className={`rounded-xl border p-4 ${
        isUncertain
          ? "border-amber-500/40 bg-amber-950/20"
          : reliability
            ? "border-emerald-500/40 bg-emerald-950/20"
            : "border-slate-800 bg-slate-900/60"
      }`}
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-slate-400">
            Predicted Sign (BiLSTM / ONNX)
          </p>
          <p className="text-2xl font-bold text-white">{predictedSign || "—"}</p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            isUncertain
              ? "bg-amber-500/20 text-amber-300"
              : reliability
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-slate-800 text-slate-300"
          }`}
        >
          {reliability
            ? isUncertain
              ? "Reliability: Uncertain — Repeat Sign"
              : "Reliability: Verified Reliable"
            : "Awaiting landmarks"}
        </span>
      </div>

      {/* Model Softmax Confidence */}
      <div className="mt-4">
        <div className="flex justify-between text-xs text-slate-300">
          <span>Model Confidence (softmax)</span>
          <span className="font-mono">{pct}%</span>
        </div>
        <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-sky-400 transition-all duration-200"
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
      </div>

      {/* Separate SHAP Reliability Auditor Explanation */}
      {reliability && (
        <div className="mt-4 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              SHAP Reliability Auditor (separate model)
            </span>
            <span className="font-mono text-slate-400">
              Risk: {Math.round(reliability.unreliable_probability * 100)}%
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
            {reliability.explanation}
          </p>

          {reliability.top_factors.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {reliability.top_factors.map((f) => {
                const width = Math.min(100, Math.round(Math.abs(f.shap_impact) * 400));
                const increasesRisk = f.shap_impact >= 0;
                return (
                  <li key={f.feature} className="text-xs">
                    <div className="flex justify-between text-slate-400">
                      <span>{f.feature}</span>
                      <span className="font-mono">
                        val={f.value} | impact={f.shap_impact >= 0 ? "+" : ""}
                        {f.shap_impact}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded bg-slate-800">
                      <div
                        className={`h-full rounded ${
                          increasesRisk ? "bg-amber-400" : "bg-emerald-400"
                        }`}
                        style={{ width: `${width}%` }}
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
