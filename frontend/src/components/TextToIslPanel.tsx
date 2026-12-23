"use client";

import { useState } from "react";
import { Check, Copy, Languages, Mic, MicOff, Send } from "lucide-react";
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

const QUICK_PHRASES = [
  { label: "Submit form", text: "Please submit your application today", lang: "en" as const },
  { label: "Where office?", text: "Where is the accessibility office?", lang: "en" as const },
  { label: "कृपया फॉर्म जमा करें", text: "कृपया फॉर्म जमा करें", lang: "hi" as const },
];

export function TextToIslPanel() {
  const [text, setText] = useState("Please submit your application today");
  const [language, setLanguage] = useState<"auto" | "en" | "hi">("auto");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextToIslResponse | null>(null);

  const handleTranslate = async (overrideText?: string, overrideLang?: "auto" | "en" | "hi") => {
    setError(null);
    const targetText = (overrideText ?? text).trim();
    const targetLang = overrideLang ?? language;
    if (!targetText) {
      setError("Please enter or speak a sentence first.");
      return;
    }
    setLoading(true);
    try {
      const data = await translateTextToIsl(targetText, targetLang);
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
      if (transcript) setText(transcript);
    };
    recognition.onerror = () => {
      setError("Speech recognition failed or microphone permission was denied.");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  };

  const copyGlosses = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.gloss_sequence.join(" "));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PHRASES.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setText(p.text);
              setLanguage(p.lang);
              void handleTranslate(p.text, p.lang);
            }}
            className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-[11px] font-medium text-stone-700 transition hover:border-emerald-600/50 hover:bg-emerald-50 hover:text-emerald-800"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-700">
          <Languages className="h-3.5 w-3.5 text-emerald-700" />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "auto" | "en" | "hi")}
            className="bg-transparent text-xs font-medium text-stone-800 focus:outline-none"
          >
            <option value="auto">Auto Detect</option>
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleSpeech}
          disabled={listening}
          className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            listening
              ? "border-rose-400 bg-rose-50 text-rose-700"
              : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
          }`}
        >
          {listening ? <MicOff className="h-3.5 w-3.5 animate-pulse" /> : <Mic className="h-3.5 w-3.5" />}
          {listening ? "Listening..." : "Voice"}
        </button>

        {result && (
          <button
            type="button"
            onClick={() => void copyGlosses()}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="Type English or Hindi text..."
        className="w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-stone-900 placeholder-stone-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
      />

      <button
        type="button"
        onClick={() => void handleTranslate()}
        disabled={loading}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-50"
      >
        <Send className="h-4 w-4" />
        {loading ? "Translating..." : "Translate to ISL Gloss Sequence"}
      </button>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      <IslVideoPlayer sentence={result?.source_text ?? ""} signItems={result?.sign_items ?? []} />

      {result && <p className="text-[11px] leading-relaxed text-stone-500">{result.disclaimer}</p>}
    </div>
  );
}
