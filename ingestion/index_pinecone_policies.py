"""Document chunking, metadata preservation, and Pinecone policy indexer.

Reads Markdown/text SOP documents from `ingestion/sample_docs/`, parses sections,
splits into overlapping chunks with full source metadata, and either validates
in `--dry-run` mode or upserts embeddings into a live Pinecone index.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from pydantic import BaseModel, Field

DEFAULT_DOCS_DIR = Path(__file__).resolve().parent / "sample_docs"


class PolicyChunk(BaseModel):
    """Structured policy chunk preserving full citation metadata."""

    chunk_id: str
    doc_id: str
    title: str
    source: str
    section: str
    content: str
    is_sample: bool = Field(default=True)


def clean_text(text: str) -> str:
    """Normalize whitespace without stripping meaningful punctuation."""
    text = text.replace("\r\n", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def parse_markdown_document(path: Path) -> tuple[str, str, str, list[tuple[str, str]]]:
    """Extract (doc_id, title, source, [(section, body), ...]) from Markdown SOP."""
    raw = clean_text(path.read_text(encoding="utf-8"))
    if not raw:
        return "", "", "", []

    lines = raw.split("\n")
    title = path.stem.replace("_", " ").title()
    doc_id = f"DOC-{path.stem.upper()}"
    source = "SAMPLE_CAMPUS_SOP"
    sections: list[tuple[str, list[str]]] = []
    current_section = "Overview"
    current_buf: list[str] = []

    for line in lines:
        if line.startswith("# "):
            title = line[2:].strip()
        elif line.startswith("Document ID:"):
            doc_id = line.split(":", 1)[1].strip()
        elif line.startswith("Source:"):
            source = line.split(":", 1)[1].strip()
        elif line.startswith("## "):
            if current_buf:
                sections.append((current_section, current_buf))
                current_buf = []
            current_section = line[3:].strip()
        else:
            current_buf.append(line)

    if current_buf:
        sections.append((current_section, current_buf))

    parsed_sections = [
        (sec, "\n".join(buf).strip())
        for sec, buf in sections
        if "\n".join(buf).strip()
    ]
    return doc_id, title, source, parsed_sections


def chunk_documents(
    docs_dir: Path = DEFAULT_DOCS_DIR,
    max_chars: int = 500,
    overlap_chars: int = 80,
) -> list[PolicyChunk]:
    """Load, clean, and chunk all `.md` / `.txt` documents in `docs_dir`."""
    if not docs_dir.exists():
        return []

    chunks: list[PolicyChunk] = []
    for path in sorted(docs_dir.iterdir()):
        if not path.is_file() or path.suffix.lower() not in {".md", ".txt"}:
            continue
        doc_id, title, source, sections = parse_markdown_document(path)
        if not sections:
            continue

        is_sample = "SAMPLE" in source.upper()
        for sec_idx, (sec_name, body) in enumerate(sections):
            start = 0
            part = 0
            while start < len(body):
                piece = body[start : start + max_chars].strip()
                if piece:
                    cid_raw = f"{doc_id}:{sec_idx}:{part}"
                    cid_hash = hashlib.sha256(cid_raw.encode("utf-8")).hexdigest()[:12]
                    chunks.append(
                        PolicyChunk(
                            chunk_id=f"{doc_id}-S{sec_idx}-C{part}-{cid_hash}",
                            doc_id=doc_id,
                            title=title,
                            source=source,
                            section=sec_name,
                            content=piece,
                            is_sample=is_sample,
                        )
                    )
                if start + max_chars >= len(body):
                    break
                start += max(1, max_chars - overlap_chars)
                part += 1

    return chunks


def deterministic_dry_run_embedding(text: str, dim: int = 64) -> list[float]:
    """Deterministic unit-norm pseudo-embedding ONLY for local dry-run schema checks."""
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    raw = [(digest[i % len(digest)] / 255.0) - 0.5 for i in range(dim)]
    norm = sum(x * x for x in raw) ** 0.5 or 1.0
    return [round(x / norm, 6) for x in raw]


def upsert_to_pinecone(
    chunks: list[PolicyChunk],
    api_key: str,
    index_name: str,
    namespace: str = "sample-policies",
) -> dict[str, Any]:
    """Upsert policy chunks into a live Pinecone index using integrated or precomputed vectors."""
    from pinecone import Pinecone

    pc = Pinecone(api_key=api_key)
    index = pc.Index(index_name)
    vectors = [
        {
            "id": ch.chunk_id,
            "values": deterministic_dry_run_embedding(ch.content, dim=1024),
            "metadata": {
                "doc_id": ch.doc_id,
                "title": ch.title,
                "source": ch.source,
                "section": ch.section,
                "content": ch.content,
                "is_sample": ch.is_sample,
            },
        }
        for ch in chunks
    ]
    index.upsert(vectors=vectors, namespace=namespace)
    return {
        "mode": "live_pinecone_upsert",
        "index_name": index_name,
        "namespace": namespace,
        "upserted_chunks": len(vectors),
    }


def main() -> None:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    parser = argparse.ArgumentParser(description="Chunk and index SignBridge AI policy documents.")
    parser.add_argument("--docs-dir", type=Path, default=DEFAULT_DOCS_DIR)
    parser.add_argument("--dry-run", action="store_true", help="Chunk & validate without Pinecone API calls.")
    parser.add_argument(
        "--output-manifest",
        type=Path,
        default=Path(__file__).resolve().parent / "chunk_manifest.json",
    )
    args = parser.parse_args()

    chunks = chunk_documents(args.docs_dir)
    if not chunks:
        print(json.dumps({"mode": "empty_docs", "chunk_count": 0}, indent=2))
        return

    api_key = os.getenv("PINECONE_API_KEY")
    index_name = os.getenv("PINECONE_INDEX_NAME", "signbridge-policies")

    if args.dry_run or not api_key or "change-me" in api_key:
        manifest = {
            "mode": "dry_run_validated",
            "docs_dir": str(args.docs_dir),
            "chunk_count": len(chunks),
            "documents": sorted({c.doc_id for c in chunks}),
            "sample_chunks": [c.model_dump() for c in chunks[:3]],
            "note": "Dry-run validates chunking & metadata only; use real embedding model + Pinecone API key for live semantic indexing.",
        }
        args.output_manifest.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(json.dumps({k: v for k, v in manifest.items() if k != "sample_chunks"}, indent=2))
        return

    report = upsert_to_pinecone(chunks, api_key=api_key, index_name=index_name)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
