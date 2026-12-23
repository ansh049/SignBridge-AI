import manifestData from "../../../public/signs/manifest.json";

export type LanguageCode =
  | "auto"
  | "en"
  | "hi"
  | "bn"
  | "ta"
  | "te"
  | "mr"
  | "gu"
  | "kn"
  | "ml"
  | "pa"
  | "ur"
  | "es"
  | "fr";

export type MatchType = "exact" | "synonym" | "fingerspell" | "unavailable";

interface SignManifestEntry {
  source: string | null;
  video_url: string | null;
  category?: string;
}

export const LANGUAGE_NAMES: Record<Exclude<LanguageCode, "auto">, string> = {
  en: "English",
  hi: "Hindi (हिन्दी)",
  bn: "Bengali (বাংলা)",
  ta: "Tamil (தமிழ்)",
  te: "Telugu (తెలుగు)",
  mr: "Marathi (मराठी)",
  gu: "Gujarati (ગુજરાતી)",
  kn: "Kannada (ಕನ್ನಡ)",
  ml: "Malayalam (മലയാളം)",
  pa: "Punjabi (ਪੰਜਾਬੀ)",
  ur: "Urdu (اردو)",
  es: "Spanish (Español)",
  fr: "French (Français)",
};

export const VALID_LANG_CODES = new Set<string>(Object.keys(LANGUAGE_NAMES));

const SIGN_MANIFEST: Record<string, SignManifestEntry> = (
  manifestData as { signs: Record<string, SignManifestEntry> }
).signs;

const WH_WORDS = new Set(["WHAT", "WHERE", "WHEN", "WHO", "HOW", "WHY", "WHICH"]);
const NEG_WORDS = new Set(["NOT", "NO", "NEVER"]);
const PRONOUN_SUBJECTS = new Set(["I", "YOU", "WE", "HE", "SHE", "THEY", "STUDENT", "STAFF"]);
const COMMON_VERBS = new Set([
  "NEED", "WANT", "SUBMIT", "BRING", "WAIT", "GO", "COME", "HELP", "REQUEST",
  "APPLY", "SHOW", "GIVE", "TAKE", "REPEAT", "CHECK", "CONTACT", "VISIT",
  "FILL", "SIGN", "DOWNLOAD",
]);

const EN_STOPWORDS = new Set([
  "a", "an", "the", "is", "am", "are", "was", "were", "be", "been", "being",
  "to", "of", "in", "on", "at", "for", "with", "by", "do", "does", "did",
  "will", "shall", "can", "could", "would", "should", "may", "might", "have",
  "has", "had", "your", "my", "our", "their", "this", "that", "these", "those",
  "kindly",
]);

const EN_PHRASES: Array<[string, string]> = [
  ["thank you", "THANK_YOU"],
  ["id card", "ID_CARD"],
  ["identity card", "ID_CARD"],
  ["bonafide certificate", "CERTIFICATE"],
  ["accessibility office", "OFFICE"],
];

const SYNONYM_MAP: Record<string, string> = {
  WANT: "NEED", REQUIRE: "NEED", REQUIRED: "NEED",
  ASSIST: "HELP", ASSISTANCE: "HELP", SUPPORT: "HELP",
  PAPER: "DOCUMENT", PAPERS: "DOCUMENT", DOCUMENTS: "DOCUMENT", PROOF: "DOCUMENT",
  APPLICATION: "FORM", REQUEST: "FORM",
  DESK: "OFFICE", COUNTER: "OFFICE", DEPARTMENT: "OFFICE",
  UNIVERSITY: "COLLEGE", CAMPUS: "COLLEGE",
  SIGN: "SIGNATURE", PHONE: "NUMBER", ID: "ID_CARD",
  HI: "HELLO", NAMASTE: "HELLO", THANKS: "THANK_YOU",
  STOP: "WAIT", HOLD: "WAIT", AGAIN: "REPEAT",
};

const MULTI_GLOSS_MAPS: Record<string, Record<string, string>> = {
  hi: {
    "नमस्ते": "HELLO", "धन्यवाद": "THANK_YOU", "कृपया": "PLEASE",
    "मदद": "HELP", "सहायता": "HELP", "आप": "YOU", "तुम": "YOU",
    "मैं": "I", "मेरा": "I", "मेरी": "I", "क्या": "WHAT",
    "कहाँ": "WHERE", "कहां": "WHERE", "कब": "WHEN", "कैसे": "HOW", "कौन": "WHO",
    "कार्ड": "ID_CARD", "पहचान": "ID_CARD", "प्रमाणपत्र": "CERTIFICATE",
    "फॉर्म": "FORM", "दस्तावेज़": "DOCUMENT", "दस्तावेज": "DOCUMENT", "कागज": "DOCUMENT",
    "जमा": "SUBMIT", "प्रतीक्षा": "WAIT", "रुकें": "WAIT", "रुकिए": "WAIT",
    "जाओ": "GO", "जाइए": "GO", "आओ": "COME", "आइए": "COME",
    "चाहिए": "NEED", "लाएं": "BRING", "लाओ": "BRING",
    "कार्यालय": "OFFICE", "दफ्तर": "OFFICE", "बैंक": "BANK", "अस्पताल": "HOSPITAL",
    "हॉस्टल": "HOSTEL", "छात्रावास": "HOSTEL", "कॉलेज": "COLLEGE", "टिकट": "TICKET",
    "हाँ": "YES", "हां": "YES", "नहीं": "NO", "नही": "NOT",
    "आज": "TODAY", "कल": "TOMORROW", "सुबह": "MORNING",
    "नाम": "NAME", "नंबर": "NUMBER", "ईमेल": "EMAIL", "हस्ताक्षर": "SIGNATURE", "दोहराएं": "REPEAT",
  },
  bn: {
    "নমস্কার": "HELLO", "ধন্যবাদ": "THANK_YOU", "অনুগ্রহ": "PLEASE", "দয়া": "PLEASE",
    "সাহায্য": "HELP", "আপনি": "YOU", "আমি": "I", "কী": "WHAT", "কোথায়": "WHERE",
    "কখন": "WHEN", "কীভাবে": "HOW", "ফর্ম": "FORM", "নথি": "DOCUMENT", "জমা": "SUBMIT",
    "অপেক্ষা": "WAIT", "অফিস": "OFFICE", "ব্যাংক": "BANK", "হাসপাতাল": "HOSPITAL",
    "হোস্টেল": "HOSTEL", "কলেজ": "COLLEGE", "টিকিট": "TICKET", "হ্যাঁ": "YES", "না": "NO",
    "আজ": "TODAY", "আগামীকাল": "TOMORROW", "নাম": "NAME", "নম্বর": "NUMBER",
    "কার্ড": "ID_CARD", "সনদপত্র": "CERTIFICATE", "প্রয়োজন": "NEED", "স্বাক্ষর": "SIGNATURE",
  },
  ta: {
    "வணக்கம்": "HELLO", "நன்றி": "THANK_YOU", "தயவுசெய்து": "PLEASE", "தயவு": "PLEASE",
    "உதவி": "HELP", "நீங்கள்": "YOU", "நான்": "I", "என்ன": "WHAT", "எங்கே": "WHERE",
    "எப்போது": "WHEN", "எப்படி": "HOW", "படிவம்": "FORM", "ஆவணம்": "DOCUMENT",
    "சமர்ப்பிக்க": "SUBMIT", "காத்திருங்கள்": "WAIT", "அலுவலகம்": "OFFICE",
    "வங்கி": "BANK", "மருத்துவமனை": "HOSPITAL", "விடுதி": "HOSTEL", "கல்லூரி": "COLLEGE",
    "டிக்கெட்": "TICKET", "ஆம்": "YES", "இல்லை": "NO", "இன்று": "TODAY", "நாளை": "TOMORROW",
    "பெயர்": "NAME", "எண்": "NUMBER", "அட்டை": "ID_CARD", "சான்றிதழ்": "CERTIFICATE",
    "தேவை": "NEED", "கையொப்பம்": "SIGNATURE",
  },
  te: {
    "నమస్కారం": "HELLO", "ధన్యవాదాలు": "THANK_YOU", "దయచేసి": "PLEASE", "సహాయం": "HELP",
    "మీరు": "YOU", "నేను": "I", "ఏమి": "WHAT", "ఎక్కడ": "WHERE", "ఎప్పుడు": "WHEN",
    "ఎలా": "HOW", "ఫారమ్": "FORM", "పత్రం": "DOCUMENT", "సమర్పించండి": "SUBMIT",
    "వేచి": "WAIT", "కార్యాలయం": "OFFICE", "బ్యాంక్": "BANK", "ఆసుపత్రి": "HOSPITAL",
    "హాస్టల్": "HOSTEL", "కళాశాల": "COLLEGE", "టికెట్": "TICKET", "అవును": "YES", "కాదు": "NO",
    "ఈరోజు": "TODAY", "రేపు": "TOMORROW", "పేరు": "NAME", "సంఖ్య": "NUMBER",
    "కార్డు": "ID_CARD", "సర్టిఫికెట్": "CERTIFICATE", "అవసరం": "NEED", "సంతకం": "SIGNATURE",
  },
  mr: {
    "नमस्कार": "HELLO", "धन्यवाद": "THANK_YOU", "कृपया": "PLEASE", "मदत": "HELP",
    "तुम्ही": "YOU", "मी": "I", "काय": "WHAT", "कुठे": "WHERE", "कधी": "WHEN",
    "कसे": "HOW", "फॉर्म": "FORM", "कागदपत्रे": "DOCUMENT", "सादर": "SUBMIT",
    "थांबा": "WAIT", "कार्यालय": "OFFICE", "बँक": "BANK", "रुग्णालय": "HOSPITAL",
    "वसतिगृह": "HOSTEL", "महाविद्यालय": "COLLEGE", "तिकीट": "TICKET", "होय": "YES",
    "नाही": "NO", "आज": "TODAY", "उद्या": "TOMORROW", "नाव": "NAME", "क्रमांक": "NUMBER",
    "कार्ड": "ID_CARD", "प्रमाणपत्र": "CERTIFICATE", "हवे": "NEED", "स्वाक्षरी": "SIGNATURE",
  },
  gu: {
    "નમસ્તે": "HELLO", "આભાર": "THANK_YOU", "કૃપા": "PLEASE", "મદદ": "HELP",
    "તમે": "YOU", "હું": "I", "શું": "WHAT", "ક્યાં": "WHERE", "ક્યારે": "WHEN",
    "કેવી": "HOW", "ફોર્મ": "FORM", "દસ્તાવેજ": "DOCUMENT", "સબમિટ": "SUBMIT",
    "રાહ": "WAIT", "ઓફિસ": "OFFICE", "બેંક": "BANK", "હોસ્પિટલ": "HOSPITAL",
    "હોસ્ટેલ": "HOSTEL", "કોલેજ": "COLLEGE", "ટિકિટ": "TICKET", "હા": "YES", "ના": "NO",
    "આજે": "TODAY", "કાલે": "TOMORROW", "નામ": "NAME", "નંબર": "NUMBER",
    "કાર્ડ": "ID_CARD", "પ્રમાણપત્ર": "CERTIFICATE", "જરૂર": "NEED", "સહી": "SIGNATURE",
  },
  kn: {
    "ನಮಸ್ಕಾರ": "HELLO", "ಧನ್ಯವಾದಗಳು": "THANK_YOU", "ದಯವಿಟ್ಟು": "PLEASE", "ಸಹಾಯ": "HELP",
    "ನೀವು": "YOU", "ನಾನು": "I", "ಏನು": "WHAT", "ಎಲ್ಲಿ": "WHERE", "ಯಾವಾಗ": "WHEN",
    "ಹೇಗೆ": "HOW", "ಫಾರ್ಮ್": "FORM", "ದಾಖಲೆ": "DOCUMENT", "ಸಲ್ಲಿಸಿ": "SUBMIT",
    "ಕಾಯಿರಿ": "WAIT", "ಕಚೇರಿ": "OFFICE", "ಬ್ಯಾಂಕ್": "BANK", "ಆಸ್ಪತ್ರೆ": "HOSPITAL",
    "ಹಾಸ್ಟೆಲ್": "HOSTEL", "ಕಾಲೇಜು": "COLLEGE", "ಟಿಕೆಟ್": "TICKET", "ಹೌದು": "YES",
    "ಇಲ್ಲ": "NO", "ಇಂದು": "TODAY", "ನಾಳೆ": "TOMORROW", "ಹೆಸರು": "NAME", "ಸಂಖ್ಯೆ": "NUMBER",
    "ಕಾರ್ಡ್": "ID_CARD", "ಪ್ರಮಾಣಪತ್ರ": "CERTIFICATE", "ಅಗತ್ಯ": "NEED", "ಸಹಿ": "SIGNATURE",
  },
  ml: {
    "നമസ്കാരം": "HELLO", "നന്ദി": "THANK_YOU", "ദയവായി": "PLEASE", "സഹായം": "HELP",
    "നിങ്ങൾ": "YOU", "ഞാൻ": "I", "എന്ത്": "WHAT", "എവിടെ": "WHERE", "എപ്പോൾ": "WHEN",
    "എങ്ങനെ": "HOW", "ഫോം": "FORM", "രേഖ": "DOCUMENT", "സമർപ്പിക്കുക": "SUBMIT",
    "കാത്തിരിക്കുക": "WAIT", "ഓഫീസ്": "OFFICE", "ബാങ്ക്": "BANK", "ആശുപത്രി": "HOSPITAL",
    "ഹോസ്റ്റൽ": "HOSTEL", "കോളേജ്": "COLLEGE", "ടിക്കറ്റ്": "TICKET", "അതെ": "YES",
    "ഇല്ല": "NO", "ഇന്ന്": "TODAY", "നാളെ": "TOMORROW", "പേര്": "NAME", "നമ്പർ": "NUMBER",
    "കാർഡ്": "ID_CARD", "സർട്ടിഫിക്കറ്റ്": "CERTIFICATE", "ആവശ്യം": "NEED", "ഒപ്പ്": "SIGNATURE",
  },
  pa: {
    "ਸਤ": "HELLO", "ਧੰਨਵਾਦ": "THANK_YOU", "ਕਿਰਪਾ": "PLEASE", "ਮਦਦ": "HELP",
    "ਤੁਸੀਂ": "YOU", "ਮੈਂ": "I", "ਕੀ": "WHAT", "ਕਿੱਥੇ": "WHERE", "ਕਦੋਂ": "WHEN",
    "ਕਿਵੇਂ": "HOW", "ਫਾਰਮ": "FORM", "ਦਸਤਾਵੇਜ਼": "DOCUMENT", "ਜਮ੍ਹਾਂ": "SUBMIT",
    "ਉਡੀਕ": "WAIT", "ਦਫ਼ਤਰ": "OFFICE", "ਬੈਂਕ": "BANK", "ਹਸਪਤਾਲ": "HOSPITAL",
    "ਹੋਸਟਲ": "HOSTEL", "ਕਾਲਜ": "COLLEGE", "ਟਿਕਟ": "TICKET", "ਹਾਂ": "YES", "ਨਹੀਂ": "NO",
    "ਅੱਜ": "TODAY", "ਕੱਲ੍ਹ": "TOMORROW", "ਨਾਮ": "NAME", "ਨੰਬਰ": "NUMBER",
    "ਕਾਰਡ": "ID_CARD", "ਸਰਟੀਫਿਕੇਟ": "CERTIFICATE", "ਲੋੜ": "NEED", "ਦਸਤਖ਼ਤ": "SIGNATURE",
  },
  ur: {
    "سلام": "HELLO", "شکریہ": "THANK_YOU", "برائے": "PLEASE", "مدد": "HELP",
    "آپ": "YOU", "میں": "I", "کیا": "WHAT", "کہاں": "WHERE", "کب": "WHEN",
    "کیسے": "HOW", "فارم": "FORM", "دستاویز": "DOCUMENT", "جمع": "SUBMIT",
    "انتظار": "WAIT", "دفتر": "OFFICE", "بینک": "BANK", "ہسپتال": "HOSPITAL",
    "ہاسٹل": "HOSTEL", "کالج": "COLLEGE", "ٹکٹ": "TICKET", "ہاں": "YES", "نہیں": "NO",
    "آج": "TODAY", "کل": "TOMORROW", "نام": "NAME", "نمبر": "NUMBER",
    "کارڈ": "ID_CARD", "سرٹیفکیٹ": "CERTIFICATE", "ضرورت": "NEED", "دستخط": "SIGNATURE",
  },
  es: {
    "hola": "HELLO", "gracias": "THANK_YOU", "favor": "PLEASE", "ayuda": "HELP",
    "usted": "YOU", "yo": "I", "qué": "WHAT", "dónde": "WHERE", "cuándo": "WHEN",
    "cómo": "HOW", "formulario": "FORM", "documento": "DOCUMENT", "enviar": "SUBMIT",
    "espera": "WAIT", "espere": "WAIT", "oficina": "OFFICE", "banco": "BANK",
    "hospital": "HOSPITAL", "residencia": "HOSTEL", "colegio": "COLLEGE", "boleto": "TICKET",
    "sí": "YES", "no": "NO", "hoy": "TODAY", "mañana": "TOMORROW", "nombre": "NAME",
    "número": "NUMBER", "tarjeta": "ID_CARD", "certificado": "CERTIFICATE",
    "necesito": "NEED", "firma": "SIGNATURE", "repetir": "REPEAT",
  },
  fr: {
    "bonjour": "HELLO", "merci": "THANK_YOU", "plait": "PLEASE", "plaît": "PLEASE",
    "aide": "HELP", "vous": "YOU", "je": "I", "quoi": "WHAT", "où": "WHERE",
    "quand": "WHEN", "comment": "HOW", "formulaire": "FORM", "document": "DOCUMENT",
    "soumettre": "SUBMIT", "attendez": "WAIT", "bureau": "OFFICE", "banque": "BANK",
    "hôpital": "HOSPITAL", "internat": "HOSTEL", "université": "COLLEGE", "billet": "TICKET",
    "oui": "YES", "non": "NO", "aujourd'hui": "TODAY", "demain": "TOMORROW",
    "nom": "NAME", "numéro": "NUMBER", "carte": "ID_CARD", "certificat": "CERTIFICATE",
    "besoin": "NEED", "signature": "SIGNATURE", "répéter": "REPEAT",
  },
};

const MULTI_STOPWORDS: Record<string, Set<string>> = {
  hi: new Set(["है", "हैं", "था", "थी", "थे", "का", "की", "के", "को", "में", "पर", "से", "और", "या", "यह", "वह", "एक", "जी", "करें", "करना", "करो", "कर", "दें", "दो"]),
  es: new Set(["el", "la", "los", "las", "un", "una", "por", "de", "del", "en", "con", "para", "mi", "tu", "su", "es", "y"]),
  fr: new Set(["le", "la", "les", "un", "une", "des", "de", "du", "et", "en", "pour", "s'il", "mon", "ma", "votre", "est"]),
};

const PUNCT_RE = /[^\p{L}\p{N}_\s]/gu;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectLanguage(text: string, requested: LanguageCode): Exclude<LanguageCode, "auto"> {
  if (requested !== "auto" && VALID_LANG_CODES.has(requested)) return requested;
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa";
  if (/[\u0600-\u06FF]/.test(text)) return "ur";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[ñáéíóú¿¡]/i.test(text) || /\b(hola|gracias|por favor|formulario|oficina)\b/i.test(text)) return "es";
  if (/[çœàâêîôûèéëï]/i.test(text) || /\b(bonjour|merci|formulaire|bureau)\b/i.test(text)) return "fr";
  return "en";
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
    lowered = lowered.replace(new RegExp(`\\b${escapeRegex(phrase)}\\b`, "g"), replacement.toLowerCase());
  }
  const cleaned = lowered.replace(PUNCT_RE, " ");
  const rawTokens = cleaned.split(/\s+/).filter(Boolean);
  const kept = rawTokens.filter((t) => !EN_STOPWORDS.has(t)).map((t) => t.toUpperCase());
  return { normalized: kept.join(" "), glosses: reorderEnglishSov(kept) };
}

function processMultilingual(text: string, lang: Exclude<LanguageCode, "auto">): { normalized: string; glosses: string[] } {
  const map = MULTI_GLOSS_MAPS[lang] ?? {};
  const stops = MULTI_STOPWORDS[lang] ?? new Set<string>();
  const cleaned = text.trim().replace(PUNCT_RE, " ");
  const rawTokens = cleaned.split(/\s+/).filter((t) => t && !stops.has(t.toLowerCase()));
  const glosses: string[] = [];
  const whs: string[] = [];

  for (const tok of rawTokens) {
    const mapped = map[tok] ?? map[tok.toLowerCase()] ?? tok.toUpperCase();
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
    lang === "en" ? processEnglish(cleanedInput) : processMultilingual(cleanedInput, lang);
  const signItems = glosses.map((g) => mapGlossToSign(g));

  return {
    source_text: cleanedInput,
    detected_language: lang,
    detected_language_name: LANGUAGE_NAMES[lang],
    normalized_text: normalized,
    gloss_sequence: signItems.map((i) => i.gloss),
    sign_items: signItems,
    nlp_engine: `${lang}-sov-rules (multilingual baseline)`,
    disclaimer:
      "Baseline deterministic SOV gloss transformation across 13 supported languages. ISL is a full natural language with its own grammar and regional variation; treat output as an assistive visual sequence.",
  };
}
