"use client";

import { useCallback, useEffect, useState } from "react";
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
      if (prev + 1 < signItems.length) {
        return prev + 1;
      }
      setIsPlaying(false);
      return prev;
    });
  }, [signItems.length]);

  useEffect(() => {
    if (!isPlaying || !currentItem) return;
    // When a real video file exists, <video onEnded={advance}> drives progression.
    if (currentItem.asset_available && currentItem.video_url) return;

    const baseMs =
      currentItem.match_type === "fingerspell"
        ? Math.max(1400, currentItem.letters.length * 380)
        : 1300;
    const timer = window.setTimeout(advance, Math.round(baseMs / speed));
    return () => window.clearTimeout(timer);
  }, [isPlaying, currentItem, speed, advance]);

  if (signItems.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-xs text-slate-500">
        Translated ISL glosses and visual playback will appear here.
      </div>
    );
  }

  const badgeStyles: Record<SignItem["match_type"], string> = {
    exact: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    synonym: "bg-sky-500/20 text-sky-300 border-sky-500/30",
    fingerspell: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    unavailable: "bg-rose-500/20 text-rose-300 border-rose-500/30",
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <div className="text-xs text-slate-400">
        <span className="font-semibold uppercase tracking-wider text-slate-500">
          Sentence:{" "}
        </span>
        {sentence}
      </div>

      {/* Visual stage */}
      <div className="flex min-h-44 flex-col items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-4 text-center">
        {currentItem && currentItem.asset_available && currentItem.video_url ? (
          <video
            key={`${currentItem.gloss}-${currentIndex}`}
            src={currentItem.video_url}
            autoPlay
            muted
            playsInline
            onEnded={advance}
            className="max-h-52 w-full rounded object-contain"
          />
        ) : currentItem ? (
          <>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${badgeStyles[currentItem.match_type]}`}
            >
              {currentItem.match_type}
              {currentItem.source ? ` · ${currentItem.source}` : ""}
            </span>

            <p className="mt-3 font-mono text-3xl font-bold tracking-wide text-white">
              {currentItem.gloss}
            </p>

            {currentItem.match_type === "synonym" && (
              <p className="mt-1 text-xs text-sky-300">
                Mapped from &ldquo;{currentItem.original_token}&rdquo;
              </p>
            )}

            {currentItem.match_type === "fingerspell" && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {currentItem.letters.map((ch, i) => (
                  <span
                    key={`${ch}-${i}`}
                    className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono text-sm font-bold text-amber-200"
                  >
                    {ch}
                  </span>
                ))}
              </div>
            )}

            {currentItem.match_type === "unavailable" && (
              <p className="mt-2 text-xs text-rose-300">
                No sign clip or ASCII fingerspelling available for this token.
              </p>
            )}

            {!currentItem.asset_available &&
              currentItem.match_type !== "fingerspell" &&
              currentItem.match_type !== "unavailable" && (
                <p className="mt-2 text-[11px] text-slate-500">
                  Visual clip slot ready — add INCLUDE/ISLRTC .mp4 asset to{" "}
                  <code className="text-slate-400">frontend/public/signs/</code>
                </p>
              )}
          </>
        ) : null}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
        >
          {isPlaying ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          onClick={() => {
            setCurrentIndex(0);
            setIsPlaying(true);
          }}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
        >
          Replay All
        </button>

        <label className="ml-auto flex items-center gap-2 text-xs text-slate-400">
          Speed
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}x
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Ordered gloss sequence strip (click any word to replay) */}
      <div className="flex flex-wrap gap-2">
        {signItems.map((item, idx) => {
          const active = idx === currentIndex;
          return (
            <button
              key={`${item.gloss}-${idx}`}
              type="button"
              onClick={() => {
                setCurrentIndex(idx);
                setIsPlaying(false);
              }}
              className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                active
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/50"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
              title={`Click to replay ${item.gloss} (${item.match_type})`}
            >
              {item.gloss}
            </button>
          );
        })}
      </div>
    </div>
  );
}
