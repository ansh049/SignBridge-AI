import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main
        id="main-content"
        className="mx-auto flex max-w-2xl flex-col items-center justify-center px-5 py-24 text-center"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
          <Compass className="h-7 w-7" />
        </div>
        <p className="mt-6 font-mono text-xs font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-400">
          404 · Page Not Found
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          We couldn&rsquo;t find that page
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          The route may have moved or been mistyped. Return to the SignBridge AI Studio or jump
          directly to one of the main accessibility tools below.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Studio
          </Link>
          <Link
            href="/how-it-works"
            className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            How It Works
          </Link>
          <Link
            href="/staff-approvals"
            className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Staff Approvals
          </Link>
        </div>
      </main>
    </div>
  );
}
