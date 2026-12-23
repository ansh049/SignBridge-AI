"""Unit tests for Stage 8 Hybrid GraphRAG retrieval and refusal guardrails."""

from app.services.graphrag_retriever import (
    GraphEvidenceItem,
    _deduplicate_graph,
    retrieve_policy_evidence,
)


def test_bonafide_query_returns_combined_graph_and_vector_evidence() -> None:
    res = retrieve_policy_evidence("What documents are required for a bonafide certificate?")
    assert res.refusal_status is False
    assert res.identified_service == "Bonafide Certificate"
    assert res.evidence_completeness == "complete"
    assert len(res.graph_evidence) >= 1
    assert len(res.vector_evidence) >= 1
    assert len(res.source_references) >= 2
    assert any(c.source_type == "graph" for c in res.source_references)
    assert any(c.source_type == "vector" for c in res.source_references)
    assert "AC-102" in res.grounded_answer or "Bonafide" in res.grounded_answer


def test_unsupported_query_returns_explicit_refusal() -> None:
    res = retrieve_policy_evidence("How do I buy a spacecraft parking pass on Mars?")
    assert res.refusal_status is True
    assert res.evidence_completeness == "insufficient"
    assert res.graph_evidence == []
    assert res.vector_evidence == []
    assert "do not have verified institutional policy evidence" in res.grounded_answer.lower()


def test_empty_query_refuses_safely() -> None:
    res = retrieve_policy_evidence("   ")
    assert res.refusal_status is True
    assert res.evidence_completeness == "insufficient"


def test_deduplicate_graph_removes_exact_duplicates() -> None:
    item = GraphEvidenceItem(
        node_id="SVC-BONAFIDE",
        label="Service",
        name="Bonafide Certificate",
        relationship="REQUIRES_DOCUMENT",
        related_to="Fee Receipt (Document)",
    )
    assert len(_deduplicate_graph([item, item])) == 1
