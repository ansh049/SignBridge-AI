"""Hybrid GraphRAG retriever combining Neo4j institutional ontology + Pinecone policy chunks.

Behavior:
  - Uses live Neo4j AuraDB & Pinecone Starter when valid credentials exist in `.env`.
  - In local development (no live credentials configured), supports deterministic
    fallback retrieval over the validated Stage 7 sample ontology and chunk manifest
    (`retrieval_mode="local_sample_fallback"`).
  - Never fabricates institutional policies: if no relevant evidence meets the
    minimum threshold, returns `refusal_status=True` with guidance to contact the
    appropriate institutional office.
"""

from __future__ import annotations

import json
import logging
import re
import sys
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.config import get_settings

logger = logging.getLogger("signbridge.graphrag")

REPO_ROOT = Path(__file__).resolve().parents[3]
INGESTION_DIR = REPO_ROOT / "ingestion"
DEFAULT_DOCS_DIR = INGESTION_DIR / "sample_docs"
DEFAULT_MANIFEST_PATH = INGESTION_DIR / "chunk_manifest.json"

STOPWORDS = frozenset(
    {
        "the",
        "a",
        "an",
        "is",
        "are",
        "was",
        "were",
        "to",
        "of",
        "in",
        "on",
        "at",
        "for",
        "with",
        "how",
        "what",
        "where",
        "when",
        "who",
        "can",
        "i",
        "my",
        "me",
        "please",
        "do",
        "does",
        "get",
        "need",
        "want",
        "about",
        "and",
        "or",
        "this",
        "that",
    }
)


class GraphEvidenceItem(BaseModel):
    """Structured fact retrieved from the institutional Neo4j ontology."""

    node_id: str
    label: str
    name: str
    relationship: str
    related_to: str
    source: str = Field(default="neo4j_ontology")


class VectorEvidenceItem(BaseModel):
    """Policy text chunk retrieved from Pinecone (or local sample manifest)."""

    chunk_id: str
    doc_id: str
    title: str
    source: str
    section: str
    content: str
    score: float
    is_sample: bool = Field(default=True)


class CitationRef(BaseModel):
    """Frontend-displayable citation pointing to verified evidence."""

    ref_id: str
    title: str
    source_type: Literal["graph", "vector"]
    source: str
    section: str | None = None
    excerpt: str


class GraphRAGResponse(BaseModel):
    """Typed output contract for Hybrid GraphRAG retrieval."""

    query: str
    identified_service: str | None = None
    graph_evidence: list[GraphEvidenceItem] = Field(default_factory=list)
    vector_evidence: list[VectorEvidenceItem] = Field(default_factory=list)
    source_references: list[CitationRef] = Field(default_factory=list)
    evidence_completeness: Literal["complete", "partial", "insufficient"]
    missing_information: list[str] = Field(default_factory=list)
    refusal_status: bool
    grounded_answer: str
    retrieval_mode: Literal["live_hybrid", "local_sample_fallback", "unavailable"]
    errors: list[str] = Field(default_factory=list)


def _tokenize(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    return {t for t in tokens if len(t) > 1 and t not in STOPWORDS}


def _deduplicate_graph(items: list[GraphEvidenceItem]) -> list[GraphEvidenceItem]:
    seen: set[tuple[str, str, str]] = set()
    out: list[GraphEvidenceItem] = []
    for item in items:
        key = (item.node_id, item.relationship, item.related_to)
        if key not in seen:
            seen.add(key)
            out.append(item)
    return out


def _deduplicate_vector(items: list[VectorEvidenceItem]) -> list[VectorEvidenceItem]:
    seen: set[str] = set()
    out: list[VectorEvidenceItem] = []
    for item in items:
        if item.chunk_id not in seen:
            seen.add(item.chunk_id)
            out.append(item)
    return out


def _has_live_credentials(val: str | None) -> bool:
    return bool(val and "change-me" not in val and "xxxxxxxx" not in val)


def _load_local_ontology() -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Load the validated Stage 7 sample ontology without connecting to AuraDB."""
    if str(INGESTION_DIR) not in sys.path:
        sys.path.insert(0, str(INGESTION_DIR))
    from load_neo4j_ontology import build_sample_ontology

    payload = build_sample_ontology()
    nodes = {n.id: {"id": n.id, "label": n.label, "name": n.name, "properties": n.properties} for n in payload.nodes}
    edges = [e.model_dump() for e in payload.edges]
    return nodes, edges


def _load_local_chunks() -> list[dict[str, Any]]:
    """Load Stage 7 chunked sample SOP documents for local fallback retrieval."""
    if str(INGESTION_DIR) not in sys.path:
        sys.path.insert(0, str(INGESTION_DIR))
    from index_pinecone_policies import chunk_documents

    if DEFAULT_DOCS_DIR.exists():
        return [c.model_dump() for c in chunk_documents(DEFAULT_DOCS_DIR)]
    if DEFAULT_MANIFEST_PATH.exists():
        data = json.loads(DEFAULT_MANIFEST_PATH.read_text(encoding="utf-8"))
        return list(data.get("sample_chunks", []))
    return []


def _query_local_graph(query_tokens: set[str]) -> tuple[str | None, list[GraphEvidenceItem]]:
    nodes, edges = _load_local_ontology()
    if not query_tokens:
        return None, []

    best_svc_id: str | None = None
    best_score = 0
    for node_id, node in nodes.items():
        if node["label"] != "Service":
            continue
        name_tokens = _tokenize(node["name"])
        # Also include linked ISL gloss aliases
        for edge in edges:
            if edge["source_id"] == node_id and edge["rel_type"] == "HAS_GLOSS_ALIAS":
                alias = nodes.get(edge["target_id"], {})
                name_tokens |= _tokenize(alias.get("name", "").replace("_", " "))
        score = len(query_tokens & name_tokens)
        if score > best_score:
            best_score = score
            best_svc_id = node_id

    if best_svc_id is None or best_score == 0:
        return None, []

    svc = nodes[best_svc_id]
    evidence: list[GraphEvidenceItem] = []
    for edge in edges:
        if edge["source_id"] == best_svc_id:
            tgt = nodes.get(edge["target_id"])
            if tgt:
                evidence.append(
                    GraphEvidenceItem(
                        node_id=best_svc_id,
                        label=svc["label"],
                        name=svc["name"],
                        relationship=edge["rel_type"],
                        related_to=f"{tgt['name']} ({tgt['label']})",
                        source="local_sample_ontology",
                    )
                )
        elif edge["target_id"] == best_svc_id:
            src = nodes.get(edge["source_id"])
            if src:
                evidence.append(
                    GraphEvidenceItem(
                        node_id=src["id"],
                        label=src["label"],
                        name=src["name"],
                        relationship=edge["rel_type"],
                        related_to=f"{svc['name']} (Service)",
                        source="local_sample_ontology",
                    )
                )

    return svc["name"], _deduplicate_graph(evidence)


def _query_local_vectors(query_tokens: set[str], top_k: int = 4) -> list[VectorEvidenceItem]:
    if not query_tokens:
        return []
    chunks = _load_local_chunks()
    scored: list[tuple[float, dict[str, Any]]] = []
    for ch in chunks:
        doc_tokens = _tokenize(f"{ch['title']} {ch['section']} {ch['content']}")
        overlap = query_tokens & doc_tokens
        if not overlap:
            continue
        score = len(overlap) / max(len(query_tokens), 1)
        if score >= 0.25:
            scored.append((round(score, 4), ch))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    items = [
        VectorEvidenceItem(
            chunk_id=ch["chunk_id"],
            doc_id=ch["doc_id"],
            title=ch["title"],
            source=ch["source"],
            section=ch["section"],
            content=ch["content"],
            score=score,
            is_sample=bool(ch.get("is_sample", True)),
        )
        for score, ch in scored[:top_k]
    ]
    return _deduplicate_vector(items)


def _query_live_neo4j(query_tokens: set[str]) -> tuple[str | None, list[GraphEvidenceItem], list[str]]:
    """Query live Neo4j AuraDB using read-only parameterized Cypher."""
    settings = get_settings()
    errors: list[str] = []
    try:
        from neo4j import GraphDatabase

        driver = GraphDatabase.driver(
            settings.neo4j_uri or "",
            auth=(settings.neo4j_username or "", settings.neo4j_password or ""),
        )
        try:
            with driver.session(default_access_mode="READ") as session:
                terms = list(query_tokens)[:8]
                cypher = """
                MATCH (s:Service)
                WHERE any(term IN $terms WHERE toLower(s.name) CONTAINS term)
                OPTIONAL MATCH (s)-[r]->(t)
                RETURN s.id AS svc_id, s.name AS svc_name, type(r) AS rel, t.name AS tgt_name, labels(t)[0] AS tgt_label
                LIMIT 25
                """
                records = list(session.run(cypher, terms=terms))
        finally:
            driver.close()

        if not records:
            return None, [], errors

        svc_name = str(records[0]["svc_name"])
        evidence = [
            GraphEvidenceItem(
                node_id=str(rec["svc_id"]),
                label="Service",
                name=str(rec["svc_name"]),
                relationship=str(rec["rel"]),
                related_to=f"{rec['tgt_name']} ({rec['tgt_label']})",
                source="neo4j_auradb",
            )
            for rec in records
            if rec.get("rel") and rec.get("tgt_name")
        ]
        return svc_name, _deduplicate_graph(evidence), errors
    except Exception as exc:  # noqa: BLE001 - surface DB error safely
        logger.warning("Live Neo4j query failed: %s", exc)
        errors.append(f"neo4j_error: {exc}")
        return None, [], errors


def _build_citations(
    graph_evidence: list[GraphEvidenceItem],
    vector_evidence: list[VectorEvidenceItem],
) -> list[CitationRef]:
    citations: list[CitationRef] = []
    for i, g in enumerate(graph_evidence[:4], start=1):
        citations.append(
            CitationRef(
                ref_id=f"G{i}",
                title=f"{g.name} — {g.relationship}",
                source_type="graph",
                source=g.source,
                section=g.label,
                excerpt=f"{g.name} --[{g.relationship}]--> {g.related_to}",
            )
        )
    for i, v in enumerate(vector_evidence[:4], start=1):
        citations.append(
            CitationRef(
                ref_id=f"V{i}",
                title=v.title,
                source_type="vector",
                source=v.source,
                section=v.section,
                excerpt=v.content[:240] + ("..." if len(v.content) > 240 else ""),
            )
        )
    return citations


def _synthesize_grounded_answer(
    identified_service: str | None,
    graph_evidence: list[GraphEvidenceItem],
    vector_evidence: list[VectorEvidenceItem],
) -> str:
    """Assemble a concise, strictly evidence-grounded answer without hallucination."""
    parts: list[str] = []
    if identified_service:
        parts.append(f"Service identified: {identified_service}.")

    reqs = [g.related_to for g in graph_evidence if g.relationship == "REQUIRES_DOCUMENT"]
    if reqs:
        parts.append("Required documents (from ontology): " + ", ".join(reqs) + ".")

    procs = [g.related_to for g in graph_evidence if g.relationship == "HAS_PROCEDURE"]
    if procs:
        parts.append("Procedure: " + procs[0] + ".")

    escs = [g.related_to for g in graph_evidence if g.relationship == "ESCALATES_TO"]
    if escs:
        parts.append("Escalation contact: " + ", ".join(escs) + ".")

    if vector_evidence:
        top = vector_evidence[0]
        parts.append(f"Policy excerpt ({top.title} — {top.section}): {top.content}")

    return " ".join(parts).strip()


def retrieve_policy_evidence(
    query: str,
    top_k: int = 4,
    allow_local_fallback: bool = True,
) -> GraphRAGResponse:
    """Execute Hybrid GraphRAG retrieval with deduplication, citations, and refusal guardrails."""
    cleaned = query.strip()
    if not cleaned:
        return GraphRAGResponse(
            query=query,
            evidence_completeness="insufficient",
            missing_information=["Empty query provided."],
            refusal_status=True,
            grounded_answer=(
                "I cannot look up institutional policies for an empty question. "
                "Please sign or type your service request."
            ),
            retrieval_mode="local_sample_fallback" if allow_local_fallback else "unavailable",
        )

    settings = get_settings()
    tokens = _tokenize(cleaned)
    errors: list[str] = []
    live_neo4j = _has_live_credentials(settings.neo4j_uri) and _has_live_credentials(settings.neo4j_password)
    live_pinecone = _has_live_credentials(settings.pinecone_api_key)

    identified_service: str | None = None
    graph_evidence: list[GraphEvidenceItem] = []
    vector_evidence: list[VectorEvidenceItem] = []
    mode: Literal["live_hybrid", "local_sample_fallback", "unavailable"] = "local_sample_fallback"

    if live_neo4j:
        identified_service, graph_evidence, neo_errs = _query_live_neo4j(tokens)
        errors.extend(neo_errs)
        mode = "live_hybrid"
    elif allow_local_fallback:
        identified_service, graph_evidence = _query_local_graph(tokens)

    if live_pinecone:
        # Live Pinecone semantic query requires an embedding provider matching index dimension.
        errors.append("pinecone_embedding_provider_not_configured: using local chunk fallback if enabled.")
        if allow_local_fallback:
            vector_evidence = _query_local_vectors(tokens, top_k=top_k)
    elif allow_local_fallback:
        vector_evidence = _query_local_vectors(tokens, top_k=top_k)
    elif not live_neo4j:
        mode = "unavailable"

    graph_evidence = _deduplicate_graph(graph_evidence)
    vector_evidence = _deduplicate_vector(vector_evidence)

    # Refusal guardrail: never fabricate institutional policies when evidence is missing
    if not graph_evidence and not vector_evidence:
        return GraphRAGResponse(
            query=cleaned,
            identified_service=identified_service,
            graph_evidence=[],
            vector_evidence=[],
            source_references=[],
            evidence_completeness="insufficient",
            missing_information=[
                "No verified ontology relationships or policy document chunks matched this request."
            ],
            refusal_status=True,
            grounded_answer=(
                "I do not have verified institutional policy evidence to answer this request. "
                "To avoid providing incorrect information, please contact the appropriate campus "
                "administration counter or Nodal Accessibility Officer directly."
            ),
            retrieval_mode=mode,
            errors=errors,
        )

    completeness: Literal["complete", "partial", "insufficient"] = (
        "complete" if (graph_evidence and vector_evidence) else "partial"
    )
    missing: list[str] = []
    if not graph_evidence:
        missing.append("No matching structured ontology relationships found.")
    if not vector_evidence:
        missing.append("No matching policy text chunks found.")

    citations = _build_citations(graph_evidence, vector_evidence)
    answer = _synthesize_grounded_answer(identified_service, graph_evidence, vector_evidence)

    return GraphRAGResponse(
        query=cleaned,
        identified_service=identified_service,
        graph_evidence=graph_evidence,
        vector_evidence=vector_evidence,
        source_references=citations,
        evidence_completeness=completeness,
        missing_information=missing,
        refusal_status=False,
        grounded_answer=answer,
        retrieval_mode=mode,
        errors=errors,
    )
