"use client";

import { useState } from "react";
import { ArrowRight, Check, Copy, Languages, Mic, MicOff } from "lucide-react";
import { IslDictionaryDrawer } from "@/components/IslDictionaryDrawer";
import { IslVideoPlayer } from "@/components/IslVideoPlayer";
import { translateTextToIsl } from "@/lib/api";
import type { TextToIslResponse, TranslationLanguageCode } from "@/lib/types";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const LANGUAGES: Array<{ code: TranslationLanguageCode; label: string; speechLocale: string }> = [
  { code: "auto", label: "Auto Detect", speechLocale: "en-IN" },
  { code: "en", label: "English", speechLocale: "en-IN" },
  { code: "hi", label: "Hindi (हिन्दी)", speechLocale: "hi-IN" },
  { code: "bn", label: "Bengali (বাংলা)", speechLocale: "bn-IN" },
  { code: "ta", label: "Tamil (தமிழ்)", speechLocale: "ta-IN" },
  { code: "te", label: "Telugu (తెలుగు)", speechLocale: "te-IN" },
  { code: "mr", label: "Marathi (मराठी)", speechLocale: "mr-IN" },
  { code: "gu", label: "Gujarati (ગુજરાતી)", speechLocale: "gu-IN" },
  { code: "kn", label: "Kannada (ಕನ್ನಡ)", speechLocale: "kn-IN" },
  { code: "ml", label: "Malayalam (മലയാളം)", speechLocale: "ml-IN" },
  { code: "pa", label: "Punjabi (ਪੰਜਾਬੀ)", speechLocale: "pa-IN" },
  { code: "ur", label: "Urdu (اردو)", speechLocale: "ur-PK" },
  { code: "es", label: "Spanish (Español)", speechLocale: "es-ES" },
  { code: "fr", label: "French (Français)", speechLocale: "fr-FR" },
];

const QUICK_PHRASES: Array<{ label: string; text: string; lang: TranslationLanguageCode }> = [
  { label: "Submit form", text: "Please submit your application today", lang: "en" },
  { label: "हिन्दी", text: "कृपया फॉर्म जमा करें", lang: "hi" },
  { label: "বাংলা", text: "অনুগ্রহ ফর্ম জমা", lang: "bn" },
  { label: "தமிழ்", text: "தயவுசெய்து படிவம் சமர்ப்பிக்க", lang: "ta" },
  { label: "Español", text: "Por favor enviar formulario hoy", lang: "es" },
  { label: "Français", text: "Bonjour bureau aide", lang: "fr" },
];

export function TextToIslPanel() {
  const [text, setText] = useState("Please submit your application today");
  const [language, setLanguage] = useState<TranslationLanguageCode>("auto");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TextToIslResponse | null>(null);

  const handleTranslate = async (overrideText?: string, overrideLang?: TranslationLanguageCode) => {
    setError(null);
    const targetText = (overrideText ?? text).trim();
    const targetLang = overrideLang ?? language;
    if (!targetText) {
      setError("Please type or speak a message first.");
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
      setError("Voice input is unavailable in this browser. Type your message instead.");
      return;
    }
    const recognition = new Rec();
    const selected = LANGUAGES.find((l) => l.code === language);
    recognition.lang = selected?.speechLocale ?? "en-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) setText(transcript);
    };
    recognition.onerror = () => {
      setError("Voice input stopped or microphone access was denied.");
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">Try:</span>
        {QUICK_PHRASES.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setText(p.text);
              setLanguage(p.lang);
              void handleTranslate(p.text, p.lang);
            }}
            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-teal-50 hover:text-teal-800 whitespace-nowrap shrink-0 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-teal-950/60 dark:hover:text-teal-300"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <Languages className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
          <span className="sr-only">Language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as TranslationLanguageCode)}
            className="bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code} className="dark:bg-slate-900">
                {l.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={handleSpeech}
          disabled={listening}
          className={`ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
            listening
              ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          }`}
        >
          {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          {listening ? "Listening" : "Speak"}
        </button>

        {result && (
          <button
            type="button"
            onClick={() => void copyGlosses()}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied" : "Copy gloss"}
          </button>
        )}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="Type a sentence in English, Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Spanish, or French..."
        className="w-full resize-none rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder-slate-400 transition focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder-slate-500 dark:focus:border-teal-400"
      />

      <button
        type="button"
        onClick={() => void handleTranslate()}
        disabled={loading}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition-all duration-150 hover:bg-teal-800 active:scale-[0.99] disabled:opacity-55 dark:bg-teal-600 dark:hover:bg-teal-500"
      >
        {loading ? "Translating…" : "Translate to ISL Sequence"}
        {!loading && <ArrowRight className="h-4 w-4" />}
      </button>

      {error && (
        <div
          role="alert"
          className="animate-pop rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <IslVideoPlayer
        sentence={result?.source_text ?? ""}
        signItems={result?.sign_items ?? []}
      />

      <IslDictionaryDrawer
        onSelectGloss={(word) => {
          setText((prev) => (prev.trim() ? `${prev.trim()} ${word}` : word));
        }}
      />

      {result && (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {result.detected_language_name ? `Detected: ${result.detected_language_name} · ` : ""}
          {result.disclaimer}
        </p>
      )}
    </div>
  );
}
