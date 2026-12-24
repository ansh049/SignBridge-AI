"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Subtitles } from "lucide-react";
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
      <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-800/40">
        <Subtitles className="h-7 w-7 text-teal-700/70 dark:text-teal-400/70" />
        <p className="mt-3 font-display text-sm font-semibold text-slate-800 dark:text-slate-200">
          Playback stage ready
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Enter a phrase above to step through each ISL gloss sign and fingerspelling cue.
        </p>
      </div>
    );
  }

  const progressRatio = (currentIndex + 1) / signItems.length;
  const matchLabel: Record<SignItem["match_type"], string> = {
    exact: "Exact sign match",
    synonym: "Mapped synonym",
    fingerspell: "Fingerspelling cue",
    unavailable: "No dictionary clip",
  };
  const matchColor: Record<SignItem["match_type"], string> = {
    exact: "text-emerald-700 dark:text-emerald-400",
    synonym: "text-blue-700 dark:text-blue-400",
    fingerspell: "text-amber-700 dark:text-amber-400",
    unavailable: "text-rose-700 dark:text-rose-400",
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLSelectElement) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setCurrentIndex((p) => Math.max(0, p - 1));
      setIsPlaying(false);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setCurrentIndex((p) => Math.min(signItems.length - 1, p + 1));
      setIsPlaying(false);
    } else if (e.key === " ") {
      e.preventDefault();
      setIsPlaying((p) => !p);
    }
  };

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label="ISL sign sequence player. Use left and right arrow keys to step signs or Space to play and pause."
      className="space-y-4 border-t border-slate-100 pt-4 focus:outline-none dark:border-slate-800"
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {currentItem
          ? `Sign ${currentIndex + 1} of ${signItems.length}: ${currentItem.gloss.replaceAll("_", " ")} (${matchLabel[currentItem.match_type]})`
          : ""}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="truncate">
          <strong className="font-medium text-slate-700 dark:text-slate-200">Phrase:</strong>{" "}
          {sentence}
        </span>
        <span className="font-mono font-semibold text-slate-700 tabular-nums shrink-0 dark:text-slate-200">
          {currentIndex + 1} / {signItems.length}
        </span>
      </div>

      {/* Smooth scaleX progress indicator */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full w-full origin-left rounded-full bg-teal-700 transition-transform duration-300 ease-out dark:bg-teal-400"
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {/* Main Theatrical Sign Display Stage */}
      <div className="relative flex min-h-52 flex-col items-center justify-center overflow-hidden rounded-xl bg-slate-900 p-6 text-center text-white dark:bg-slate-950">
        {currentItem && currentItem.asset_available && currentItem.video_url ? (
          <video
            key={`${currentItem.gloss}-${currentIndex}`}
            src={currentItem.video_url}
            autoPlay
            muted
            playsInline
            onEnded={advance}
            className="max-h-56 w-full rounded-lg object-contain"
          />
        ) : currentItem ? (
          <div
            key={`${currentItem.gloss}-${currentIndex}`}
            className="animate-slide-card flex flex-col items-center"
          >
            <p className={`text-xs font-medium ${matchColor[currentItem.match_type].replace("text-emerald-700", "text-emerald-300").replace("text-blue-700", "text-blue-300").replace("text-amber-700", "text-amber-300").replace("text-rose-700", "text-rose-300")}`}>
              {matchLabel[currentItem.match_type]}
              {currentItem.source ? ` · ${currentItem.source}` : ""}
            </p>
            <p className="mt-2 font-mono text-4xl font-bold tracking-wider text-white sm:text-5xl">
              {currentItem.gloss}
            </p>
            {currentItem.match_type === "synonym" && (
              <p className="mt-2 text-xs text-slate-300">
                Mapped from &ldquo;{currentItem.original_token}&rdquo;
              </p>
            )}
            {currentItem.match_type === "fingerspell" && (
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {currentItem.letters.map((ch, i) => (
                  <span
                    key={`${ch}-${i}`}
                    style={{ animationDelay: `${i * 65}ms` }}
                    className="animate-pop flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400/15 font-mono text-sm font-bold text-amber-200 ring-1 ring-amber-400/35"
                  >
                    {ch}
                  </span>
                ))}
              </div>
            )}
            {!currentItem.asset_available &&
              currentItem.match_type !== "fingerspell" &&
              currentItem.match_type !== "unavailable" && (
                <p className="mt-3 text-[11px] text-slate-400">
                  Clip slot ready for <code className="text-slate-200">{currentItem.gloss.toLowerCase()}.mp4</code>
                </p>
              )}
          </div>
        ) : null}

        {isPlaying && (
          <div className="absolute bottom-3 right-4 flex h-3.5 items-end gap-0.5" aria-hidden="true">
            <span className="wave-bar h-full w-1 rounded-full bg-teal-400" />
            <span className="wave-bar h-full w-1 rounded-full bg-teal-300" style={{ animationDelay: "0.2s" }} />
            <span className="wave-bar h-full w-1 rounded-full bg-teal-200" style={{ animationDelay: "0.4s" }} />
          </div>
        )}
      </div>

      {/* Transport controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCurrentIndex((p) => Math.max(0, p - 1))}
          disabled={currentIndex === 0}
          aria-label="Previous sign"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white transition hover:bg-teal-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isPlaying ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => setCurrentIndex((p) => Math.min(signItems.length - 1, p + 1))}
          disabled={currentIndex >= signItems.length - 1}
          aria-label="Next sign"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setCurrentIndex(0);
            setIsPlaying(true);
          }}
          className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay
        </button>
        <label className="ml-auto inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <span className="sr-only">Playback speed</span>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="bg-transparent font-mono tabular-nums focus:outline-none"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s} className="dark:bg-slate-900">
                {s}x
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Clickable timeline sequence */}
      <div className="flex flex-wrap gap-1.5">
        {signItems.map((item, idx) => (
          <button
            key={`${item.gloss}-${idx}`}
            type="button"
            onClick={() => {
              setCurrentIndex(idx);
              setIsPlaying(false);
            }}
            className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              idx === currentIndex
                ? "bg-teal-700 text-white dark:bg-teal-600"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            {item.gloss}
          </button>
        ))}
      </div>
    </div>
  );
}
