"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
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
    <main className="mx-auto max-w-6xl px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Human-in-the-Loop Governance
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Staff Approval Queue</h1>
        </div>
        <nav className="flex gap-3 text-xs">
          <Link href="/" className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
            Dashboard
          </Link>
          <Link href="/analytics" className="rounded border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800">
            Analytics
          </Link>
        </nav>
      </header>

      <section className="mt-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs">
        <label className="text-slate-400">
          Staff ID
          <input
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
            className="mt-1 block rounded border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-slate-100"
          />
        </label>
        <label className="text-slate-400">
          Role
          <select
            value={staffRole}
            onChange={(e) => setStaffRole(e.target.value)}
            className="mt-1 block rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-slate-100"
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
          className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {loading ? "Loading..." : "Load Approval Queue"}
        </button>
      </section>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <section className="mt-6 space-y-4">
        {loaded && drafts.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
            No drafts found. Create a ticket draft from the main dashboard Copilot panel.
          </p>
        )}

        {drafts.map((d) => (
          <article key={d.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-slate-400">{d.id}</span>
                <h2 className="mt-0.5 text-base font-semibold text-white">
                  {d.draft_content.service_type ?? "Service Draft"}
                </h2>
              </div>
              <span className="rounded-full bg-slate-800 px-3 py-1 font-mono uppercase text-amber-300">
                {d.status}
              </span>
            </div>

            <p className="mt-2 text-slate-300">{d.draft_content.description}</p>

            {d.status === "pending_review" && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Optional decision comment..."
                  className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleDecision(d.id, "approve")}
                  className="rounded-lg bg-emerald-500 px-3.5 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => void handleDecision(d.id, "reject")}
                  className="rounded-lg bg-rose-500 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-400"
                >
                  Reject
                </button>
              </div>
            )}

            <div className="mt-4 border-t border-slate-800 pt-3">
              <p className="font-semibold text-slate-400">
                Audit Trail ({d.audit_events.length})
              </p>
              <ul className="mt-1 space-y-1 text-[11px] text-slate-500">
                {d.audit_events.map((ev) => (
                  <li key={ev.id} className="font-mono">
                    {ev.timestamp} · {ev.event_type} · by {ev.actor}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
