"""Least-privilege tools exposed to the SignBridge AI specialist agents.

Security rules:
  - Retrieval tools are strictly read-only.
  - No unrestricted database execution is exposed to any agent.
  - `generate_deterministic_ticket_id` uses MD5 ONLY for reproducible eval/test
    identifiers — never as a security mechanism or cryptographic token.
"""

from __future__ import annotations

import hashlib
import uuid
from typing import Any

from app.services.graphrag_retriever import GraphRAGResponse, retrieve_policy_evidence

GLOSS_ALIAS_MAP: dict[str, str] = {
    "CERT": "CERTIFICATE",
    "BONAFIDE": "BONAFIDE CERTIFICATE",
    "ID": "ID CARD",
    "ID_CARD": "ID CARD",
    "ACC": "ACCESSIBILITY OFFICE",
    "ACCESSIBILITY": "ACCESSIBILITY OFFICE",
    "DOCS": "DOCUMENT",
    "DOC": "DOCUMENT",
    "REQ": "REQUEST",
    "APP": "APPLICATION",
}

ACTION_KEYWORDS = frozenset(
    {
        "request",
        "apply",
        "issue",
        "need",
        "submit",
        "replace",
        "book",
        "raise",
        "complaint",
        "draft",
        "ticket",
    }
)


def normalize_glosses(glosses: list[str]) -> list[str]:
    """Clean, uppercase, expand known aliases, and collapse duplicate adjacent words."""
    out: list[str] = []
    for raw in glosses:
        tok = raw.strip().upper()
        if not tok or tok == "UNKNOWN":
            continue
        expanded = GLOSS_ALIAS_MAP.get(tok, tok)
        if out and expanded.endswith(f" {out[-1]}"):
            out[-1] = expanded
        elif out and out[-1].endswith(f" {expanded}"):
            continue
        elif out and out[-1] == expanded:
            continue
        else:
            out.append(expanded)
    return out


def search_service(normalized_text: str) -> GraphRAGResponse:
    """Read-only Hybrid GraphRAG tool (Neo4j ontology + Pinecone policy chunks)."""
    return retrieve_policy_evidence(query=normalized_text)


def validate_evidence(policy_result: GraphRAGResponse) -> dict[str, Any]:
    """Verify retrieved evidence is sufficient before allowing ticket drafting."""
    return {
        "has_evidence": not policy_result.refusal_status,
        "completeness": policy_result.evidence_completeness,
        "citation_count": len(policy_result.source_references),
        "missing_information": policy_result.missing_information,
    }


def generate_deterministic_ticket_id(seed_text: str) -> str:
    """Generate a reproducible non-security eval/draft ID derived from MD5."""
    digest = hashlib.md5(seed_text.encode("utf-8"), usedforsecurity=False).hexdigest()[:10].upper()
    return f"DRF-EVAL-{digest}"


def create_ticket_draft_id(deterministic_seed: str | None = None) -> str:
    """Generate a unique production draft ID (or deterministic ID for eval mode)."""
    if deterministic_seed is not None:
        return generate_deterministic_ticket_id(deterministic_seed)
    return f"DRF-{uuid.uuid4().hex[:10].upper()}"
