"use client";

import { useState } from "react";
import { IslVideoPlayer } from "@/components/IslVideoPlayer";
import { translateTextToIsl } from "@/lib/api";
import type { TextToIslResponse } from "@/lib/types";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function TextToIslPanel() {
  const [text, setText] = useState("Please submit your application today");
  const [language, setLanguage] = useState<"auto" | "en" | "hi">("auto");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextToIslResponse | null>(null);

  const handleTranslate = async () => {
    setError(null);
    if (!text.trim()) {
      setError("Please enter or speak a sentence first.");
      return;
    }
    setLoading(true);
    try {
      const data = await translateTextToIsl(text, language);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSpeech = () => {
    setError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setError("Browser Web Speech API is unavailable; type your message instead.");
      return;
    }
    const recognition = new Rec();
    recognition.lang = language === "hi" ? "hi-IN" : "en-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setText(transcript);
      }
    };
    recognition.onerror = () => {
      setError("Speech recognition failed or microphone permission was denied.");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-slate-400">
          Language{" "}
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "auto" | "en" | "hi")}
            className="ml-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="auto">Auto Detect</option>
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
        </label>

        <button
          type="button"
          onClick={handleSpeech}
          disabled={listening}
          className="ml-auto rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          {listening ? "Listening..." : "Speak (Web Speech)"}
        </button>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="Enter English or Hindi text (e.g., कृपया फॉर्म जमा करें)..."
        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
      />

      <button
        type="button"
        onClick={handleTranslate}
        disabled={loading}
        className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
      >
        {loading ? "Translating..." : "Translate to ISL Gloss Sequence"}
      </button>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      <IslVideoPlayer
        sentence={result?.source_text ?? ""}
        signItems={result?.sign_items ?? []}
      />

      {result && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {result.disclaimer}
        </p>
      )}
    </div>
  );
}
