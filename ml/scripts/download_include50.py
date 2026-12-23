"""Verify and optionally download AI4Bharat INCLUDE / INCLUDE-50 files from Zenodo.

Default mode (`--metadata-only`) queries Zenodo record 4010759 metadata without
downloading any large archives. This lets us verify license, file names, exact
sizes, and checksums before committing bandwidth or disk space.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any

import httpx
from tqdm import tqdm

ZENODO_RECORD_ID = "4010759"
ZENODO_API_URL = f"https://zenodo.org/api/records/{ZENODO_RECORD_ID}"
DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parents[1] / "datasets"


def format_bytes(num_bytes: int) -> str:
    """Format byte size as a human-readable string."""
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024.0:
            return f"{size:.2f} {unit}"
        size /= 1024.0
    return f"{size:.2f} PB"


def fetch_zenodo_metadata(record_id: str = ZENODO_RECORD_ID, timeout: float = 30.0) -> dict[str, Any]:
    """Fetch public record metadata from Zenodo REST API."""
    url = f"https://zenodo.org/api/records/{record_id}"
    with httpx.Client(timeout=timeout, follow_redirects=True) as client:
        response = client.get(url)
        response.raise_for_status()
        return response.json()


def summarize_metadata(raw: dict[str, Any]) -> dict[str, Any]:
    """Extract key dataset facts and file manifest from raw Zenodo JSON."""
    meta = raw.get("metadata", {})
    files = raw.get("files", [])
    manifest = []
    total_bytes = 0
    for f in files:
        size = int(f.get("size", 0))
        total_bytes += size
        manifest.append(
            {
                "key": f.get("key"),
                "size_bytes": size,
                "size_human": format_bytes(size),
                "checksum": f.get("checksum"),
                "download_url": f.get("links", {}).get("self"),
            }
        )

    return {
        "record_id": raw.get("id"),
        "title": meta.get("title"),
        "doi": raw.get("doi"),
        "license": meta.get("license", {}).get("id"),
        "access_right": meta.get("access_right"),
        "publication_date": meta.get("publication_date"),
        "file_count": len(manifest),
        "total_size_bytes": total_bytes,
        "total_size_human": format_bytes(total_bytes),
        "known_limitations_to_verify": [
            "Confirm exact INCLUDE-50 subset video count and label list after extraction.",
            "Confirm whether signer-ID metadata is absent (affects signer-independent splitting).",
            "Recordings noted as Chennai-based; document regional ISL variation limitation.",
        ],
        "files": manifest,
    }


def verify_md5(file_path: Path, expected_checksum: str | None) -> bool:
    """Verify Zenodo checksum (format: 'md5:<hex>') for file integrity."""
    if not expected_checksum or not expected_checksum.startswith("md5:"):
        return True
    expected_hex = expected_checksum.split(":", 1)[1].strip().lower()
    digest = hashlib.md5()  # noqa: S324 - integrity check matching Zenodo manifest
    with file_path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest().lower() == expected_hex


def download_single_file(entry: dict[str, Any], output_dir: Path) -> Path:
    """Stream-download one verified file from Zenodo with progress bar."""
    url = entry["download_url"]
    filename = entry["key"]
    if not url or not filename:
        raise ValueError(f"Invalid manifest entry: {entry}")

    dest = output_dir / filename
    output_dir.mkdir(parents=True, exist_ok=True)
    total = int(entry.get("size_bytes", 0))

    with httpx.Client(timeout=60.0, follow_redirects=True) as client:
        with client.stream("GET", url) as resp:
            resp.raise_for_status()
            with dest.open("wb") as fh, tqdm(
                total=total or None,
                unit="B",
                unit_scale=True,
                desc=filename,
            ) as bar:
                for chunk in resp.iter_bytes(chunk_size=1024 * 1024):
                    fh.write(chunk)
                    bar.update(len(chunk))

    if not verify_md5(dest, entry.get("checksum")):
        dest.unlink(missing_ok=True)
        raise RuntimeError(f"Checksum verification failed for {filename}; deleted corrupt file.")

    return dest


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Inspect Zenodo INCLUDE/INCLUDE-50 metadata and optionally download one archive."
    )
    parser.add_argument("--record-id", default=ZENODO_RECORD_ID, help="Zenodo record ID.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Directory for metadata JSON and optional downloads.",
    )
    parser.add_argument(
        "--download-file",
        type=str,
        default=None,
        help="Exact filename key from Zenodo manifest to download (never downloads all blindly).",
    )
    args = parser.parse_args()

    raw = fetch_zenodo_metadata(args.record_id)
    summary = summarize_metadata(raw)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    meta_path = args.output_dir / "include50_metadata.json"
    meta_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print(f"Title: {summary['title']}")
    print(f"DOI: {summary['doi']}")
    print(f"License: {summary['license']} | Access: {summary['access_right']}")
    print(f"Files: {summary['file_count']} | Total size: {summary['total_size_human']}")
    print(f"Saved metadata to: {meta_path}")

    for item in summary["files"][:15]:
        print(f"  - {item['key']} ({item['size_human']})")
    if summary["file_count"] > 15:
        print(f"  ... and {summary['file_count'] - 15} more files (see JSON manifest)")

    if args.download_file:
        matches = [f for f in summary["files"] if f["key"] == args.download_file]
        if not matches:
            raise SystemExit(f"File '{args.download_file}' not found in Zenodo manifest.")
        dest = download_single_file(matches[0], args.output_dir)
        print(f"Downloaded and verified: {dest}")


if __name__ == "__main__":
    main()
