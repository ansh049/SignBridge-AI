"""Multilingual text-to-ISL gloss reverse-translation service (13 languages + auto).

Supported languages:
  English (en), Hindi (hi), Bengali (bn), Tamil (ta), Telugu (te), Marathi (mr),
  Gujarati (gu), Kannada (kn), Malayalam (ml), Punjabi (pa), Urdu (ur),
  Spanish (es), French (fr).

LINGUISTIC LIMITATION:
Indian Sign Language (ISL) is a natural visual language with its own grammar,
non-manual markers, and regional variation. This module provides a deterministic
baseline gloss transformation with controlled synonym and fingerspelling fallbacks.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Literal

LanguageCode = Literal[
    "auto", "en", "hi", "bn", "ta", "te", "mr", "gu", "kn", "ml", "pa", "ur", "es", "fr"
]
MatchType = Literal["exact", "synonym", "fingerspell", "unavailable"]

LANGUAGE_NAMES: dict[str, str] = {
    "en": "English",
    "hi": "Hindi (हिन्दी)",
    "bn": "Bengali (বাংলা)",
    "ta": "Tamil (தமிழ்)",
    "te": "Telugu (తెలుగు)",
    "mr": "Marathi (मराठी)",
    "gu": "Gujarati (ગુજરાતી)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "ml": "Malayalam (മലയാളം)",
    "pa": "Punjabi (ਪੰਜਾਬੀ)",
    "ur": "Urdu (اردو)",
    "es": "Spanish (Español)",
    "fr": "French (Français)",
}

DEFAULT_MANIFEST_PATH = (
    Path(__file__).resolve().parents[3] / "frontend" / "public" / "signs" / "manifest.json"
)

EN_STOPWORDS = frozenset(
    {
        "a", "an", "the", "is", "am", "are", "was", "were", "be", "been", "being",
        "to", "of", "in", "on", "at", "for", "with", "by", "do", "does", "did",
        "will", "shall", "can", "could", "would", "should", "may", "might", "have",
        "has", "had", "your", "my", "our", "their", "this", "that", "these", "those",
        "kindly",
    }
)

WH_WORDS = frozenset({"WHAT", "WHERE", "WHEN", "WHO", "HOW", "WHY", "WHICH"})
NEG_WORDS = frozenset({"NOT", "NO", "NEVER"})
PRONOUN_SUBJECTS = frozenset({"I", "YOU", "WE", "HE", "SHE", "THEY", "STUDENT", "STAFF"})
COMMON_VERBS = frozenset(
    {
        "NEED", "WANT", "SUBMIT", "BRING", "WAIT", "GO", "COME", "HELP", "REQUEST",
        "APPLY", "SHOW", "GIVE", "TAKE", "REPEAT", "CHECK", "CONTACT", "VISIT",
        "FILL", "SIGN", "DOWNLOAD",
    }
)

EN_PHRASES: tuple[tuple[str, str], ...] = (
    ("thank you", "THANK_YOU"),
    ("id card", "ID_CARD"),
    ("identity card", "ID_CARD"),
    ("bonafide certificate", "CERTIFICATE"),
    ("accessibility office", "OFFICE"),
)

SYNONYM_MAP: dict[str, str] = {
    "WANT": "NEED", "REQUIRE": "NEED", "REQUIRED": "NEED",
    "ASSIST": "HELP", "ASSISTANCE": "HELP", "SUPPORT": "HELP",
    "PAPER": "DOCUMENT", "PAPERS": "DOCUMENT", "DOCUMENTS": "DOCUMENT", "PROOF": "DOCUMENT",
    "APPLICATION": "FORM", "REQUEST": "FORM",
    "DESK": "OFFICE", "COUNTER": "OFFICE", "DEPARTMENT": "OFFICE",
    "UNIVERSITY": "COLLEGE", "CAMPUS": "COLLEGE",
    "SIGN": "SIGNATURE", "PHONE": "NUMBER", "ID": "ID_CARD",
    "HI": "HELLO", "NAMASTE": "HELLO", "THANKS": "THANK_YOU",
    "STOP": "WAIT", "HOLD": "WAIT", "AGAIN": "REPEAT",
}

MULTI_GLOSS_MAPS: dict[str, dict[str, str]] = {
    "hi": {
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
    "bn": {
        "নমস্কার": "HELLO", "ধন্যবাদ": "THANK_YOU", "অনুগ্রহ": "PLEASE", "দয়া": "PLEASE",
        "সাহায্য": "HELP", "আপনি": "YOU", "আমি": "I", "কী": "WHAT", "কোথায়": "WHERE",
        "কখন": "WHEN", "কীভাবে": "HOW", "ফর্ম": "FORM", "নথি": "DOCUMENT", "জমা": "SUBMIT",
        "অপেক্ষা": "WAIT", "অফিস": "OFFICE", "ব্যাংক": "BANK", "হাসপাতাল": "HOSPITAL",
        "হোস্টেল": "HOSTEL", "কলেজ": "COLLEGE", "টিকিট": "TICKET", "হ্যাঁ": "YES", "না": "NO",
        "আজ": "TODAY", "আগামীকাল": "TOMORROW", "নাম": "NAME", "নম্বর": "NUMBER",
        "কার্ড": "ID_CARD", "সনদপত্র": "CERTIFICATE", "প্রয়োজন": "NEED", "স্বাক্ষর": "SIGNATURE",
    },
    "ta": {
        "வணக்கம்": "HELLO", "நன்றி": "THANK_YOU", "தயவுசெய்து": "PLEASE", "தயவு": "PLEASE",
        "உதவி": "HELP", "நீங்கள்": "YOU", "நான்": "I", "என்ன": "WHAT", "எங்கே": "WHERE",
        "எப்போது": "WHEN", "எப்படி": "HOW", "படிவம்": "FORM", "ஆவணம்": "DOCUMENT",
        "சமர்ப்பிக்க": "SUBMIT", "காத்திருங்கள்": "WAIT", "அலுவலகம்": "OFFICE",
        "வங்கி": "BANK", "மருத்துவமனை": "HOSPITAL", "விடுதி": "HOSTEL", "கல்லூரி": "COLLEGE",
        "டிக்கெட்": "TICKET", "ஆம்": "YES", "இல்லை": "NO", "இன்று": "TODAY", "நாளை": "TOMORROW",
        "பெயர்": "NAME", "எண்": "NUMBER", "அட்டை": "ID_CARD", "சான்றிதழ்": "CERTIFICATE",
        "தேவை": "NEED", "கையொப்பம்": "SIGNATURE",
    },
    "te": {
        "నమస్కారం": "HELLO", "ధన్యవాదాలు": "THANK_YOU", "దయచేసి": "PLEASE", "సహాయం": "HELP",
        "మీరు": "YOU", "నేను": "I", "ఏమి": "WHAT", "ఎక్కడ": "WHERE", "ఎప్పుడు": "WHEN",
        "ఎలా": "HOW", "ఫారమ్": "FORM", "పత్రం": "DOCUMENT", "సమర్పించండి": "SUBMIT",
        "వేచి": "WAIT", "కార్యాలయం": "OFFICE", "బ్యాంక్": "BANK", "ఆసుపత్రి": "HOSPITAL",
        "హాస్టల్": "HOSTEL", "కళాశాల": "COLLEGE", "టికెట్": "TICKET", "అవును": "YES", "కాదు": "NO",
        "ఈరోజు": "TODAY", "రేపు": "TOMORROW", "పేరు": "NAME", "సంఖ్య": "NUMBER",
        "కార్డు": "ID_CARD", "సర్టిఫికెట్": "CERTIFICATE", "అవసరం": "NEED", "సంతకం": "SIGNATURE",
    },
    "mr": {
        "नमस्कार": "HELLO", "धन्यवाद": "THANK_YOU", "कृपया": "PLEASE", "मदत": "HELP",
        "तुम्ही": "YOU", "मी": "I", "काय": "WHAT", "कुठे": "WHERE", "कधी": "WHEN",
        "कसे": "HOW", "फॉर्म": "FORM", "कागदपत्रे": "DOCUMENT", "सादर": "SUBMIT",
        "थांबा": "WAIT", "कार्यालय": "OFFICE", "बँक": "BANK", "रुग्णालय": "HOSPITAL",
        "वसतिगृह": "HOSTEL", "महाविद्यालय": "COLLEGE", "तिकीट": "TICKET", "होय": "YES",
        "नाही": "NO", "आज": "TODAY", "उद्या": "TOMORROW", "नाव": "NAME", "क्रमांक": "NUMBER",
        "कार्ड": "ID_CARD", "प्रमाणपत्र": "CERTIFICATE", "हवे": "NEED", "स्वाक्षरी": "SIGNATURE",
    },
    "gu": {
        "નમસ્તે": "HELLO", "આભાર": "THANK_YOU", "કૃપા": "PLEASE", "મદદ": "HELP",
        "તમે": "YOU", "હું": "I", "શું": "WHAT", "ક્યાં": "WHERE", "ક્યારે": "WHEN",
        "કેવી": "HOW", "ફોર્મ": "FORM", "દસ્તાવેજ": "DOCUMENT", "સબમિટ": "SUBMIT",
        "રાહ": "WAIT", "ઓફિસ": "OFFICE", "બેંક": "BANK", "હોસ્પિટલ": "HOSPITAL",
        "હોસ્ટેલ": "HOSTEL", "કોલેજ": "COLLEGE", "ટિકિટ": "TICKET", "હા": "YES", "ના": "NO",
        "આજે": "TODAY", "કાલે": "TOMORROW", "નામ": "NAME", "નંબર": "NUMBER",
        "કાર્ડ": "ID_CARD", "પ્રમાણપત્ર": "CERTIFICATE", "જરૂર": "NEED", "સહી": "SIGNATURE",
    },
    "kn": {
        "ನಮಸ್ಕಾರ": "HELLO", "ಧನ್ಯವಾದಗಳು": "THANK_YOU", "ದಯವಿಟ್ಟು": "PLEASE", "ಸಹಾಯ": "HELP",
        "ನೀವು": "YOU", "ನಾನು": "I", "ಏನು": "WHAT", "ಎಲ್ಲಿ": "WHERE", "ಯಾವಾಗ": "WHEN",
        "ಹೇಗೆ": "HOW", "ಫಾರ್ಮ್": "FORM", "ದಾಖಲೆ": "DOCUMENT", "ಸಲ್ಲಿಸಿ": "SUBMIT",
        "ಕಾಯಿರಿ": "WAIT", "ಕಚೇರಿ": "OFFICE", "ಬ್ಯಾಂಕ್": "BANK", "ಆಸ್ಪತ್ರೆ": "HOSPITAL",
        "ಹಾಸ್ಟೆಲ್": "HOSTEL", "ಕಾಲೇಜು": "COLLEGE", "ಟಿಕೆಟ್": "TICKET", "ಹೌದು": "YES",
        "ಇಲ್ಲ": "NO", "ಇಂದು": "TODAY", "ನಾಳೆ": "TOMORROW", "ಹೆಸರು": "NAME", "ಸಂಖ್ಯೆ": "NUMBER",
        "ಕಾರ್ಡ್": "ID_CARD", "ಪ್ರಮಾಣಪತ್ರ": "CERTIFICATE", "ಅಗತ್ಯ": "NEED", "ಸಹಿ": "SIGNATURE",
    },
    "ml": {
        "നമസ്കാരം": "HELLO", "നന്ദി": "THANK_YOU", "ദയവായി": "PLEASE", "സഹായം": "HELP",
        "നിങ്ങൾ": "YOU", "ഞാൻ": "I", "എന്ത്": "WHAT", "എവിടെ": "WHERE", "എപ്പോൾ": "WHEN",
        "എങ്ങനെ": "HOW", "ഫോം": "FORM", "രേഖ": "DOCUMENT", "സമർപ്പിക്കുക": "SUBMIT",
        "കാത്തിരിക്കുക": "WAIT", "ഓഫീസ്": "OFFICE", "ബാങ്ക്": "BANK", "ആശുപത്രി": "HOSPITAL",
        "ഹോസ്റ്റൽ": "HOSTEL", "കോളേജ്": "COLLEGE", "ടിക്കറ്റ്": "TICKET", "അതെ": "YES",
        "ഇല്ല": "NO", "ഇന്ന്": "TODAY", "നാളെ": "TOMORROW", "പേര്": "NAME", "നമ്പർ": "NUMBER",
        "കാർഡ്": "ID_CARD", "സർട്ടിഫിക്കറ്റ്": "CERTIFICATE", "ആവശ്യം": "NEED", "ഒപ്പ്": "SIGNATURE",
    },
    "pa": {
        "ਸਤ": "HELLO", "ਧੰਨਵਾਦ": "THANK_YOU", "ਕਿਰਪਾ": "PLEASE", "ਮਦਦ": "HELP",
        "ਤੁਸੀਂ": "YOU", "ਮੈਂ": "I", "ਕੀ": "WHAT", "ਕਿੱਥੇ": "WHERE", "ਕਦੋਂ": "WHEN",
        "ਕਿਵੇਂ": "HOW", "ਫਾਰਮ": "FORM", "ਦਸਤਾਵੇਜ਼": "DOCUMENT", "ਜਮ੍ਹਾਂ": "SUBMIT",
        "ਉਡੀਕ": "WAIT", "ਦਫ਼ਤਰ": "OFFICE", "ਬੈਂਕ": "BANK", "ਹਸਪਤਾਲ": "HOSPITAL",
        "ਹੋਸਟਲ": "HOSTEL", "ਕਾਲਜ": "COLLEGE", "ਟਿਕਟ": "TICKET", "ਹਾਂ": "YES", "ਨਹੀਂ": "NO",
        "ਅੱਜ": "TODAY", "ਕੱਲ੍ਹ": "TOMORROW", "ਨਾਮ": "NAME", "ਨੰਬਰ": "NUMBER",
        "ਕਾਰਡ": "ID_CARD", "ਸਰਟੀਫਿਕੇਟ": "CERTIFICATE", "ਲੋੜ": "NEED", "ਦਸਤਖ਼ਤ": "SIGNATURE",
    },
    "ur": {
        "سلام": "HELLO", "شکریہ": "THANK_YOU", "برائے": "PLEASE", "مدد": "HELP",
        "آپ": "YOU", "میں": "I", "کیا": "WHAT", "کہاں": "WHERE", "کب": "WHEN",
        "کیسے": "HOW", "فارم": "FORM", "دستاویز": "DOCUMENT", "جمع": "SUBMIT",
        "انتظار": "WAIT", "دفتر": "OFFICE", "بینک": "BANK", "ہسپتال": "HOSPITAL",
        "ہاسٹل": "HOSTEL", "کالج": "COLLEGE", "ٹکٹ": "TICKET", "ہاں": "YES", "نہیں": "NO",
        "آج": "TODAY", "کل": "TOMORROW", "نام": "NAME", "نمبر": "NUMBER",
        "کارڈ": "ID_CARD", "سرٹیفکیٹ": "CERTIFICATE", "ضرورت": "NEED", "دستخط": "SIGNATURE",
    },
    "es": {
        "hola": "HELLO", "gracias": "THANK_YOU", "favor": "PLEASE", "ayuda": "HELP",
        "usted": "YOU", "yo": "I", "qué": "WHAT", "dónde": "WHERE", "cuándo": "WHEN",
        "cómo": "HOW", "formulario": "FORM", "documento": "DOCUMENT", "enviar": "SUBMIT",
        "espera": "WAIT", "espere": "WAIT", "oficina": "OFFICE", "banco": "BANK",
        "hospital": "HOSPITAL", "residencia": "HOSTEL", "colegio": "COLLEGE", "boleto": "TICKET",
        "sí": "YES", "no": "NO", "hoy": "TODAY", "mañana": "TOMORROW", "nombre": "NAME",
        "número": "NUMBER", "tarjeta": "ID_CARD", "certificado": "CERTIFICATE",
        "necesito": "NEED", "firma": "SIGNATURE", "repetir": "REPEAT",
    },
    "fr": {
        "bonjour": "HELLO", "merci": "THANK_YOU", "plait": "PLEASE", "plaît": "PLEASE",
        "aide": "HELP", "vous": "YOU", "je": "I", "quoi": "WHAT", "où": "WHERE",
        "quand": "WHEN", "comment": "HOW", "formulaire": "FORM", "document": "DOCUMENT",
        "soumettre": "SUBMIT", "attendez": "WAIT", "bureau": "OFFICE", "banque": "BANK",
        "hôpital": "HOSPITAL", "internat": "HOSTEL", "université": "COLLEGE", "billet": "TICKET",
        "oui": "YES", "non": "NO", "aujourd'hui": "TODAY", "demain": "TOMORROW",
        "nom": "NAME", "numéro": "NUMBER", "carte": "ID_CARD", "certificat": "CERTIFICATE",
        "besoin": "NEED", "signature": "SIGNATURE", "répéter": "REPEAT",
    },
}

MULTI_STOPWORDS: dict[str, frozenset[str]] = {
    "hi": frozenset(
        {
            "है", "हैं", "था", "थी", "थे", "का", "की", "के", "को", "में", "पर", "से",
            "और", "या", "यह", "वह", "एक", "जी", "करें", "करना", "करो", "कर", "दें", "दो",
        }
    ),
    "es": frozenset({"el", "la", "los", "las", "un", "una", "por", "de", "del", "en", "con", "para", "mi", "tu", "su", "es", "y"}),
    "fr": frozenset({"le", "la", "les", "un", "une", "des", "de", "du", "et", "en", "pour", "mon", "ma", "votre", "est"}),
}

PUNCT_RE = re.compile(r"[^\w\s\u0600-\u0DFF]")


def detect_language(text: str, requested: LanguageCode = "auto") -> str:
    """Detect language across 13 supported scripts/languages."""
    if requested != "auto" and requested in LANGUAGE_NAMES:
        return requested
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn"
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "ta"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    if re.search(r"[\u0A80-\u0AFF]", text):
        return "gu"
    if re.search(r"[\u0C80-\u0CFF]", text):
        return "kn"
    if re.search(r"[\u0D00-\u0D7F]", text):
        return "ml"
    if re.search(r"[\u0A00-\u0A7F]", text):
        return "pa"
    if re.search(r"[\u0600-\u06FF]", text):
        return "ur"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    if re.search(r"[ñáéíóú¿¡]|\b(hola|gracias|por favor|formulario|oficina)\b", text, re.IGNORECASE):
        return "es"
    if re.search(r"[çœàâêîôûèéëï]|\b(bonjour|merci|formulaire|bureau)\b", text, re.IGNORECASE):
        return "fr"
    return "en"


def load_sign_manifest(manifest_path: Path = DEFAULT_MANIFEST_PATH) -> dict[str, dict[str, Any]]:
    if not manifest_path.exists():
        return {}
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    return dict(data.get("signs", {}))


def _try_wordnet_synonym(word: str, vocab: set[str]) -> str | None:
    try:
        from nltk.corpus import wordnet as wn

        for syn in wn.synsets(word.lower()):
            for lemma in syn.lemmas():
                candidate = lemma.name().upper()
                if candidate in vocab:
                    return candidate
    except Exception:  # noqa: BLE001
        return None
    return None


def _reorder_english_sov(tokens: list[str]) -> list[str]:
    subjects, objects, verbs, negs, whs = [], [], [], [], []
    for tok in tokens:
        if tok in WH_WORDS:
            whs.append(tok)
        elif tok in NEG_WORDS:
            negs.append(tok)
        elif tok in PRONOUN_SUBJECTS and not subjects:
            subjects.append(tok)
        elif tok in COMMON_VERBS:
            verbs.append(tok)
        else:
            objects.append(tok)
    return subjects + objects + verbs + negs + whs


def _process_english(text: str) -> tuple[str, list[str]]:
    lowered = text.lower().strip()
    for phrase, replacement in EN_PHRASES:
        lowered = re.sub(rf"\b{re.escape(phrase)}\b", replacement.lower(), lowered)
    cleaned = PUNCT_RE.sub(" ", lowered)
    raw_tokens = [t for t in cleaned.split() if t]
    kept = [t.upper() for t in raw_tokens if t not in EN_STOPWORDS]
    return " ".join(kept), _reorder_english_sov(kept)


def _process_multilingual(text: str, lang: str) -> tuple[str, list[str]]:
    gloss_map = MULTI_GLOSS_MAPS.get(lang, {})
    stops = MULTI_STOPWORDS.get(lang, frozenset())
    cleaned = PUNCT_RE.sub(" ", text.strip())
    raw_tokens = [t for t in cleaned.split() if t and t.lower() not in stops]
    glosses: list[str] = []
    whs: list[str] = []
    for tok in raw_tokens:
        mapped = gloss_map.get(tok) or gloss_map.get(tok.lower()) or tok.upper()
        if mapped in WH_WORDS:
            whs.append(mapped)
        else:
            glosses.append(mapped)
    return " ".join(raw_tokens), glosses + whs


def map_gloss_to_sign(gloss: str, manifest: dict[str, dict[str, Any]]) -> dict[str, Any]:
    vocab = set(manifest.keys())
    if gloss in vocab:
        entry = manifest[gloss]
        return {
            "gloss": gloss,
            "original_token": gloss,
            "match_type": "exact",
            "source": entry.get("source"),
            "video_url": entry.get("video_url"),
            "asset_available": bool(entry.get("video_url")),
            "letters": [],
        }
    syn = SYNONYM_MAP.get(gloss) or _try_wordnet_synonym(gloss, vocab)
    if syn and syn in vocab:
        entry = manifest[syn]
        return {
            "gloss": syn,
            "original_token": gloss,
            "match_type": "synonym",
            "source": entry.get("source"),
            "video_url": entry.get("video_url"),
            "asset_available": bool(entry.get("video_url")),
            "letters": [],
        }
    if re.fullmatch(r"[A-Z0-9_]+", gloss):
        letters = [ch for ch in gloss.replace("_", "") if ch.isalnum()]
        return {
            "gloss": gloss,
            "original_token": gloss,
            "match_type": "fingerspell",
            "source": "FINGERSPELL_FALLBACK",
            "video_url": None,
            "asset_available": False,
            "letters": letters,
        }
    return {
        "gloss": gloss,
        "original_token": gloss,
        "match_type": "unavailable",
        "source": None,
        "video_url": None,
        "asset_available": False,
        "letters": [],
    }


def translate_text_to_isl(
    text: str,
    language: LanguageCode = "auto",
    manifest_path: Path = DEFAULT_MANIFEST_PATH,
) -> dict[str, Any]:
    """Convert text in any of 13 supported languages into an ISL-oriented gloss sequence."""
    cleaned_input = text.strip()
    if not cleaned_input:
        raise ValueError("Input text must not be empty.")

    lang = detect_language(cleaned_input, language)
    if lang == "en":
        normalized, glosses = _process_english(cleaned_input)
    else:
        normalized, glosses = _process_multilingual(cleaned_input, lang)

    manifest = load_sign_manifest(manifest_path)
    sign_items = [map_gloss_to_sign(g, manifest) for g in glosses]

    return {
        "source_text": cleaned_input,
        "detected_language": lang,
        "detected_language_name": LANGUAGE_NAMES.get(lang, lang),
        "normalized_text": normalized,
        "gloss_sequence": [item["gloss"] for item in sign_items],
        "sign_items": sign_items,
        "nlp_engine": f"{lang}-sov-rules (multilingual baseline)",
        "disclaimer": (
            "Baseline deterministic SOV gloss transformation across 13 supported languages. "
            "ISL is a full natural language with its own grammar and regional variation; "
            "treat output as an assistive visual sequence."
        ),
    }
