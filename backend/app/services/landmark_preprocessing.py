"""Shared landmark preprocessing pipeline for training and real-time inference.

CRITICAL INVARIANT:
Both offline dataset extraction (`ml/scripts/extract_keypoints.py`) and live
WebSocket inference (`backend/app/services/isl_inference.py`) MUST import and
use this module so training-time and inference-time features never diverge.

Feature layout per frame (FEATURE_DIM = 220):
  - Left hand:  21 landmarks * 4 (x, y, z, visibility) =  84
  - Right hand: 21 landmarks * 4 (x, y, z, visibility) =  84
  - Upper pose: 13 landmarks * 4 (x, y, z, visibility) =  52
    Selected MediaPipe Pose indices:
      0 (nose),
      11 (left_shoulder), 12 (right_shoulder),
      13 (left_elbow),    14 (right_elbow),
      15 (left_wrist),    16 (right_wrist),
      17 (left_pinky),    18 (right_pinky),
      19 (left_index),    20 (right_index),
      23 (left_hip),      24 (right_hip)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

NUM_HAND_LANDMARKS = 21
NUM_POSE_LANDMARKS = 33
UPPER_POSE_INDICES: tuple[int, ...] = (0, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 24)
LANDMARK_COORDS = 4  # x, y, z, visibility

LEFT_HAND_DIM = NUM_HAND_LANDMARKS * LANDMARK_COORDS  # 84
RIGHT_HAND_DIM = NUM_HAND_LANDMARKS * LANDMARK_COORDS  # 84
POSE_DIM = len(UPPER_POSE_INDICES) * LANDMARK_COORDS  # 52
FEATURE_DIM = LEFT_HAND_DIM + RIGHT_HAND_DIM + POSE_DIM  # 220

DEFAULT_SEQ_LEN = 45
MIN_SEQ_LEN = 30
MAX_SEQ_LEN = 60
EPS = 1e-6


@dataclass(frozen=True)
class PreprocessedSequence:
    """Output of preprocessing a variable-length sequence of landmark frames."""

    features: np.ndarray  # shape: (seq_len, FEATURE_DIM), float32
    mask: np.ndarray  # shape: (seq_len,), float32 (1.0=real/resampled, 0.0=padded)
    raw_frame_count: int
    valid_frame_count: int
    is_valid: bool
    stats: dict[str, float]


def _parse_landmark_list(
    raw: Any,
    expected_count: int,
) -> tuple[np.ndarray, bool]:
    """Parse a raw landmark list into shape (expected_count, 4) float32 array.

    Accepts list of dicts ({x, y, z, visibility/presence}) or list/ndarray of
    sequences ([x, y, z] or [x, y, z, vis]). Returns (zeros, False) if missing.
    """
    out = np.zeros((expected_count, LANDMARK_COORDS), dtype=np.float32)
    if raw is None:
        return out, False

    if isinstance(raw, np.ndarray):
        if raw.ndim != 2 or raw.shape[0] < expected_count or raw.shape[1] < 3:
            return out, False
        out[:, :3] = np.nan_to_num(raw[:expected_count, :3], nan=0.0, posinf=0.0, neginf=0.0)
        if raw.shape[1] >= 4:
            out[:, 3] = np.clip(
                np.nan_to_num(raw[:expected_count, 3], nan=0.0, posinf=1.0, neginf=0.0),
                0.0,
                1.0,
            )
        else:
            out[:, 3] = 1.0
        return out, True

    if not isinstance(raw, (list, tuple)) or len(raw) < expected_count:
        return out, False

    for i in range(expected_count):
        lm = raw[i]
        if isinstance(lm, dict):
            x = float(lm.get("x", 0.0))
            y = float(lm.get("y", 0.0))
            z = float(lm.get("z", 0.0))
            raw_vis = lm.get("visibility")
            raw_pres = lm.get("presence")
            if raw_vis is not None:
                vis_f = float(raw_vis)
            elif raw_pres is not None:
                vis_f = float(raw_pres)
            else:
                # Neutral presence score when detector omits per-landmark visibility (common on hands).
                vis_f = 0.85
        elif isinstance(lm, (list, tuple)) and len(lm) >= 3:
            x, y, z = float(lm[0]), float(lm[1]), float(lm[2])
            vis_f = float(lm[3]) if len(lm) >= 4 else 0.85
        else:
            return np.zeros((expected_count, LANDMARK_COORDS), dtype=np.float32), False

        if not (np.isfinite(x) and np.isfinite(y) and np.isfinite(z) and np.isfinite(vis_f)):
            x, y, z, vis_f = 0.0, 0.0, 0.0, 0.0
        out[i] = (x, y, z, float(np.clip(vis_f, 0.0, 1.0)))

    return out, True


def _compute_shoulder_frame(pose: np.ndarray, pose_present: bool) -> tuple[np.ndarray, float]:
    """Compute shoulder center (x, y, z) and shoulder width scale factor."""
    if not pose_present:
        return np.zeros(3, dtype=np.float32), 1.0

    left_sh = pose[11, :3]
    right_sh = pose[12, :3]
    left_vis = pose[11, 3]
    right_vis = pose[12, 3]

    if left_vis > 0.1 and right_vis > 0.1:
        center = 0.5 * (left_sh + right_sh)
        width = float(np.linalg.norm(left_sh[:2] - right_sh[:2]))
        if width < EPS:
            width = 1.0
        return center.astype(np.float32), width

    # Fallback: use hip midpoint if shoulders occluded
    left_hip = pose[23, :3]
    right_hip = pose[24, :3]
    if pose[23, 3] > 0.1 and pose[24, 3] > 0.1:
        center = 0.5 * (left_hip + right_hip)
        width = float(np.linalg.norm(left_hip[:2] - right_hip[:2]))
        return center.astype(np.float32), max(width, EPS)

    return np.zeros(3, dtype=np.float32), 1.0


def _normalize_landmarks(
    landmarks: np.ndarray,
    present: bool,
    center: np.ndarray,
    scale: float,
) -> np.ndarray:
    """Center and scale (x, y, z) coordinates while preserving visibility."""
    out = landmarks.copy()
    if not present:
        return np.zeros_like(out)

    safe_scale = scale if scale > EPS else 1.0
    out[:, :3] = (out[:, :3] - center) / safe_scale
    # Clip extreme outliers caused by noisy detections
    out[:, :3] = np.clip(out[:, :3], -5.0, 5.0)
    return out


def validate_and_extract_frame(frame: dict[str, Any]) -> tuple[np.ndarray, dict[str, float]]:
    """Validate, order hands consistently, normalize, and flatten a single frame.

    Expected frame dict keys (all optional, missing keys treated as absent):
      - "left_hand": list of 21 landmarks
      - "right_hand": list of 21 landmarks
      - "pose": list of 33 MediaPipe Pose landmarks
    """
    if not isinstance(frame, dict):
        return np.zeros(FEATURE_DIM, dtype=np.float32), {
            "left_hand_present": 0.0,
            "right_hand_present": 0.0,
            "pose_present": 0.0,
            "mean_visibility": 0.0,
            "missing_ratio": 1.0,
        }

    left_hand, left_present = _parse_landmark_list(frame.get("left_hand"), NUM_HAND_LANDMARKS)
    right_hand, right_present = _parse_landmark_list(frame.get("right_hand"), NUM_HAND_LANDMARKS)
    pose, pose_present = _parse_landmark_list(frame.get("pose"), NUM_POSE_LANDMARKS)

    # Consistent handedness check using wrist positions when both hands are present
    # (guards against occasional flipped left/right labels from detectors).
    if (
        left_present
        and right_present
        and frame.get("auto_fix_handedness", False)
        and pose_present
        and pose[15, 3] > 0.2
        and pose[16, 3] > 0.2
    ):
        d_keep = np.linalg.norm(left_hand[0, :2] - pose[15, :2]) + np.linalg.norm(
            right_hand[0, :2] - pose[16, :2]
        )
        d_swap = np.linalg.norm(left_hand[0, :2] - pose[16, :2]) + np.linalg.norm(
            right_hand[0, :2] - pose[15, :2]
        )
        if d_swap + 1e-4 < d_keep:
            left_hand, right_hand = right_hand, left_hand

    center, scale = _compute_shoulder_frame(pose, pose_present)

    left_norm = _normalize_landmarks(left_hand, left_present, center, scale)
    right_norm = _normalize_landmarks(right_hand, right_present, center, scale)
    upper_pose = pose[list(UPPER_POSE_INDICES)]
    pose_norm = _normalize_landmarks(upper_pose, pose_present, center, scale)

    vec = np.concatenate(
        [left_norm.reshape(-1), right_norm.reshape(-1), pose_norm.reshape(-1)],
        axis=0,
    ).astype(np.float32)

    vis_values = np.concatenate(
        [left_norm[:, 3], right_norm[:, 3], pose_norm[:, 3]],
        axis=0,
    )
    total_landmarks = NUM_HAND_LANDMARKS * 2 + len(UPPER_POSE_INDICES)
    missing_count = int(np.sum(vis_values <= 0.1))

    pose_vis_mean = float(np.mean(pose_norm[:, 3])) if pose_present else 0.0
    hand_presence_ratio = 0.5 * ((1.0 if left_present else 0.0) + (1.0 if right_present else 0.0))

    meta = {
        "left_hand_present": 1.0 if left_present else 0.0,
        "right_hand_present": 1.0 if right_present else 0.0,
        "pose_present": 1.0 if pose_present else 0.0,
        "hand_presence_ratio": hand_presence_ratio,
        "pose_mean_visibility": pose_vis_mean,
        "mean_visibility": float(np.mean(vis_values)),
        "missing_ratio": float(missing_count / total_landmarks),
    }
    return vec, meta


def temporal_resample(sequence: np.ndarray, target_len: int) -> np.ndarray:
    """Linearly resample a (T, D) sequence to (target_len, D)."""
    t, d = sequence.shape
    if t == target_len:
        return sequence.astype(np.float32)
    if t == 1:
        return np.repeat(sequence, target_len, axis=0).astype(np.float32)

    src_idx = np.linspace(0.0, float(t - 1), num=t)
    dst_idx = np.linspace(0.0, float(t - 1), num=target_len)
    out = np.empty((target_len, d), dtype=np.float32)
    for col in range(d):
        out[:, col] = np.interp(dst_idx, src_idx, sequence[:, col])
    return out


def preprocess_sequence(
    frames: list[dict[str, Any]],
    seq_len: int = DEFAULT_SEQ_LEN,
    strategy: str = "resample_or_pad",
) -> PreprocessedSequence:
    """Convert raw landmark frame dicts into a fixed-length normalized tensor.

    Strategies:
      - "resample_or_pad": pad shorter sequences with zeros, resample longer ones.
      - "pad_or_truncate": pad shorter sequences, center-truncate longer ones.
      - "resample": always linearly resample non-empty sequences to `seq_len`.
    """
    if seq_len <= 0:
        raise ValueError(f"seq_len must be positive, got {seq_len}")
    if strategy not in {"resample_or_pad", "pad_or_truncate", "resample"}:
        raise ValueError(f"Unsupported strategy: {strategy}")

    empty_stats = {
        "left_hand_visible_ratio": 0.0,
        "right_hand_visible_ratio": 0.0,
        "hand_presence_ratio": 0.0,
        "pose_detected_ratio": 0.0,
        "pose_mean_visibility": 0.0,
        "mean_visibility": 0.0,
        "missing_landmark_ratio": 1.0,
        "mean_hand_displacement": 0.0,
    }

    if not frames:
        return PreprocessedSequence(
            features=np.zeros((seq_len, FEATURE_DIM), dtype=np.float32),
            mask=np.zeros(seq_len, dtype=np.float32),
            raw_frame_count=0,
            valid_frame_count=0,
            is_valid=False,
            stats=empty_stats,
        )

    vecs: list[np.ndarray] = []
    metas: list[dict[str, float]] = []
    for frame in frames:
        vec, meta = validate_and_extract_frame(frame)
        vecs.append(vec)
        metas.append(meta)

    arr = np.stack(vecs, axis=0)  # (T, FEATURE_DIM)
    raw_count = arr.shape[0]
    valid_count = int(
        sum(
            1
            for m in metas
            if m["left_hand_present"] > 0 or m["right_hand_present"] > 0 or m["pose_present"] > 0
        )
    )

    if valid_count == 0:
        return PreprocessedSequence(
            features=np.zeros((seq_len, FEATURE_DIM), dtype=np.float32),
            mask=np.zeros(seq_len, dtype=np.float32),
            raw_frame_count=raw_count,
            valid_frame_count=0,
            is_valid=False,
            stats=empty_stats,
        )

    # Apply temporal length adjustment
    if strategy == "resample":
        out_features = temporal_resample(arr, seq_len)
        out_mask = np.ones(seq_len, dtype=np.float32)
    elif strategy == "resample_or_pad":
        if raw_count < seq_len:
            out_features = np.zeros((seq_len, FEATURE_DIM), dtype=np.float32)
            out_features[:raw_count] = arr
            out_mask = np.zeros(seq_len, dtype=np.float32)
            out_mask[:raw_count] = 1.0
        elif raw_count > seq_len:
            out_features = temporal_resample(arr, seq_len)
            out_mask = np.ones(seq_len, dtype=np.float32)
        else:
            out_features = arr.astype(np.float32)
            out_mask = np.ones(seq_len, dtype=np.float32)
    else:  # pad_or_truncate
        if raw_count < seq_len:
            out_features = np.zeros((seq_len, FEATURE_DIM), dtype=np.float32)
            out_features[:raw_count] = arr
            out_mask = np.zeros(seq_len, dtype=np.float32)
            out_mask[:raw_count] = 1.0
        else:
            start = (raw_count - seq_len) // 2
            out_features = arr[start : start + seq_len].astype(np.float32)
            out_mask = np.ones(seq_len, dtype=np.float32)

    # Estimate mean inter-frame hand displacement (wrist landmarks)
    mean_disp = 0.0
    if raw_count > 1:
        left_wrist = arr[:, :3]
        right_wrist = arr[:, LEFT_HAND_DIM : LEFT_HAND_DIM + 3]
        l_disp = np.linalg.norm(np.diff(left_wrist, axis=0), axis=1)
        r_disp = np.linalg.norm(np.diff(right_wrist, axis=0), axis=1)
        mean_disp = float(np.mean(0.5 * (l_disp + r_disp)))

    stats = {
        "left_hand_visible_ratio": float(np.mean([m["left_hand_present"] for m in metas])),
        "right_hand_visible_ratio": float(np.mean([m["right_hand_present"] for m in metas])),
        "hand_presence_ratio": float(np.mean([m["hand_presence_ratio"] for m in metas])),
        "pose_detected_ratio": float(np.mean([m["pose_present"] for m in metas])),
        "pose_mean_visibility": float(np.mean([m["pose_mean_visibility"] for m in metas])),
        "mean_visibility": float(np.mean([m["mean_visibility"] for m in metas])),
        "missing_landmark_ratio": float(np.mean([m["missing_ratio"] for m in metas])),
        "mean_hand_displacement": mean_disp,
    }

    return PreprocessedSequence(
        features=out_features,
        mask=out_mask,
        raw_frame_count=raw_count,
        valid_frame_count=valid_count,
        is_valid=True,
        stats=stats,
    )
