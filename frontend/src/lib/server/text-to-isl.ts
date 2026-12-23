import manifestData from "../../../public/signs/manifest.json";

export type LanguageCode = "auto" | "en" | "hi";
export type MatchType = "exact" | "synonym" | "fingerspell" | "unavailable";

interface SignManifestEntry {
  source: string | null;
  video_url: string | null;
  category?: string;
}

const SIGN_MANIFEST: Record<string, SignManifestEntry> = (
  manifestData as { signs: Record<string, SignManifestEntry> }
).signs;

const EN_STOPWORDS = new Set([
  "a", "an", "the", "is", "am", "are", "was", "were", "be", "been", "being",
  "to", "of", "in", "on", "at", "for", "with", "by", "do", "does", "did",
  "will", "shall", "can", "could", "would", "should", "may", "might", "have",
  "has", "had", "your", "my", "our", "their", "this", "that", "these", "those",
  "kindly",
]);

const WH_WORDS = new Set(["WHAT", "WHERE", "WHEN", "WHO", "HOW", "WHY", "WHICH"]);
const NEG_WORDS = new Set(["NOT", "NO", "NEVER"]);
const PRONOUN_SUBJECTS = new Set(["I", "YOU", "WE", "HE", "SHE", "THEY", "STUDENT", "STAFF"]);
const COMMON_VERBS = new Set([
  "NEED", "WANT", "SUBMIT", "BRING", "WAIT", "GO", "COME", "HELP", "REQUEST",
  "APPLY", "SHOW", "GIVE", "TAKE", "REPEAT", "CHECK", "CONTACT", "VISIT",
  "FILL", "SIGN", "DOWNLOAD",
]);

const EN_PHRASES: Array<[string, string]> = [
  ["thank you", "THANK_YOU"],
  ["id card", "ID_CARD"],
  ["identity card", "ID_CARD"],
  ["bonafide certificate", "CERTIFICATE"],
  ["accessibility office", "OFFICE"],
];

const SYNONYM_MAP: Record<string, string> = {
  WANT: "NEED",
  REQUIRE: "NEED",
  REQUIRED: "NEED",
  ASSIST: "HELP",
  ASSISTANCE: "HELP",
  SUPPORT: "HELP",
  PAPER: "DOCUMENT",
  PAPERS: "DOCUMENT",
  DOCUMENTS: "DOCUMENT",
  PROOF: "DOCUMENT",
  APPLICATION: "FORM",
  REQUEST: "FORM",
  DESK: "OFFICE",
  COUNTER: "OFFICE",
  DEPARTMENT: "OFFICE",
  UNIVERSITY: "COLLEGE",
  CAMPUS: "COLLEGE",
  SIGN: "SIGNATURE",
  PHONE: "NUMBER",
  ID: "ID_CARD",
  HI: "HELLO",
  NAMASTE: "HELLO",
  THANKS: "THANK_YOU",
  STOP: "WAIT",
  HOLD: "WAIT",
  AGAIN: "REPEAT",
};

const HI_GLOSS_MAP: Record<string, string> = {
  "नमस्ते": "HELLO",
  "धन्यवाद": "THANK_YOU",
  "कृपया": "PLEASE",
  "मदद": "HELP",
  "सहायता": "HELP",
  "आप": "YOU",
  "तुम": "YOU",
  "मैं": "I",
  "मेरा": "I",
  "मेरी": "I",
  "क्या": "WHAT",
  "कहाँ": "WHERE",
  "कहां": "WHERE",
  "कब": "WHEN",
  "कैसे": "HOW",
  "कौन": "WHO",
  "कार्ड": "ID_CARD",
  "पहचान": "ID_CARD",
  "प्रमाणपत्र": "CERTIFICATE",
  "फॉर्म": "FORM",
  "दस्तावेज़": "DOCUMENT",
  "दस्तावेज": "DOCUMENT",
  "कागज": "DOCUMENT",
  "जमा": "SUBMIT",
  "प्रतीक्षा": "WAIT",
  "रुकें": "WAIT",
  "रुकिए": "WAIT",
  "जाओ": "GO",
  "जाइए": "GO",
  "आओ": "COME",
  "आइए": "COME",
  "चाहिए": "NEED",
  "लाएं": "BRING",
  "लाओ": "BRING",
  "कार्यालय": "OFFICE",
  "दफ्तर": "OFFICE",
  "बैंक": "BANK",
  "अस्पताल": "HOSPITAL",
  "हॉस्टल": "HOSTEL",
  "छात्रावास": "HOSTEL",
  "कॉलेज": "COLLEGE",
  "टिकट": "TICKET",
  "हाँ": "YES",
  "हां": "YES",
  "नहीं": "NO",
  "नही": "NOT",
  "आज": "TODAY",
  "कल": "TOMORROW",
  "सुबह": "MORNING",
  "नाम": "NAME",
  "नंबर": "NUMBER",
  "ईमेल": "EMAIL",
  "हस्ताक्षर": "SIGNATURE",
  "दोहराएं": "REPEAT",
};

const HI_STOPWORDS = new Set([
  "है", "हैं", "था", "थी", "थे", "का", "की", "के", "को", "में", "पर", "से",
  "और", "या", "यह", "वह", "एक", "जी", "करें", "करना", "करो", "कर", "दें", "दो",
]);

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const PUNCT_RE = /[^\p{L}\p{N}_\s\u0900-\u097F]/gu;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectLanguage(text: string, requested: LanguageCode): "en" | "hi" {
  if (requested === "en" || requested === "hi") return requested;
  return DEVANAGARI_RE.test(text) ? "hi" : "en";
}

function reorderEnglishSov(tokens: string[]): string[] {
  const subjects: string[] = [];
  const objects: string[] = [];
  const verbs: string[] = [];
  const negs: string[] = [];
  const whs: string[] = [];

  for (const tok of tokens) {
    if (WH_WORDS.has(tok)) whs.push(tok);
    else if (NEG_WORDS.has(tok)) negs.push(tok);
    else if (PRONOUN_SUBJECTS.has(tok) && subjects.length === 0) subjects.push(tok);
    else if (COMMON_VERBS.has(tok)) verbs.push(tok);
    else objects.push(tok);
  }
  return [...subjects, ...objects, ...verbs, ...negs, ...whs];
}

function processEnglish(text: string): { normalized: string; glosses: string[] } {
  let lowered = text.toLowerCase().trim();
  for (const [phrase, replacement] of EN_PHRASES) {
    lowered = lowered.replace(
      new RegExp(`\\b${escapeRegex(phrase)}\\b`, "g"),
      replacement.toLowerCase()
    );
  }
  const cleaned = lowered.replace(PUNCT_RE, " ");
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const kept = rawTokens.filter((t) => !EN_STOPWORDS.has(t)).map((t) => t.toUpperCase());
  return { normalized: kept.join(" "), glosses: reorderEnglishSov(kept) };
}

function processHindi(text: string): { normalized: string; glosses: string[] } {
  const cleaned = text.trim().replace(PUNCT_RE, " ");
  const rawTokens = cleaned.split(/\s+/).filter((t) => t && !HI_STOPWORDS.has(t));
  const glosses: string[] = [];
  const whs: string[] = [];

  for (const tok of rawTokens) {
    const mapped = HI_GLOSS_MAP[tok] ?? tok.toUpperCase();
    if (WH_WORDS.has(mapped)) whs.push(mapped);
    else glosses.push(mapped);
  }
  return { normalized: rawTokens.join(" "), glosses: [...glosses, ...whs] };
}

function mapGlossToSign(gloss: string) {
  if (gloss in SIGN_MANIFEST) {
    const entry = SIGN_MANIFEST[gloss];
    return {
      gloss,
      original_token: gloss,
      match_type: "exact" as MatchType,
      source: entry.source,
      video_url: entry.video_url,
      asset_available: Boolean(entry.video_url),
      letters: [] as string[],
    };
  }

  const syn = SYNONYM_MAP[gloss];
  if (syn && syn in SIGN_MANIFEST) {
    const entry = SIGN_MANIFEST[syn];
    return {
      gloss: syn,
      original_token: gloss,
      match_type: "synonym" as MatchType,
      source: entry.source,
      video_url: entry.video_url,
      asset_available: Boolean(entry.video_url),
      letters: [] as string[],
    };
  }

  if (/^[A-Z0-9_]+$/.test(gloss)) {
    const letters = gloss.replaceAll("_", "").split("").filter((ch) => /[A-Z0-9]/.test(ch));
    return {
      gloss,
      original_token: gloss,
      match_type: "fingerspell" as MatchType,
      source: "FINGERSPELL_FALLBACK",
      video_url: null,
      asset_available: false,
      letters,
    };
  }

  return {
    gloss,
    original_token: gloss,
    match_type: "unavailable" as MatchType,
    source: null,
    video_url: null,
    asset_available: false,
    letters: [] as string[],
  };
}

export function translateTextToIsl(text: string, language: LanguageCode = "auto") {
  const cleanedInput = text.trim();
  if (!cleanedInput) {
    throw new Error("Input text must not be empty.");
  }

  const lang = detectLanguage(cleanedInput, language);
  const { normalized, glosses } =
    lang === "hi" ? processHindi(cleanedInput) : processEnglish(cleanedInput);
  const signItems = glosses.map((g) => mapGlossToSign(g));

  return {
    source_text: cleanedInput,
    detected_language: lang,
    normalized_text: normalized,
    gloss_sequence: signItems.map((i) => i.gloss),
    sign_items: signItems,
    nlp_engine:
      lang === "hi"
        ? "hindi-sov-rules (local fallback)"
        : "english-sov-rules (local fallback)",
    disclaimer:
      "Baseline deterministic SOV gloss transformation. ISL is a full natural " +
      "language with its own grammar and regional variation; treat output as " +
      "an assistive visual sequence rather than a complete linguistic translation.",
  };
}
