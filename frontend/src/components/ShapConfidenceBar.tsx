"use client";

import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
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
      className={`rounded-2xl border p-4 transition-colors ${
        isUncertain
          ? "border-amber-300 bg-amber-50/70"
          : reliability
            ? "border-emerald-300 bg-emerald-50/60"
            : "border-stone-200 bg-stone-50"
      }`}
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Predicted Sign · BiLSTM / ONNX
          </p>
          <p className="mt-0.5 font-mono text-2xl font-extrabold text-stone-900">
            {predictedSign || "—"}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            isUncertain
              ? "border-amber-300 bg-amber-100 text-amber-900"
              : reliability
                ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                : "border-stone-200 bg-white text-stone-600"
          }`}
        >
          {isUncertain ? (
            <AlertTriangle className="h-3.5 w-3.5" />
          ) : reliability ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          {reliability
            ? isUncertain
              ? "Uncertain — Repeat Sign"
              : "Reliable Prediction"
            : "Awaiting landmarks"}
        </span>
      </div>

      <div className="mt-4">
        <div className="flex justify-between text-xs text-stone-600">
          <span>Model Confidence (softmax)</span>
          <span className="font-mono font-bold text-blue-700">{pct}%</span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className="h-full rounded-full bg-blue-700 transition-all duration-300"
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
      </div>

      {reliability && (
        <div className="mt-4 border-t border-stone-200 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-800">
              SHAP Reliability Auditor (separate model)
            </span>
            <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700 ring-1 ring-stone-200">
              Risk: {Math.round(reliability.unreliable_probability * 100)}%
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            {reliability.explanation}
          </p>
          {reliability.top_factors.length > 0 && (
            <ul className="mt-3 space-y-2">
              {reliability.top_factors.map((f) => {
                const width = Math.min(100, Math.round(Math.abs(f.shap_impact) * 400));
                const increasesRisk = f.shap_impact >= 0;
                return (
                  <li key={f.feature} className="text-xs">
                    <div className="flex justify-between text-stone-600">
                      <span className="font-medium text-stone-800">{f.feature}</span>
                      <span className="font-mono text-[11px]">
                        val={f.value} | impact={f.shap_impact >= 0 ? "+" : ""}
                        {f.shap_impact}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                      <div
                        className={`h-full rounded-full ${increasesRisk ? "bg-amber-600" : "bg-emerald-600"}`}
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
