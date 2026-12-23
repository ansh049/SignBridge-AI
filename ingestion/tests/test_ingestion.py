"""Unit tests for Stage 7 Neo4j ontology validation and Pinecone policy chunking."""

from pathlib import Path

import pytest

from index_pinecone_policies import chunk_documents
from load_neo4j_ontology import (
    OntologyEdge,
    OntologyNode,
    OntologyPayload,
    build_sample_ontology,
    validate_ontology,
)


def test_sample_ontology_validates_cleanly() -> None:
    payload = build_sample_ontology()
    report = validate_ontology(payload)
    assert report["valid"] is True
    assert report["node_count"] >= 20
    assert report["edge_count"] >= 20
    assert "Service" in report["nodes_by_label"]
    assert "ISL_GlossAlias" in report["nodes_by_label"]


def test_ontology_rejects_duplicate_node_ids() -> None:
    bad = OntologyPayload(
        nodes=[
            OntologyNode(id="SVC-1", label="Service", name="A"),
            OntologyNode(id="SVC-1", label="Service", name="B"),
        ],
        edges=[],
    )
    with pytest.raises(ValueError, match="dup_nodes"):
        validate_ontology(bad)


def test_ontology_rejects_dangling_edge_endpoints() -> None:
    bad = OntologyPayload(
        nodes=[OntologyNode(id="SVC-1", label="Service", name="A")],
        edges=[OntologyEdge(source_id="SVC-1", target_id="MISSING-99", rel_type="REQUIRES_DOCUMENT")],
    )
    with pytest.raises(ValueError, match="missing_endpoints"):
        validate_ontology(bad)


def test_sample_docs_chunk_with_source_metadata() -> None:
    chunks = chunk_documents()
    assert len(chunks) >= 8
    first = chunks[0]
    assert first.doc_id.startswith("DOC-")
    assert first.title
    assert first.source
    assert first.section
    assert first.is_sample is True
    assert len({c.chunk_id for c in chunks}) == len(chunks)


def test_empty_docs_dir_returns_empty_list(tmp_path: Path) -> None:
    assert chunk_documents(docs_dir=tmp_path) == []
