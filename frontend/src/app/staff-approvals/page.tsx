"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { SiteHeader } from "@/components/SiteHeader";
import {
  createHitlDraft,
  decideDraft,
  fetchDrafts,
  fetchStaffAuthStatus,
  loginStaff,
  logoutStaff,
  setupStaffAdmin,
  type StaffAuthStatus,
  type StaffSession,
} from "@/lib/api";
import type { HitlDraft } from "@/lib/types";

type StatusFilter = "all" | "pending_review" | "approved" | "rejected";

export default function StaffApprovalsPage() {
  const [authStatus, setAuthStatus] = useState<StaffAuthStatus | null>(null);
  const [session, setSession] = useState<StaffSession | null>(null);
  const [staffId, setStaffId] = useState("OFF-101");
  const [staffRole, setStaffRole] = useState<"officer" | "staff" | "admin">("officer");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [drafts, setDrafts] = useState<HitlDraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const loadQueue = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDrafts(token);
      setDrafts(data);
      setLoaded(true);
      if (data.length > 0) {
        setSelectedId((prev) =>
          prev && data.some((item) => item.id === prev) ? prev : data[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load approval queue.";
      setError(msg);
      if (/expired|revoked|required|signature/i.test(msg)) {
        setSession(null);
        setLoaded(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchStaffAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        if (status.default_admin_id) {
          setStaffId(status.default_admin_id);
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Could not reach staff authentication service.");
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setAuthBusy(true);
    try {
      const created = await setupStaffAdmin(staffId.trim(), password);
      setSession(created);
      setPassword("");
      setConfirmPassword("");
      setAuthStatus({
        configured: true,
        setup_required: false,
        source: "memory",
        default_admin_id: created.staff_id,
      });
      await loadQueue(created.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Initial setup failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAuthBusy(true);
    try {
      const signedIn = await loginStaff(staffId.trim(), staffRole, password);
      setSession(signedIn);
      setPassword("");
      await loadQueue(signedIn.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    const token = session?.access_token;
    setSession(null);
    setDrafts([]);
    setSelectedId(null);
    setLoaded(false);
    setError(null);
    await logoutStaff(token);
  };

  const handleSeedSample = async () => {
    if (!session) return;
    setSeeding(true);
    setError(null);
    try {
      const created = await createHitlDraft({
        session_id: "SES-DEMO-COUNTER",
        service_type: "Bonafide Certificate",
        description:
          "Visitor requested a Bonafide Certificate for a bank account application. Verified form AC-102 requirements attached for officer approval.",
        required_documents: [
          "Bonafide Request Form (AC-102)",
          "Valid College Student ID Card",
          "Latest Semester Fee Receipt",
        ],
        policy_evidence: [
          { ref_id: "G1", title: "Bonafide Certificate — REQUIRES_DOCUMENT" },
          { ref_id: "V1", title: "SAMPLE SOP: Bonafide Certificate Request" },
        ],
      });
      await loadQueue(session.access_token);
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create sample request.");
    } finally {
      setSeeding(false);
    }
  };

  const handleDecision = async (draftId: string, action: "approve" | "reject") => {
    if (!session) return;
    setError(null);
    try {
      await decideDraft(
        draftId,
        action,
        { comment: comments[draftId] ?? "" },
        session.access_token
      );
      setComments((prev) => ({ ...prev, [draftId]: "" }));
      await loadQueue(session.access_token);
      setSelectedId(draftId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decision failed.");
    }
  };

  const counts = useMemo(() => {
    return {
      all: drafts.length,
      pending_review: drafts.filter((d) => d.status === "pending_review").length,
      approved: drafts.filter((d) => d.status === "approved").length,
      rejected: drafts.filter((d) => d.status === "rejected").length,
    };
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drafts.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (!q) return true;
      const service = (d.draft_content.service_type ?? "").toLowerCase();
      const desc = (d.draft_content.description ?? "").toLowerCase();
      return d.id.toLowerCase().includes(q) || service.includes(q) || desc.includes(q);
    });
  }, [drafts, search, statusFilter]);

  const selectedDraft =
    filteredDrafts.find((d) => d.id === selectedId) ?? filteredDrafts[0] ?? null;

  const statusMeta = (status: HitlDraft["status"]) => {
    if (status === "approved") {
      return {
        label: "Approved",
        textClass: "text-emerald-700 dark:text-emerald-400",
        dotClass: "bg-emerald-500",
        icon: CheckCircle2,
      };
    }
    if (status === "rejected") {
      return {
        label: "Rejected",
        textClass: "text-rose-700 dark:text-rose-400",
        dotClass: "bg-rose-500",
        icon: XCircle,
      };
    }
    return {
      label: "Pending review",
      textClass: "text-amber-700 dark:text-amber-400",
      dotClass: "bg-amber-500",
      icon: Clock,
    };
  };

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <main id="main-content" className="mx-auto max-w-7xl px-5 pb-20 pt-10 sm:px-8">
        {/* Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
              Human-in-the-loop review
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
              Staff Approval Queue
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Sign in with verified staff credentials to inspect queued service drafts and record
              approve or reject decisions with a timestamped audit trail.
            </p>
          </div>
          <AccessibilityControls />
        </div>

        {/* Summary Counters Strip */}
        <section
          aria-label="Queue summary"
          className="animate-rise mt-8 grid grid-cols-2 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
        >
          {[
            { label: "Total drafts", value: loaded ? counts.all : "—" },
            { label: "Pending review", value: loaded ? counts.pending_review : "—", accent: "text-amber-700 dark:text-amber-400" },
            { label: "Approved", value: loaded ? counts.approved : "—", accent: "text-emerald-700 dark:text-emerald-400" },
            { label: "Rejected", value: loaded ? counts.rejected : "—", accent: "text-rose-700 dark:text-rose-400" },
          ].map((stat) => (
            <div key={stat.label} className="p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </p>
              <p
                className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                  stat.accent ?? "text-slate-900 dark:text-white"
                }`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {error && (
          <div
            role="alert"
            className="animate-pop mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Unauthenticated: First-Run Setup or Staff Sign-In */}
        {!session && (
          <section className="studio-panel mx-auto mt-8 max-w-md rounded-2xl p-6 sm:p-7">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
                {authStatus?.setup_required ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <KeyRound className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {authStatus?.setup_required
                    ? "First-Run Admin Setup"
                    : "Staff Officer Sign-In"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {authStatus?.setup_required
                    ? "Claim the initial officer password to protect the approval queue."
                    : "Signed session tokens stay in memory only and expire automatically."}
                </p>
              </div>
            </div>

            {authStatus === null ? (
              <div className="mt-6 space-y-3">
                <div className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                <div className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
              </div>
            ) : authStatus.setup_required ? (
              <form onSubmit={(e) => void handleSetup(e)} className="mt-6 space-y-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Admin Staff ID
                  <input
                    required
                    value={staffId}
                    onChange={(e) => setStaffId(e.target.value)}
                    placeholder="OFF-ADMIN"
                    autoComplete="username"
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Create Password (min 8 characters)
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Confirm Password
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-55"
                >
                  {authBusy ? "Saving…" : "Set Admin Password & Open Queue"}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleLogin(e)} className="mt-6 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <label className="col-span-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Staff ID
                    <input
                      required
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      autoComplete="username"
                      className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Role
                    <select
                      value={staffRole}
                      onChange={(e) =>
                        setStaffRole(e.target.value as "officer" | "staff" | "admin")
                      }
                      className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="officer">Officer</option>
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Passcode
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-55"
                >
                  {authBusy ? "Verifying…" : "Sign In & Load Queue"}
                </button>
              </form>
            )}
          </section>
        )}

        {/* Authenticated Session Bar */}
        {session && (
          <section className="studio-panel mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Signed in as <span className="font-mono">{session.staff_id}</span>
                </p>
                <p className="capitalize text-slate-500 dark:text-slate-400">
                  Role: {session.role} · Session expires{" "}
                  {new Date(session.expires_at * 1000).toLocaleTimeString()}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSeedSample()}
                disabled={seeding}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {seeding ? "Adding…" : "Add Sample Draft"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const csvCell = (val: string) => {
                    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
                    return `"${safe.replaceAll('"', '""')}"`;
                  };
                  const headers = ["ID", "Service", "Status", "Description", "Documents", "Created At", "Audit Events"];
                  const rows = filteredDrafts.map((d) =>
                    [
                      d.id,
                      d.draft_content.service_type ?? "",
                      d.status,
                      d.draft_content.description ?? "",
                      (d.draft_content.required_documents ?? []).join("; "),
                      d.created_at,
                      String(d.audit_events.length),
                    ]
                      .map(csvCell)
                      .join(",")
                  );
                  const blob = new Blob([[headers.map(csvCell).join(","), ...rows].join("\n")], {
                    type: "text/csv;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "signbridge-hitl-audit.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                disabled={filteredDrafts.length === 0}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => void loadQueue(session.access_token)}
                disabled={loading}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-[0.98] disabled:opacity-55 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                {loading ? "Refreshing…" : "Refresh"}
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </section>
        )}

        {/* Loading skeleton */}
        {session && loading && (
          <div className="mt-6 grid gap-6 lg:grid-cols-12" aria-busy="true">
            <div className="studio-panel space-y-3 rounded-2xl p-5 lg:col-span-4">
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="studio-panel space-y-4 rounded-2xl p-6 lg:col-span-8">
              <div className="h-5 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          </div>
        )}

        {/* Empty queue state */}
        {session && !loading && loaded && drafts.length === 0 && (
          <div className="studio-panel mt-6 flex flex-col items-center rounded-2xl border-dashed p-12 text-center">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              No drafts waiting for review
            </h2>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Submit a request from the Policy Copilot in the Studio, or create a sample draft
              above to preview how officers review items.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => void handleSeedSample()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-600 px-4 text-xs font-semibold text-white transition hover:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Sample Draft
              </button>
              <Link
                href="/#workspace"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Open Studio
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}

        {/* Split Review Console */}
        {session && !loading && loaded && drafts.length > 0 && (
          <section className="mt-6 space-y-4">
            {/* Filters & Search */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
                {(
                  [
                    { id: "all", label: `All (${counts.all})` },
                    { id: "pending_review", label: `Pending (${counts.pending_review})` },
                    { id: "approved", label: `Approved (${counts.approved})` },
                    { id: "rejected", label: `Rejected (${counts.rejected})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStatusFilter(t.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition whitespace-nowrap shrink-0 ${
                      statusFilter === t.id
                        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <label className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, service, or text..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500"
                />
              </label>
            </div>

            {filteredDrafts.length === 0 ? (
              <div className="studio-panel rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No drafts match your current search or filter.
              </div>
            ) : (
              <div className="grid items-start gap-6 lg:grid-cols-12">
                {/* Left selectable queue list */}
                <div className="studio-panel divide-y divide-slate-100 overflow-hidden rounded-2xl lg:col-span-4 dark:divide-slate-800">
                  {filteredDrafts.map((d) => {
                    const meta = statusMeta(d.status);
                    const isSelected = selectedDraft?.id === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedId(d.id)}
                        className={`flex w-full flex-col gap-1 p-4 text-left transition-colors ${
                          isSelected
                            ? "bg-[#e4f1ec]/80 dark:bg-[#102a21]"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {d.id}
                          </span>
                          <span className={`text-[11px] font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                          {d.draft_content.service_type ?? "Service Request"}
                        </p>
                        <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                          {d.draft_content.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Right detail & decision panel */}
                {selectedDraft && (() => {
                  const meta = statusMeta(selectedDraft.status);
                  const StatusIcon = meta.icon;
                  const docs = Array.isArray(selectedDraft.draft_content.required_documents)
                    ? selectedDraft.draft_content.required_documents
                    : [];

                  return (
                    <article
                      key={selectedDraft.id}
                      className="studio-panel animate-slide-card rounded-2xl p-6 sm:p-7 lg:col-span-8"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-5 dark:border-slate-800">
                        <div>
                          <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {selectedDraft.id} · Created{" "}
                            {new Date(selectedDraft.created_at).toLocaleString()}
                          </p>
                          <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                            {selectedDraft.draft_content.service_type ?? "Service Request"}
                          </h2>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass}`}
                        >
                          <StatusIcon className="h-4 w-4" />
                          {meta.label}
                        </span>
                      </div>

                      <div className="mt-5 space-y-5">
                        <div>
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            Request summary
                          </p>
                          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">
                            {selectedDraft.draft_content.description}
                          </p>
                        </div>

                        {docs.length > 0 && (
                          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                              <FileText className="h-3.5 w-3.5 text-[#0b6b53] dark:text-emerald-400" />
                              Required documents
                            </p>
                            <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                              {docs.map((doc) => (
                                <li
                                  key={doc}
                                  className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                                >
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0 dark:text-emerald-400" />
                                  <span>{doc}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {selectedDraft.status === "pending_review" && (
                          <div className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Officer decision note (optional)
                              <input
                                value={comments[selectedDraft.id] ?? ""}
                                onChange={(e) =>
                                  setComments((prev) => ({
                                    ...prev,
                                    [selectedDraft.id]: e.target.value,
                                  }))
                                }
                                placeholder="Add verification note or reason for rejection..."
                                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#0b6b53] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                              />
                            </label>
                            <div className="flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => void handleDecision(selectedDraft.id, "approve")}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-5 text-xs font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98]"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                Approve Request
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDecision(selectedDraft.id, "reject")}
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-rose-700 px-5 text-xs font-semibold text-white transition hover:bg-rose-800 active:scale-[0.98]"
                              >
                                <XCircle className="h-4 w-4" />
                                Reject Request
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Audit timeline */}
                        <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            Audit trail ({selectedDraft.audit_events.length})
                          </p>
                          <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4 dark:border-slate-700">
                            {selectedDraft.audit_events.map((ev) => (
                              <li key={ev.id} className="relative text-xs">
                                <span
                                  aria-hidden="true"
                                  className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-slate-400 dark:bg-slate-500"
                                />
                                <p className="font-semibold capitalize text-slate-900 dark:text-white">
                                  {ev.event_type.replaceAll("_", " ")}
                                  <span className="ml-2 font-mono font-normal text-slate-500 tabular-nums dark:text-slate-400">
                                    {new Date(ev.timestamp).toLocaleTimeString()} · {ev.actor}
                                  </span>
                                </p>
                                {typeof ev.metadata?.comment === "string" &&
                                  ev.metadata.comment && (
                                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                                      &ldquo;{ev.metadata.comment}&rdquo;
                                    </p>
                                  )}
                              </li>
                            ))}
                          </ol>
                        </div>
                      </div>
                    </article>
                  );
                })()}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
