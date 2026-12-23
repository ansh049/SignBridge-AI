"""Unit tests for the shared landmark preprocessing pipeline."""

import numpy as np
import pytest

from app.services.landmark_preprocessing import (
    DEFAULT_SEQ_LEN,
    FEATURE_DIM,
    LEFT_HAND_DIM,
    preprocess_sequence,
    validate_and_extract_frame,
)


def _make_hand(offset_x: float = 0.0, vis: float = 0.9) -> list[dict[str, float]]:
    return [{"x": offset_x + i * 0.01, "y": 0.5, "z": 0.0, "visibility": vis} for i in range(21)]


def _make_pose(left_sh_x: float = 0.4, right_sh_x: float = 0.6) -> list[dict[str, float]]:
    pose = [{"x": 0.5, "y": 0.5, "z": 0.0, "visibility": 0.9} for _ in range(33)]
    pose[11] = {"x": left_sh_x, "y": 0.4, "z": 0.0, "visibility": 1.0}
    pose[12] = {"x": right_sh_x, "y": 0.4, "z": 0.0, "visibility": 1.0}
    return pose


def test_empty_sequence_returns_invalid_zeros() -> None:
    res = preprocess_sequence([], seq_len=DEFAULT_SEQ_LEN)
    assert res.is_valid is False
    assert res.features.shape == (DEFAULT_SEQ_LEN, FEATURE_DIM)
    assert np.all(res.features == 0.0)
    assert np.all(res.mask == 0.0)


def test_shoulder_normalization_centers_and_scales() -> None:
    frame = {
        "left_hand": _make_hand(0.5, vis=0.9),
        "right_hand": _make_hand(0.7, vis=0.9),
        "pose": _make_pose(left_sh_x=0.4, right_sh_x=0.6),
    }
    vec, meta = validate_and_extract_frame(frame)
    assert vec.shape == (FEATURE_DIM,)
    assert meta["left_hand_present"] == 1.0
    assert meta["right_hand_present"] == 1.0
    assert meta["pose_present"] == 1.0
    # Left wrist x=0.5, shoulder center x=0.5, width=0.2 => normalized x=0.0
    assert np.isclose(vec[0], 0.0, atol=1e-4)
    # Right wrist x=0.7, center=0.5, width=0.2 => normalized x=1.0
    assert np.isclose(vec[LEFT_HAND_DIM], 1.0, atol=1e-4)


def test_missing_landmarks_handled_safely() -> None:
    frame = {"left_hand": None, "right_hand": _make_hand(0.6), "pose": None}
    vec, meta = validate_and_extract_frame(frame)
    assert vec.shape == (FEATURE_DIM,)
    assert meta["left_hand_present"] == 0.0
    assert meta["right_hand_present"] == 1.0
    assert meta["pose_present"] == 0.0
    assert np.all(vec[:LEFT_HAND_DIM] == 0.0)
    assert np.isfinite(vec).all()


def test_short_sequence_padded_with_mask() -> None:
    frames = [{"left_hand": _make_hand(0.5), "pose": _make_pose()} for _ in range(10)]
    res = preprocess_sequence(frames, seq_len=30, strategy="resample_or_pad")
    assert res.is_valid is True
    assert res.features.shape == (30, FEATURE_DIM)
    assert res.mask.sum() == pytest.approx(10.0)
    assert np.all(res.features[10:] == 0.0)


def test_long_sequence_resampled_to_fixed_length() -> None:
    frames = [
        {"left_hand": _make_hand(0.4 + 0.005 * t), "right_hand": _make_hand(0.6), "pose": _make_pose()}
        for t in range(80)
    ]
    res = preprocess_sequence(frames, seq_len=45, strategy="resample_or_pad")
    assert res.is_valid is True
    assert res.features.shape == (45, FEATURE_DIM)
    assert np.all(res.mask == 1.0)
    assert res.stats["mean_hand_displacement"] > 0.0


def test_invalid_strategy_raises() -> None:
    with pytest.raises(ValueError, match="Unsupported strategy"):
        preprocess_sequence([], strategy="invalid")
