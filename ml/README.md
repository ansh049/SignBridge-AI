# SignBridge AI — ML Pipeline

This directory houses dataset preparation, MediaPipe landmark extraction, PyTorch ISL sequence training, ONNX export, and SHAP reliability auditor scripts.

## Directories

- `datasets/` — Local raw and extracted `.npz` features (gitignored).
- `checkpoints/` — PyTorch `.pt` training checkpoints (gitignored).
- `exports/` — Deployed `isl_model.onnx`, `label_map.json`, and `shap_auditor.joblib` (gitignored).
- `scripts/` — Reproducible Python CLI scripts (implemented in Stages 2–4).
- `notebooks/` — Ablation benchmarks and analysis notebooks.

## Important Notes

- Do **not** commit raw videos, `.npz` datasets, `.pt` checkpoints, or `.onnx` models to Git.
- Start with **INCLUDE-50** and the synthetic smoke-test mode before scaling.
- Use the shared `landmark_preprocessing.py` representation for both training and real-time inference.
