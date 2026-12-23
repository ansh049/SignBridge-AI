"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Film, Pause, Play, RotateCcw } from "lucide-react";
import type { SignItem } from "@/lib/types";

interface IslVideoPlayerProps {
  sentence: string;
  signItems: SignItem[];
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

export function IslVideoPlayer({ sentence, signItems }: IslVideoPlayerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    setCurrentIndex(0);
    setIsPlaying(signItems.length > 0);
  }, [signItems]);

  const currentItem = signItems[currentIndex] ?? null;

  const advance = useCallback(() => {
    setCurrentIndex((prev) => {
      if (prev + 1 < signItems.length) return prev + 1;
      setIsPlaying(false);
      return prev;
    });
  }, [signItems.length]);

  useEffect(() => {
    if (!isPlaying || !currentItem) return;
    if (currentItem.asset_available && currentItem.video_url) return;
    const baseMs =
      currentItem.match_type === "fingerspell"
        ? Math.max(1500, currentItem.letters.length * 400)
        : 1350;
    const timer = window.setTimeout(advance, Math.round(baseMs / speed));
    return () => window.clearTimeout(timer);
  }, [isPlaying, currentItem, speed, advance]);

  if (signItems.length === 0) {
    return (
      <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-emerald-700 shadow-sm ring-1 ring-stone-200">
          <Film className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold text-stone-800">Visual Stage Ready</p>
        <p className="mt-1 max-w-xs text-xs text-stone-500">
          Translate English or Hindi above to preview the animated ISL gloss sequence.
        </p>
      </div>
    );
  }

  const progressPct = ((currentIndex + 1) / signItems.length) * 100;
  const badgeStyles: Record<SignItem["match_type"], string> = {
    exact: "bg-emerald-100 text-emerald-800 border-emerald-200",
    synonym: "bg-blue-100 text-blue-800 border-blue-200",
    fingerspell: "bg-amber-100 text-amber-800 border-amber-200",
    unavailable: "bg-rose-100 text-rose-800 border-rose-200",
  };

  return (
    <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-stone-600">
        <span className="truncate">
          <strong className="text-stone-800">Input:</strong> {sentence}
        </span>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-stone-700 ring-1 ring-stone-200">
          {currentIndex + 1} / {signItems.length}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
        <div
          className="h-full rounded-full bg-emerald-700 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="relative flex min-h-48 flex-col items-center justify-center rounded-xl border border-stone-200 bg-white p-5 text-center shadow-sm">
        {currentItem && currentItem.asset_available && currentItem.video_url ? (
          <video
            key={`${currentItem.gloss}-${currentIndex}`}
            src={currentItem.video_url}
            autoPlay
            muted
            playsInline
            onEnded={advance}
            className="max-h-52 w-full rounded-lg object-contain"
          />
        ) : currentItem ? (
          <div key={`${currentItem.gloss}-${currentIndex}`} className="animate-pop flex flex-col items-center">
            <span
              className={`rounded-full border px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeStyles[currentItem.match_type]}`}
            >
              {currentItem.match_type}
              {currentItem.source ? ` · ${currentItem.source}` : ""}
            </span>
            <p className="mt-3 font-mono text-4xl font-extrabold tracking-wide text-stone-900 sm:text-5xl">
              {currentItem.gloss}
            </p>
            {currentItem.match_type === "synonym" && (
              <p className="mt-1.5 text-xs font-medium text-blue-700">
                Mapped from &ldquo;{currentItem.original_token}&rdquo;
              </p>
            )}
            {currentItem.match_type === "fingerspell" && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {currentItem.letters.map((ch, i) => (
                  <span
                    key={`${ch}-${i}`}
                    style={{ animationDelay: `${i * 70}ms` }}
                    className="animate-pop flex h-8 w-8 items-center justify-center rounded-lg border border-amber-300 bg-amber-50 font-mono text-sm font-bold text-amber-900"
                  >
                    {ch}
                  </span>
                ))}
              </div>
            )}
            {!currentItem.asset_available &&
              currentItem.match_type !== "fingerspell" &&
              currentItem.match_type !== "unavailable" && (
                <p className="mt-3 text-[11px] text-stone-500">
                  Add <code className="rounded bg-stone-100 px-1 py-0.5">{currentItem.gloss.toLowerCase()}.mp4</code> in{" "}
                  <code>frontend/public/signs/</code> to play video.
                </p>
              )}
          </div>
        ) : null}

        {isPlaying && (
          <div className="absolute right-3 bottom-3 flex h-3.5 items-end gap-0.5" aria-hidden="true">
            <span className="wave-bar h-full w-1 rounded-full bg-emerald-600" />
            <span className="wave-bar h-full w-1 rounded-full bg-emerald-500" style={{ animationDelay: "0.2s" }} />
            <span className="wave-bar h-full w-1 rounded-full bg-emerald-400" style={{ animationDelay: "0.4s" }} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCurrentIndex((p) => Math.max(0, p - 1))}
          disabled={currentIndex === 0}
          className="rounded-lg border border-stone-300 bg-white p-1.5 text-stone-700 hover:bg-stone-100 disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isPlaying ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => setCurrentIndex((p) => Math.min(signItems.length - 1, p + 1))}
          disabled={currentIndex >= signItems.length - 1}
          className="rounded-lg border border-stone-300 bg-white p-1.5 text-stone-700 hover:bg-stone-100 disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setCurrentIndex(0);
            setIsPlaying(true);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay
        </button>
        <select
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="ml-auto rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {signItems.map((item, idx) => (
          <button
            key={`${item.gloss}-${idx}`}
            type="button"
            onClick={() => {
              setCurrentIndex(idx);
              setIsPlaying(false);
            }}
            className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition ${
              idx === currentIndex
                ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                : "border-stone-200 bg-white text-stone-700 hover:border-stone-400"
            }`}
          >
            {item.gloss}
          </button>
        ))}
      </div>
    </div>
  );
}
