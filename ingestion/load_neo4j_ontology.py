"""Schema-validated, idempotent Neo4j ontology loader for SignBridge AI.

Supports `--dry-run` (default when no credentials or explicitly passed) to
validate entities, unique IDs, relationship endpoints, and Cypher statements
without requiring a live Neo4j AuraDB connection.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from pydantic import BaseModel, Field

EntityType = Literal[
    "Institution",
    "Department",
    "ServiceDesk",
    "Service",
    "Document",
    "EligibilityRule",
    "Procedure",
    "EscalationOfficer",
    "ISL_GlossAlias",
]

RelationType = Literal[
    "HAS_DEPARTMENT",
    "OFFERS_SERVICE",
    "REQUIRES_DOCUMENT",
    "HAS_ELIGIBILITY_RULE",
    "HAS_PROCEDURE",
    "ESCALATES_TO",
    "HAS_GLOSS_ALIAS",
    "RELATED_TO",
]

CONSTRAINT_STATEMENTS: tuple[str, ...] = (
    "CREATE CONSTRAINT inst_id IF NOT EXISTS FOR (n:Institution) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT dept_id IF NOT EXISTS FOR (n:Department) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT desk_id IF NOT EXISTS FOR (n:ServiceDesk) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT svc_id IF NOT EXISTS FOR (n:Service) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT doc_id IF NOT EXISTS FOR (n:Document) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT elig_id IF NOT EXISTS FOR (n:EligibilityRule) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT proc_id IF NOT EXISTS FOR (n:Procedure) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT esc_id IF NOT EXISTS FOR (n:EscalationOfficer) REQUIRE n.id IS UNIQUE",
    "CREATE CONSTRAINT alias_id IF NOT EXISTS FOR (n:ISL_GlossAlias) REQUIRE n.id IS UNIQUE",
)


class OntologyNode(BaseModel):
    """Validated Neo4j node record."""

    id: str = Field(..., min_length=2)
    label: EntityType
    name: str = Field(..., min_length=1)
    properties: dict[str, Any] = Field(default_factory=dict)


class OntologyEdge(BaseModel):
    """Validated Neo4j relationship record."""

    source_id: str = Field(..., min_length=2)
    target_id: str = Field(..., min_length=2)
    rel_type: RelationType
    properties: dict[str, Any] = Field(default_factory=dict)


class OntologyPayload(BaseModel):
    """Complete institutional ontology batch."""

    data_status: str = Field(default="SAMPLE_PUBLIC_TEMPLATE")
    nodes: list[OntologyNode]
    edges: list[OntologyEdge]


def build_sample_ontology() -> OntologyPayload:
    """Return idempotent sample campus helpdesk ontology (clearly marked SAMPLE)."""
    nodes = [
        OntologyNode(
            id="INST-DEMO-UNI",
            label="Institution",
            name="Sample Public University (Demo)",
            properties={"is_sample": True, "region": "India"},
        ),
        OntologyNode(id="DEPT-ACAD", label="Department", name="Academic Records Department"),
        OntologyNode(id="DEPT-STUD", label="Department", name="Student Services Department"),
        OntologyNode(id="DEPT-ACCESS", label="Department", name="Accessibility Support Office"),
        OntologyNode(id="DEPT-HOSTEL", label="Department", name="Hostel Administration"),
        OntologyNode(id="DESK-ADMIN", label="ServiceDesk", name="Main Administration Counter"),
        OntologyNode(id="DESK-HELP", label="ServiceDesk", name="Campus Accessibility Helpdesk"),
        OntologyNode(
            id="SVC-BONAFIDE",
            label="Service",
            name="Bonafide Certificate",
            properties={"source_doc": "DOC-BONAFIDE-001", "sla_days": 3},
        ),
        OntologyNode(
            id="SVC-IDCARD",
            label="Service",
            name="College ID Card",
            properties={"source_doc": "DOC-IDCARD-002", "sla_days": 5},
        ),
        OntologyNode(
            id="SVC-ACCESS",
            label="Service",
            name="ISL Accessibility Support",
            properties={"source_doc": "DOC-ACCESSIBILITY-003", "sla_days": 1},
        ),
        OntologyNode(
            id="SVC-HOSTEL",
            label="Service",
            name="Hostel Application",
            properties={"source_doc": "DOC-HOSTEL-004", "sla_days": 7},
        ),
        OntologyNode(
            id="SVC-COMPLAINT",
            label="Service",
            name="Service Complaint",
            properties={"source_doc": "DOC-HOSTEL-004", "sla_days": 5},
        ),
        OntologyNode(id="DOC-FORM-AC102", label="Document", name="Bonafide Request Form (AC-102)"),
        OntologyNode(id="DOC-ID-COPY", label="Document", name="Valid College Student ID Card"),
        OntologyNode(id="DOC-FEE-REC", label="Document", name="Latest Semester Fee Receipt"),
        OntologyNode(id="DOC-PHOTO", label="Document", name="Passport-size Photograph"),
        OntologyNode(id="DOC-FORM-HS201", label="Document", name="Hostel Allotment Form (HS-201)"),
        OntologyNode(id="DOC-ADDR-PROOF", label="Document", name="Permanent Address Proof"),
        OntologyNode(
            id="ELIG-ACTIVE-STU",
            label="EligibilityRule",
            name="Actively enrolled student with active roll number",
        ),
        OntologyNode(
            id="PROC-BONAFIDE",
            label="Procedure",
            name="Submit AC-102 + ID + fee receipt; staff verify; issued in 2-3 working days",
        ),
        OntologyNode(
            id="PROC-IDCARD",
            label="Procedure",
            name="Verify details at Student Services Counter; staff approve printing queue",
        ),
        OntologyNode(
            id="ESC-AR-ACAD",
            label="EscalationOfficer",
            name="Assistant Registrar (Academic Records)",
            properties={"hours": "Mon-Fri 10:00-16:00"},
        ),
        OntologyNode(
            id="ESC-NODAL-ACC",
            label="EscalationOfficer",
            name="Nodal Accessibility Officer",
        ),
        OntologyNode(
            id="ESC-CHIEF-WARDEN",
            label="EscalationOfficer",
            name="Chief Warden Office",
        ),
        OntologyNode(id="ALIAS-BONAFIDE", label="ISL_GlossAlias", name="CERTIFICATE"),
        OntologyNode(id="ALIAS-IDCARD", label="ISL_GlossAlias", name="ID_CARD"),
        OntologyNode(id="ALIAS-HELP", label="ISL_GlossAlias", name="HELP"),
        OntologyNode(id="ALIAS-HOSTEL", label="ISL_GlossAlias", name="HOSTEL"),
    ]

    edges = [
        OntologyEdge(source_id="INST-DEMO-UNI", target_id="DEPT-ACAD", rel_type="HAS_DEPARTMENT"),
        OntologyEdge(source_id="INST-DEMO-UNI", target_id="DEPT-STUD", rel_type="HAS_DEPARTMENT"),
        OntologyEdge(source_id="INST-DEMO-UNI", target_id="DEPT-ACCESS", rel_type="HAS_DEPARTMENT"),
        OntologyEdge(source_id="INST-DEMO-UNI", target_id="DEPT-HOSTEL", rel_type="HAS_DEPARTMENT"),
        OntologyEdge(source_id="DEPT-ACAD", target_id="SVC-BONAFIDE", rel_type="OFFERS_SERVICE"),
        OntologyEdge(source_id="DEPT-STUD", target_id="SVC-IDCARD", rel_type="OFFERS_SERVICE"),
        OntologyEdge(source_id="DEPT-ACCESS", target_id="SVC-ACCESS", rel_type="OFFERS_SERVICE"),
        OntologyEdge(source_id="DEPT-HOSTEL", target_id="SVC-HOSTEL", rel_type="OFFERS_SERVICE"),
        OntologyEdge(source_id="DESK-ADMIN", target_id="SVC-COMPLAINT", rel_type="OFFERS_SERVICE"),
        OntologyEdge(source_id="DESK-HELP", target_id="SVC-ACCESS", rel_type="RELATED_TO"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="DOC-FORM-AC102", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="DOC-ID-COPY", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="DOC-FEE-REC", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-IDCARD", target_id="DOC-PHOTO", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-HOSTEL", target_id="DOC-FORM-HS201", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-HOSTEL", target_id="DOC-ADDR-PROOF", rel_type="REQUIRES_DOCUMENT"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="ELIG-ACTIVE-STU", rel_type="HAS_ELIGIBILITY_RULE"),
        OntologyEdge(source_id="SVC-IDCARD", target_id="ELIG-ACTIVE-STU", rel_type="HAS_ELIGIBILITY_RULE"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="PROC-BONAFIDE", rel_type="HAS_PROCEDURE"),
        OntologyEdge(source_id="SVC-IDCARD", target_id="PROC-IDCARD", rel_type="HAS_PROCEDURE"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="ESC-AR-ACAD", rel_type="ESCALATES_TO"),
        OntologyEdge(source_id="SVC-ACCESS", target_id="ESC-NODAL-ACC", rel_type="ESCALATES_TO"),
        OntologyEdge(source_id="SVC-HOSTEL", target_id="ESC-CHIEF-WARDEN", rel_type="ESCALATES_TO"),
        OntologyEdge(source_id="SVC-BONAFIDE", target_id="ALIAS-BONAFIDE", rel_type="HAS_GLOSS_ALIAS"),
        OntologyEdge(source_id="SVC-IDCARD", target_id="ALIAS-IDCARD", rel_type="HAS_GLOSS_ALIAS"),
        OntologyEdge(source_id="SVC-ACCESS", target_id="ALIAS-HELP", rel_type="HAS_GLOSS_ALIAS"),
        OntologyEdge(source_id="SVC-HOSTEL", target_id="ALIAS-HOSTEL", rel_type="HAS_GLOSS_ALIAS"),
    ]
    return OntologyPayload(nodes=nodes, edges=edges)


def validate_ontology(payload: OntologyPayload) -> dict[str, Any]:
    """Validate unique node IDs, edge references, and duplicate edges."""
    seen_nodes: dict[str, OntologyNode] = {}
    duplicate_node_ids: list[str] = []
    for node in payload.nodes:
        if node.id in seen_nodes:
            duplicate_node_ids.append(node.id)
        seen_nodes[node.id] = node

    missing_endpoints: list[dict[str, str]] = []
    seen_edges: set[tuple[str, str, str]] = set()
    duplicate_edges: list[tuple[str, str, str]] = []

    for edge in payload.edges:
        if edge.source_id not in seen_nodes or edge.target_id not in seen_nodes:
            missing_endpoints.append(
                {
                    "source_id": edge.source_id,
                    "target_id": edge.target_id,
                    "rel_type": edge.rel_type,
                }
            )
        key = (edge.source_id, edge.rel_type, edge.target_id)
        if key in seen_edges:
            duplicate_edges.append(key)
        seen_edges.add(key)

    valid = not duplicate_node_ids and not missing_endpoints and not duplicate_edges
    if not valid:
        raise ValueError(
            f"Ontology validation failed: dup_nodes={duplicate_node_ids}, "
            f"missing_endpoints={missing_endpoints}, dup_edges={duplicate_edges}"
        )

    label_counts: dict[str, int] = {}
    for n in payload.nodes:
        label_counts[n.label] = label_counts.get(n.label, 0) + 1

    return {
        "valid": True,
        "data_status": payload.data_status,
        "node_count": len(payload.nodes),
        "edge_count": len(payload.edges),
        "constraint_count": len(CONSTRAINT_STATEMENTS),
        "nodes_by_label": label_counts,
    }


def load_into_neo4j(
    payload: OntologyPayload,
    uri: str,
    username: str,
    password: str,
) -> dict[str, Any]:
    """Execute idempotent MERGE ingestion into a live Neo4j AuraDB instance."""
    from neo4j import GraphDatabase

    summary = validate_ontology(payload)
    driver = GraphDatabase.driver(uri, auth=(username, password))
    try:
        driver.verify_connectivity()
        with driver.session() as session:
            for stmt in CONSTRAINT_STATEMENTS:
                session.run(stmt)
            for node in payload.nodes:
                props = {"id": node.id, "name": node.name, **node.properties}
                cypher = f"MERGE (n:{node.label} {{id: $id}}) SET n += $props"
                session.run(cypher, id=node.id, props=props)
            node_labels = {n.id: n.label for n in payload.nodes}
            for edge in payload.edges:
                src_label = node_labels[edge.source_id]
                tgt_label = node_labels[edge.target_id]
                cypher = (
                    f"MATCH (a:{src_label} {{id: $src_id}}), (b:{tgt_label} {{id: $tgt_id}}) "
                    f"MERGE (a)-[r:{edge.rel_type}]->(b) "
                    "SET r += $props"
                )
                session.run(cypher, src_id=edge.source_id, tgt_id=edge.target_id, props=edge.properties)
    finally:
        driver.close()

    return {"mode": "live_neo4j_merge", **summary}


def main() -> None:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    parser = argparse.ArgumentParser(description="Validate and load SignBridge AI Neo4j ontology.")
    parser.add_argument("--dry-run", action="store_true", help="Validate schema without connecting to Neo4j.")
    args = parser.parse_args()

    payload = build_sample_ontology()
    uri = os.getenv("NEO4J_URI")
    user = os.getenv("NEO4J_USERNAME")
    pwd = os.getenv("NEO4J_PASSWORD")

    if args.dry_run or not (uri and user and pwd and "change-me" not in pwd):
        report = {"mode": "dry_run_validated", **validate_ontology(payload)}
        print(json.dumps(report, indent=2))
        return

    report = load_into_neo4j(payload, uri=uri, username=user, password=pwd)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
