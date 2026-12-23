"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ArrowLeft, CheckCircle2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { decideDraft, fetchDrafts } from "@/lib/api";
import type { HitlDraft } from "@/lib/types";

export default function StaffApprovalsPage() {
  const [staffId, setStaffId] = useState("OFF-101");
  const [staffRole, setStaffRole] = useState("officer");
  const [drafts, setDrafts] = useState<HitlDraft[]>([]);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDrafts(staffId, staffRole);
      setDrafts(data);
      setLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load drafts.");
    } finally {
      setLoading(false);
    }
  }, [staffId, staffRole]);

  const handleDecision = async (draftId: string, action: "approve" | "reject") => {
    setError(null);
    try {
      await decideDraft(draftId, action, staffId, staffRole, { comment });
      setComment("");
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decision failed.");
    }
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-[#e4e1da] bg-[#f6f5f1]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-700">
                Human-in-the-Loop Governance
              </p>
              <h1 className="text-xl font-bold text-stone-900">Staff Approval Queue</h1>
            </div>
          </div>
          <nav className="flex gap-2 text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 hover:bg-stone-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Studio
            </Link>
            <Link
              href="/analytics"
              className="rounded-full border border-[#e4e1da] bg-white px-3.5 py-1.5 font-medium text-stone-700 hover:bg-stone-100"
            >
              Analytics
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <section className="bento-card animate-rise flex flex-wrap items-end gap-3 rounded-2xl p-5 text-xs">
          <label className="font-medium text-stone-600">
            Staff ID
            <input
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              className="mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </label>
          <label className="font-medium text-stone-600">
            Role
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value)}
              className="mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-amber-600 focus:outline-none"
            >
              <option value="officer">officer</option>
              <option value="staff">staff</option>
              <option value="admin">admin</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void loadQueue()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Loading..." : "Load Approval Queue"}
          </button>
        </section>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        )}

        <section className="mt-6 space-y-4">
          {loaded && drafts.length === 0 && (
            <div className="bento-card rounded-2xl border-dashed p-10 text-center text-xs text-stone-500">
              No drafts in the queue yet. Submit a ticket draft from the Studio Copilot panel.
            </div>
          )}

          {drafts.map((d) => (
            <article key={d.id} className="bento-card animate-rise rounded-2xl p-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-stone-500">{d.id}</span>
                  <h2 className="mt-0.5 text-lg font-bold text-stone-900">
                    {d.draft_content.service_type ?? "Service Draft"}
                  </h2>
                </div>
                <span
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold uppercase ${
                    d.status === "approved"
                      ? "bg-emerald-100 text-emerald-800"
                      : d.status === "rejected"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {d.status}
                </span>
              </div>

              <p className="mt-2 text-sm text-stone-700">{d.draft_content.description}</p>

              {d.status === "pending_review" && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Optional decision comment..."
                    className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDecision(d.id, "approve")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecision(d.id, "reject")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 font-semibold text-white hover:bg-rose-800"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}

              <div className="mt-4 border-t border-stone-100 pt-3">
                <p className="font-semibold text-stone-500">
                  Audit Trail ({d.audit_events.length})
                </p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-stone-600">
                  {d.audit_events.map((ev) => (
                    <li key={ev.id} className="font-mono">
                      {ev.timestamp} · <strong className="text-stone-900">{ev.event_type}</strong> · by {ev.actor}
                      {typeof ev.metadata?.comment === "string" && ev.metadata.comment && (
                        <span className="text-emerald-800"> — &ldquo;{ev.metadata.comment}&rdquo;</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
