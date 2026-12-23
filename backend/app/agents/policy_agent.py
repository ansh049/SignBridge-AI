"""Agent 2 — PolicyGraphRAGAgent.

Retrieves verified institutional ontology relationships and policy chunks via
Hybrid GraphRAG. Refuses unsupported requests instead of fabricating policies.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from app.agents.gloss_agent import GlossNormalizationResult
from app.agents.tools import search_service, validate_evidence
from app.services.graphrag_retriever import CitationRef, GraphRAGResponse


class PolicyRetrievalResult(BaseModel):
    """Typed output contract for PolicyGraphRAGAgent."""

    query: str
    identified_service: str | None = None
    evidence_completeness: str
    refusal_status: bool
    grounded_answer: str
    source_references: list[CitationRef] = Field(default_factory=list)
    required_documents: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    retrieval_mode: str


def run_policy_agent(norm: GlossNormalizationResult) -> tuple[PolicyRetrievalResult, GraphRAGResponse]:
    """Query Hybrid GraphRAG and validate evidence completeness."""
    query = norm.normalized_sentence or " ".join(norm.cleaned_glosses)
    rag_res = search_service(query)
    check = validate_evidence(rag_res)

    required_docs = [
        g.related_to for g in rag_res.graph_evidence if g.relationship == "REQUIRES_DOCUMENT"
    ]

    result = PolicyRetrievalResult(
        query=query,
        identified_service=rag_res.identified_service,
        evidence_completeness=str(check["completeness"]),
        refusal_status=rag_res.refusal_status,
        grounded_answer=rag_res.grounded_answer,
        source_references=rag_res.source_references,
        required_documents=required_docs,
        missing_information=list(check["missing_information"]),
        retrieval_mode=rag_res.retrieval_mode,
    )
    return result, rag_res
