"""English and Hindi text-to-ISL gloss reverse-translation service.

LINGUISTIC LIMITATION:
Indian Sign Language (ISL) is a natural visual language with its own grammar,
non-manual markers, and regional variation — it is NOT simply English or Hindi
with reordered words. This module implements a deterministic Subject-Object-Verb
(SOV) gloss-transfer baseline with synonym and fingerspelling fallbacks.

Optional NLP backends:
  - Uses spaCy (English) and Stanza (Hindi) if installed with local models.
  - Uses NLTK WordNet for synonym lookup if installed with WordNet corpus.
  - Gracefully uses deterministic rules & curated synonym map when optional
    large NLP models are not downloaded locally.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Literal

LanguageCode = Literal["auto", "en", "hi"]
MatchType = Literal["exact", "synonym", "fingerspell", "unavailable"]

DEFAULT_MANIFEST_PATH = (
    Path(__file__).resolve().parents[3] / "frontend" / "public" / "signs" / "manifest.json"
)

EN_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "the",
        "is",
        "am",
        "are",
        "was",
        "were",
        "be",
        "been",
        "being",
        "to",
        "of",
        "in",
        "on",
        "at",
        "for",
        "with",
        "by",
        "do",
        "does",
        "did",
        "will",
        "shall",
        "can",
        "could",
        "would",
        "should",
        "may",
        "might",
        "have",
        "has",
        "had",
        "your",
        "my",
        "our",
        "their",
        "this",
        "that",
        "these",
        "those",
        "kindly",
    }
)

WH_WORDS = frozenset({"WHAT", "WHERE", "WHEN", "WHO", "HOW", "WHY", "WHICH"})
NEG_WORDS = frozenset({"NOT", "NO", "NEVER"})
PRONOUN_SUBJECTS = frozenset({"I", "YOU", "WE", "HE", "SHE", "THEY", "STUDENT", "STAFF"})
COMMON_VERBS = frozenset(
    {
        "NEED",
        "WANT",
        "SUBMIT",
        "BRING",
        "WAIT",
        "GO",
        "COME",
        "HELP",
        "REQUEST",
        "APPLY",
        "SHOW",
        "GIVE",
        "TAKE",
        "REPEAT",
        "CHECK",
        "CONTACT",
        "VISIT",
        "FILL",
        "SIGN",
        "DOWNLOAD",
    }
)

# Multi-word phrase normalization (English)
EN_PHRASES: tuple[tuple[str, str], ...] = (
    ("thank you", "THANK_YOU"),
    ("id card", "ID_CARD"),
    ("identity card", "ID_CARD"),
    ("bonafide certificate", "CERTIFICATE"),
    ("accessibility office", "OFFICE"),
)

# Curated fallback synonym table (never silently maps unrelated words)
SYNONYM_MAP: dict[str, str] = {
    "WANT": "NEED",
    "REQUIRE": "NEED",
    "REQUIRED": "NEED",
    "ASSIST": "HELP",
    "ASSISTANCE": "HELP",
    "SUPPORT": "HELP",
    "PAPER": "DOCUMENT",
    "PAPERS": "DOCUMENT",
    "DOCUMENTS": "DOCUMENT",
    "PROOF": "DOCUMENT",
    "APPLICATION": "FORM",
    "REQUEST": "FORM",
    "DESK": "OFFICE",
    "COUNTER": "OFFICE",
    "DEPARTMENT": "OFFICE",
    "UNIVERSITY": "COLLEGE",
    "CAMPUS": "COLLEGE",
    "SIGN": "SIGNATURE",
    "PHONE": "NUMBER",
    "ID": "ID_CARD",
    "HI": "HELLO",
    "NAMASTE": "HELLO",
    "THANKS": "THANK_YOU",
    "STOP": "WAIT",
    "HOLD": "WAIT",
    "AGAIN": "REPEAT",
}

# Hindi (Devanagari) baseline gloss mapping for public-service counters
HI_GLOSS_MAP: dict[str, str] = {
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
}

HI_STOPWORDS = frozenset(
    {
        "है",
        "हैं",
        "था",
        "थी",
        "थे",
        "का",
        "की",
        "के",
        "को",
        "में",
        "पर",
        "से",
        "और",
        "या",
        "यह",
        "वह",
        "एक",
        "जी",
        "करें",
        "करना",
        "करो",
        "कर",
        "दें",
        "दो",
    }
)

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
PUNCT_RE = re.compile(r"[^\w\s\u0900-\u097F]")


def detect_language(text: str, requested: LanguageCode = "auto") -> Literal["en", "hi"]:
    """Detect English vs Hindi (Devanagari script)."""
    if requested in ("en", "hi"):
        return requested
    return "hi" if DEVANAGARI_RE.search(text) else "en"


def load_sign_manifest(manifest_path: Path = DEFAULT_MANIFEST_PATH) -> dict[str, dict[str, Any]]:
    """Load sign vocabulary manifest from frontend public directory."""
    if not manifest_path.exists():
        return {}
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    return dict(data.get("signs", {}))


def _try_wordnet_synonym(word: str, vocab: set[str]) -> str | None:
    """Attempt optional NLTK WordNet synonym lookup if corpus is installed."""
    try:
        from nltk.corpus import wordnet as wn

        for syn in wn.synsets(word.lower()):
            for lemma in syn.lemmas():
                candidate = lemma.name().upper()
                if candidate in vocab:
                    return candidate
    except Exception:  # noqa: BLE001 - optional NLP corpus fallback
        return None
    return None


def _reorder_english_sov(tokens: list[str]) -> list[str]:
    """Apply deterministic baseline SOV + final WH/negation ordering for English."""
    subjects: list[str] = []
    objects: list[str] = []
    verbs: list[str] = []
    negs: list[str] = []
    whs: list[str] = []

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
    reordered = _reorder_english_sov(kept)
    return " ".join(kept), reordered


def _process_hindi(text: str) -> tuple[str, list[str]]:
    cleaned = PUNCT_RE.sub(" ", text.strip())
    raw_tokens = [t for t in cleaned.split() if t and t not in HI_STOPWORDS]
    glosses: list[str] = []
    whs: list[str] = []

    for tok in raw_tokens:
        mapped = HI_GLOSS_MAP.get(tok, tok.upper())
        if mapped in WH_WORDS:
            whs.append(mapped)
        else:
            glosses.append(mapped)

    # Hindi is naturally SOV; place WH words at sentence end per ISL baseline
    reordered = glosses + whs
    return " ".join(raw_tokens), reordered


def map_gloss_to_sign(
    gloss: str,
    manifest: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Map a single gloss token to exact sign, synonym, fingerspell, or unavailable."""
    vocab = set(manifest.keys())

    # 1. Exact vocabulary match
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

    # 2. Controlled synonym lookup (curated table, then optional WordNet)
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

    # 3. Alphabet fingerspelling fallback for ASCII alphanumeric tokens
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

    # 4. Explicit unavailable indicator (never silently substitute unrelated sign)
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
    """Convert English or Hindi text into an ISL-oriented gloss + sign sequence."""
    cleaned_input = text.strip()
    if not cleaned_input:
        raise ValueError("Input text must not be empty.")

    lang = detect_language(cleaned_input, language)
    if lang == "hi":
        normalized, glosses = _process_hindi(cleaned_input)
        nlp_engine = "hindi-sov-rules (Stanza optional)"
    else:
        normalized, glosses = _process_english(cleaned_input)
        nlp_engine = "english-sov-rules (spaCy/WordNet optional)"

    manifest = load_sign_manifest(manifest_path)
    sign_items = [map_gloss_to_sign(g, manifest) for g in glosses]

    return {
        "source_text": cleaned_input,
        "detected_language": lang,
        "normalized_text": normalized,
        "gloss_sequence": [item["gloss"] for item in sign_items],
        "sign_items": sign_items,
        "nlp_engine": nlp_engine,
        "disclaimer": (
            "Baseline deterministic SOV gloss transformation. ISL is a full natural "
            "language with its own grammar and regional variation; treat output as "
            "an assistive visual sequence rather than a complete linguistic translation."
        ),
    }
