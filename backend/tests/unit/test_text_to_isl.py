"""Unit tests for Stage 6 English/Hindi to ISL reverse translation and speech interface."""

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.speech_recognition import get_speech_provider
from app.services.text_to_isl import translate_text_to_isl


def test_english_sov_reordering_and_synonym_mapping() -> None:
    res = translate_text_to_isl("Please submit your application today", language="en")
    assert res["detected_language"] == "en"
    assert res["gloss_sequence"] == ["PLEASE", "FORM", "TODAY", "SUBMIT"]
    form_item = next(item for item in res["sign_items"] if item["original_token"] == "APPLICATION")
    assert form_item["match_type"] == "synonym"
    assert form_item["gloss"] == "FORM"


def test_english_wh_question_moves_wh_to_end() -> None:
    res = translate_text_to_isl("Where is the accessibility office?", language="en")
    assert res["gloss_sequence"][-1] == "WHERE"
    assert "OFFICE" in res["gloss_sequence"]


def test_unknown_ascii_word_uses_fingerspelling_fallback() -> None:
    res = translate_text_to_isl("Show quantum", language="en")
    quantum = next(item for item in res["sign_items"] if item["original_token"] == "QUANTUM")
    assert quantum["match_type"] == "fingerspell"
    assert quantum["letters"] == list("QUANTUM")


def test_hindi_devanagari_auto_detection_and_glosses() -> None:
    res = translate_text_to_isl("कृपया फॉर्म जमा करें")
    assert res["detected_language"] == "hi"
    assert res["gloss_sequence"] == ["PLEASE", "FORM", "SUBMIT"]


def test_post_text_to_isl_endpoint() -> None:
    client = TestClient(app)
    resp = client.post("/api/text-to-isl", json={"text": "Please wait", "language": "en"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["gloss_sequence"] == ["PLEASE", "WAIT"]
    assert "disclaimer" in data

    bad = client.post("/api/text-to-isl", json={"text": "   ", "language": "auto"})
    assert bad.status_code == 422


def test_modular_speech_provider_factory() -> None:
    web = get_speech_provider("web_speech")
    assert web.is_available() is True
    assert web.provider_name == "web_speech"

    whisper = get_speech_provider("whisper")
    assert whisper.provider_name == "whisper"

    with pytest.raises(ValueError, match="Unsupported speech provider"):
        get_speech_provider("unknown")  # type: ignore[arg-type]


def test_multilingual_bengali_tamil_spanish_french() -> None:
    bn = translate_text_to_isl("অনুগ্রহ ফর্ম জমা")
    assert bn["detected_language"] == "bn"
    assert bn["gloss_sequence"] == ["PLEASE", "FORM", "SUBMIT"]

    ta = translate_text_to_isl("தயவுசெய்து படிவம் சமர்ப்பிக்க")
    assert ta["detected_language"] == "ta"
    assert ta["gloss_sequence"] == ["PLEASE", "FORM", "SUBMIT"]

    es = translate_text_to_isl("Por favor enviar formulario hoy")
    assert es["detected_language"] == "es"
    assert es["gloss_sequence"] == ["PLEASE", "SUBMIT", "FORM", "TODAY"]

    fr = translate_text_to_isl("Bonjour bureau aide")
    assert fr["detected_language"] == "fr"
    assert fr["gloss_sequence"] == ["HELLO", "OFFICE", "HELP"]
