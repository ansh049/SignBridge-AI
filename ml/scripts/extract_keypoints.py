"""Offline video-to-landmark extraction pipeline for ISL datasets (INCLUDE-50).

Extracts dual-hand (21x2) and upper-body pose landmarks per frame using MediaPipe
Tasks Vision, normalizes them with the EXACT shared preprocessing module used by
the FastAPI backend (`backend/app/services/landmark_preprocessing.py`), saves
compact `.npz` feature files, checks duplicates, validates labels, and generates
dataset statistics + reproducible train/val/test splits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import numpy as np

# Reuse the exact shared preprocessing module used at inference time.
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.landmark_preprocessing import (  # noqa: E402
    DEFAULT_SEQ_LEN,
    FEATURE_DIM,
    preprocess_sequence,
)


def sha256_file(path: Path) -> str:
    """Compute SHA-256 hash of a file for duplicate detection."""
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def discover_videos(dataset_root: Path, extensions: tuple[str, ...] = (".mp4", ".mov", ".avi")) -> list[tuple[str, Path]]:
    """Discover videos organized as `<label>/<video>.mp4` or nested `<category>/<label>/<video>.mp4`."""
    entries: list[tuple[str, Path]] = []
    if not dataset_root.exists():
        return entries

    for video in sorted(dataset_root.rglob("*")):
        if not video.is_file() or video.suffix.lower() not in extensions:
            continue
        rel_parts = video.relative_to(dataset_root).parts
        if any(part.startswith(".") or part == "__MACOSX" for part in rel_parts):
            continue
        if len(rel_parts) >= 2:
            # Uses the immediate parent folder name so both `<label>/<video>` and
            # INCLUDE-50 `<category>/<label>/<video>` map to the actual sign label.
            label = video.parent.name.strip()
        else:
            continue
        if label:
            entries.append((label, video))
    return entries


_MEDIAPIPE_GPU_FAILED = False


def extract_frames_with_mediapipe(
    video_path: Path,
    hand_model_path: Path,
    pose_model_path: Path,
    max_frames: int = 150,
    delegate: str = "auto",
) -> list[dict[str, Any]]:
    """Process one video frame-by-frame using MediaPipe Hand & Pose Landmarkers."""
    global _MEDIAPIPE_GPU_FAILED
    import cv2
    import mediapipe as mp
    from mediapipe.tasks import python as mp_python
    from mediapipe.tasks.python import vision

    if not hand_model_path.exists() or not pose_model_path.exists():
        raise FileNotFoundError(
            "MediaPipe .task model files are required: "
            f"hand={hand_model_path} (exists={hand_model_path.exists()}), "
            f"pose={pose_model_path} (exists={pose_model_path.exists()})"
        )

    def _build_detectors(use_gpu: bool) -> tuple[Any, Any]:
        del_enum = (
            mp_python.BaseOptions.Delegate.GPU
            if use_gpu
            else mp_python.BaseOptions.Delegate.CPU
        )
        hand_opts = vision.HandLandmarkerOptions(
            base_options=mp_python.BaseOptions(
                model_asset_path=str(hand_model_path), delegate=del_enum
            ),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
        )
        pose_opts = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(
                model_asset_path=str(pose_model_path), delegate=del_enum
            ),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
        )
        return (
            vision.HandLandmarker.create_from_options(hand_opts),
            vision.PoseLandmarker.create_from_options(pose_opts),
        )

    pref = delegate.lower()
    if pref == "gpu":
        hand_det, pose_det = _build_detectors(use_gpu=True)
    elif pref == "cpu" or _MEDIAPIPE_GPU_FAILED:
        hand_det, pose_det = _build_detectors(use_gpu=False)
    else:
        try:
            hand_det, pose_det = _build_detectors(use_gpu=True)
        except Exception as exc:
            _MEDIAPIPE_GPU_FAILED = True
            print(f"[extract_keypoints] MediaPipe GPU delegate unavailable ({exc}); falling back to CPU delegate.")
            hand_det, pose_det = _build_detectors(use_gpu=False)

    frames: list[dict[str, Any]] = []
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        hand_det.close()
        pose_det.close()
        raise RuntimeError(f"Could not open video file: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frame_idx = 0

    try:
        with hand_det, pose_det:
            while frame_idx < max_frames:
                ok, bgr = cap.read()
                if not ok:
                    break
                rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
                mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                timestamp_ms = int((frame_idx / fps) * 1000.0)

                hand_res = hand_det.detect_for_video(mp_image, timestamp_ms)
                pose_res = pose_det.detect_for_video(mp_image, timestamp_ms)

                left_hand = None
                right_hand = None
                if hand_res.hand_landmarks and hand_res.handedness:
                    for landmarks, handedness in zip(
                        hand_res.hand_landmarks, hand_res.handedness, strict=False
                    ):
                        category = handedness[0].category_name.lower() if handedness else ""
                        parsed = [
                            {
                                "x": lm.x,
                                "y": lm.y,
                                "z": lm.z,
                                "visibility": getattr(lm, "visibility", None),
                                "presence": getattr(lm, "presence", 1.0),
                            }
                            for lm in landmarks
                        ]
                        if category == "left":
                            left_hand = parsed
                        elif category == "right":
                            right_hand = parsed

                pose_landmarks = None
                if pose_res.pose_landmarks:
                    pose_landmarks = [
                        {
                            "x": lm.x,
                            "y": lm.y,
                            "z": lm.z,
                            "visibility": getattr(lm, "visibility", 1.0),
                        }
                        for lm in pose_res.pose_landmarks[0]
                    ]

                frames.append(
                    {
                        "left_hand": left_hand,
                        "right_hand": right_hand,
                        "pose": pose_landmarks,
                        "auto_fix_handedness": True,
                    }
                )
                frame_idx += 1
    finally:
        cap.release()

    return frames


def save_sample_npz(
    output_path: Path,
    features: np.ndarray,
    mask: np.ndarray,
    label: str,
    video_name: str,
    stats: dict[str, float],
    raw_frame_count: int,
    valid_frame_count: int,
) -> None:
    """Save one preprocessed sample in compact `.npz` format."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        output_path,
        features=features.astype(np.float32),
        mask=mask.astype(np.float32),
        label=np.array(label),
        video_name=np.array(video_name),
        raw_frame_count=np.array(raw_frame_count, dtype=np.int32),
        valid_frame_count=np.array(valid_frame_count, dtype=np.int32),
        left_hand_visible_ratio=np.array(stats["left_hand_visible_ratio"], dtype=np.float32),
        right_hand_visible_ratio=np.array(stats["right_hand_visible_ratio"], dtype=np.float32),
        pose_detected_ratio=np.array(stats["pose_detected_ratio"], dtype=np.float32),
        mean_visibility=np.array(stats["mean_visibility"], dtype=np.float32),
        pose_mean_visibility=np.array(stats.get("pose_mean_visibility", stats["mean_visibility"]), dtype=np.float32),
        hand_presence_ratio=np.array(
            stats.get(
                "hand_presence_ratio",
                0.5 * (stats["left_hand_visible_ratio"] + stats["right_hand_visible_ratio"]),
            ),
            dtype=np.float32,
        ),
        missing_landmark_ratio=np.array(stats["missing_landmark_ratio"], dtype=np.float32),
        mean_hand_displacement=np.array(stats["mean_hand_displacement"], dtype=np.float32),
    )


def create_stratified_splits(
    items: list[dict[str, Any]],
    train_ratio: float = 0.7,
    val_ratio: float = 0.15,
    seed: int = 42,
) -> dict[str, list[str]]:
    """Create reproducible stratified train/val/test splits by label."""
    rng = random.Random(seed)
    by_label: dict[str, list[str]] = defaultdict(list)
    for item in items:
        if item["is_valid"]:
            by_label[item["label"]].append(item["npz_path"])

    splits: dict[str, list[str]] = {"train": [], "val": [], "test": []}
    for label in sorted(by_label):
        paths = list(by_label[label])
        rng.shuffle(paths)
        n = len(paths)
        if n <= 2:
            splits["train"].extend(paths)
            continue
        n_train = max(1, int(round(n * train_ratio)))
        n_val = max(1, int(round(n * val_ratio)))
        if n_train + n_val >= n:
            n_val = max(1, n - n_train - 1)
        splits["train"].extend(paths[:n_train])
        splits["val"].extend(paths[n_train : n_train + n_val])
        splits["test"].extend(paths[n_train + n_val :])

    return splits


def generate_synthetic_demo_dataset(
    output_dir: Path,
    num_classes: int = 5,
    samples_per_class: int = 6,
    seq_len: int = DEFAULT_SEQ_LEN,
    seed: int = 42,
) -> dict[str, Any]:
    """Generate a small synthetic `.npz` dataset to validate downstream ML stages."""
    rng = np.random.default_rng(seed)
    labels = [f"SIGN_{i:02d}" for i in range(num_classes)]
    records: list[dict[str, Any]] = []

    for class_idx, label in enumerate(labels):
        for sample_idx in range(samples_per_class):
            t_raw = int(rng.integers(25, 55))
            frames: list[dict[str, Any]] = []
            phase = class_idx * 0.8
            for t in range(t_raw):
                shift = 0.08 * np.sin(0.2 * t + phase)
                left = [
                    {
                        "x": 0.4 + 0.01 * j + shift,
                        "y": 0.5 + 0.01 * (j % 5),
                        "z": 0.0,
                        "visibility": 0.9,
                    }
                    for j in range(21)
                ]
                right = [
                    {
                        "x": 0.6 + 0.01 * j - shift,
                        "y": 0.5 + 0.01 * (j % 5),
                        "z": 0.0,
                        "visibility": 0.9,
                    }
                    for j in range(21)
                ]
                pose = [
                    {"x": 0.5, "y": 0.35, "z": 0.0, "visibility": 0.95}
                    for _ in range(33)
                ]
                pose[11] = {"x": 0.35, "y": 0.4, "z": 0.0, "visibility": 0.98}
                pose[12] = {"x": 0.65, "y": 0.4, "z": 0.0, "visibility": 0.98}
                frames.append({"left_hand": left, "right_hand": right, "pose": pose})

            seq = preprocess_sequence(frames, seq_len=seq_len)
            name = f"{label}_{sample_idx:03d}.npz"
            out_path = output_dir / "samples" / label / name
            save_sample_npz(
                out_path,
                seq.features,
                seq.mask,
                label,
                name,
                seq.stats,
                seq.raw_frame_count,
                seq.valid_frame_count,
            )
            records.append(
                {
                    "label": label,
                    "npz_path": str(out_path.relative_to(output_dir)),
                    "is_valid": seq.is_valid,
                    "raw_frame_count": seq.raw_frame_count,
                    "missing_landmark_ratio": seq.stats["missing_landmark_ratio"],
                }
            )

    splits = create_stratified_splits(records, seed=seed)
    report = {
        "mode": "synthetic_smoke_dataset",
        "feature_dim": FEATURE_DIM,
        "seq_len": seq_len,
        "num_samples": len(records),
        "num_valid_samples": sum(1 for r in records if r["is_valid"]),
        "class_counts": dict(Counter(r["label"] for r in records)),
        "duplicate_count": 0,
        "split_sizes": {k: len(v) for k, v in splits.items()},
        "note": "Synthetic data only for pipeline validation; NOT real ISL recordings.",
    }
    (output_dir / "extraction_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (output_dir / "splits.json").write_text(json.dumps(splits, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract normalized MediaPipe landmarks from ISL videos.")
    parser.add_argument("--dataset-root", type=Path, default=None, help="Root folder `<label>/<video>.mp4`.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=REPO_ROOT / "ml" / "datasets" / "extracted",
        help="Destination folder for `.npz` files and reports.",
    )
    parser.add_argument("--hand-model", type=Path, default=REPO_ROOT / "ml" / "models" / "hand_landmarker.task")
    parser.add_argument("--pose-model", type=Path, default=REPO_ROOT / "ml" / "models" / "pose_landmarker_lite.task")
    parser.add_argument("--seq-len", type=int, default=DEFAULT_SEQ_LEN)
    parser.add_argument("--limit", type=int, default=0, help="Process at most N videos (0 = all).")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--delegate",
        choices=["auto", "gpu", "cpu"],
        default="auto",
        help="MediaPipe Tasks delegate (`auto` tries GPU then falls back to CPU).",
    )
    parser.add_argument(
        "--generate-synthetic",
        action="store_true",
        help="Generate a small synthetic `.npz` dataset to verify the extraction schema.",
    )
    args = parser.parse_args()

    if args.generate_synthetic:
        report = generate_synthetic_demo_dataset(args.output_dir, seq_len=args.seq_len, seed=args.seed)
        print(json.dumps(report, indent=2))
        return

    if args.dataset_root is None:
        raise SystemExit("Provide --dataset-root <path> or --generate-synthetic.")

    videos = discover_videos(args.dataset_root)
    if args.limit > 0:
        videos = videos[: args.limit]
    if not videos:
        raise SystemExit(f"No videos found under {args.dataset_root}")

    seen_hashes: dict[str, Path] = {}
    duplicates: list[dict[str, str]] = []
    records: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []

    for idx, (label, video_path) in enumerate(videos, start=1):
        file_hash = sha256_file(video_path)
        if file_hash in seen_hashes:
            duplicates.append({"duplicate": str(video_path), "original": str(seen_hashes[file_hash])})
            continue
        seen_hashes[file_hash] = video_path

        try:
            frames = extract_frames_with_mediapipe(
                video_path,
                args.hand_model,
                args.pose_model,
                delegate=args.delegate,
            )
            seq = preprocess_sequence(frames, seq_len=args.seq_len)
            out_path = args.output_dir / "samples" / label / f"{video_path.stem}.npz"
            save_sample_npz(
                out_path,
                seq.features,
                seq.mask,
                label,
                video_path.name,
                seq.stats,
                seq.raw_frame_count,
                seq.valid_frame_count,
            )
            records.append(
                {
                    "label": label,
                    "npz_path": str(out_path.relative_to(args.output_dir)),
                    "is_valid": seq.is_valid,
                    "raw_frame_count": seq.raw_frame_count,
                    "missing_landmark_ratio": seq.stats["missing_landmark_ratio"],
                }
            )
            if idx % 25 == 0 or idx == len(videos):
                print(f"[extract_keypoints] Processed {idx}/{len(videos)} videos (valid={sum(1 for r in records if r['is_valid'])})")
        except Exception as exc:
            errors.append({"video": str(video_path), "error": str(exc)})

    splits = create_stratified_splits(records, seed=args.seed)
    report = {
        "mode": "mediapipe_extraction",
        "delegate_requested": args.delegate,
        "feature_dim": FEATURE_DIM,
        "seq_len": args.seq_len,
        "discovered_videos": len(videos),
        "processed_samples": len(records),
        "valid_samples": sum(1 for r in records if r["is_valid"]),
        "duplicate_count": len(duplicates),
        "error_count": len(errors),
        "class_counts": dict(Counter(r["label"] for r in records)),
        "split_sizes": {k: len(v) for k, v in splits.items()},
        "duplicates": duplicates,
        "errors": errors,
    }
    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "extraction_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    if report["valid_samples"] == 0:
        sample_err = errors[:3]
        raise SystemExit(
            f"Extraction produced 0 valid samples (errors={len(errors)}). "
            f"First errors: {json.dumps(sample_err)}"
        )
    (args.output_dir / "splits.json").write_text(json.dumps(splits, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
