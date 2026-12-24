export default function Loading() {
  return (
    <div
      className="mx-auto max-w-7xl space-y-6 px-5 py-12 sm:px-8"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading SignBridge AI…</span>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
      <div className="grid gap-6 pt-4 md:grid-cols-2">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    </div>
  );
}
