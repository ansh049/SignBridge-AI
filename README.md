# SignBridge AI

**Real-Time Indian Sign Language (ISL) Two-Way Accessibility Copilot**

SignBridge AI is a production-oriented, two-way accessibility platform bridging communication between deaf/hard-of-hearing individuals using **Indian Sign Language (ISL)** and hearing staff speaking or typing **English or Hindi** at public-service counters in India (university administration, banks, railways, hospitals, and government helpdesks).

---

## Project Status — All Stages Complete (0–14)

- [x] **Stage 0** — Requirement Analysis & Architecture Design
- [x] **Stage 1** — Repository Scaffold & Development Environment
- [x] **Stage 2** — Dataset Acquisition & MediaPipe Landmark Extraction (`ml/.venv`)
- [x] **Stage 3** — PyTorch ISL BiLSTM Model + Synthetic Smoke Test
- [x] **Stage 4** — ONNX Export, CPU Latency Benchmark & SHAP Reliability Auditor
- [x] **Stage 5** — Real-Time Browser Webcam (MediaPipe) + FastAPI WebSocket Integration
- [x] **Stage 6** — English/Hindi → ISL Reverse Translation & `IslVideoPlayer.tsx`
- [x] **Stage 7** — Neo4j Institutional Ontology & Pinecone Policy Indexing (`ingestion/.venv`)
- [x] **Stage 8** — Hybrid GraphRAG Retrieval & Refusal Guardrails
- [x] **Stage 9** — Google ADK Three-Agent Workflow & Langfuse Tracing Hook
- [x] **Stage 10** — SQLAlchemy (Neon PostgreSQL) Ticket Lifecycle & n8n HITL Workflow
- [x] **Stage 11** — Complete Next.js Frontend (`/`, `/staff-approvals`, `/analytics`)
- [x] **Stage 12** — Unit, Integration, ADK Golden & 50-Question GraphRAG Evaluation Suite
- [x] **Stage 13** — GitHub Actions CI/CD & Neo4j 48h Heartbeat Workflows
- [x] **Stage 14** — Comprehensive Documentation & Portfolio Demo Guide

---

## Two-Way Functional Architecture

```mermaid
flowchart LR
    subgraph DirA["Direction A: Deaf User → Hearing Staff"]
        A1["Webcam (Browser)"] --> A2["MediaPipe Hand + Pose<br/>(Local JSON landmarks)"]
        A2 --> A3["WS /ws/sign-stream"]
        A3 --> A4["ONNX Runtime CPU<br/>(BiLSTM Classifier)"]
        A4 --> A5["SHAP Reliability Auditor<br/>(Accept vs Repeat)"]
        A5 --> A6["3-Agent ADK Workflow<br/>(Normalize → GraphRAG → Draft)"]
        A6 --> A7["PostgreSQL + n8n HITL<br/>(Staff Approve / Edit / Reject)"]
    end

    subgraph DirB["Direction B: Hearing Staff → Deaf User"]
        B1["Text or Speech<br/>(English / Hindi)"] --> B2["POST /api/text-to-isl<br/>(SOV Gloss + Fallback)"]
        B2 --> B3["IslVideoPlayer.tsx<br/>(Sequential Playback)"]
    end
```

### Key Privacy & Safety Principles
- **No continuous raw video streaming**: MediaPipe extracts hand (`21×2`) and upper-body pose (`13`) landmarks inside the browser and sends compact JSON arrays to FastAPI.
- **Shared preprocessing invariant**: `backend/app/services/landmark_preprocessing.py` (`FEATURE_DIM = 220`) is reused by both offline dataset extraction and real-time inference.
- **Honest explainability**: The neural network predicts the sign class; a separate Scikit-Learn reliability classifier + `shap.TreeExplainer` explains whether the prediction is unreliable and recommends repeating the sign.
- **Strict grounding & refusal**: Unsupported institutional queries return `refusal_status=True` and block ticket drafting — never hallucinating policies or citations.
- **Human-in-the-loop governance**: AI agents can only draft `pending_review` tickets; authorized staff approval (via `/staff-approvals` or n8n `Wait` node) is always required.

---

## Monorepo Structure

```text
SignBridge/
├── .github/workflows/       # ci-eval-gate.yml, cd-deploy-aws.yml, neo4j-heartbeat.yml
├── ml/                      # ml/.venv — download_include50.py, extract_keypoints.py, train_isl_model.py, export_onnx.py, train_shap_auditor.py
├── backend/                 # backend/.venv — FastAPI app, core, models, services, agents, api, tests (unit/integration/evals)
├── frontend/                # Next.js 15 App Router, Tailwind CSS v4, MediaPipe Tasks Vision, components, routes
├── ingestion/               # ingestion/.venv — load_neo4j_ontology.py, index_pinecone_policies.py, sample_docs/
├── n8n/workflows/           # hitl_ticket_approval.json (main-workflow Wait node, 30-min timeout)
├── docs/                    # DEMO_AND_PORTFOLIO.md
├── docker-compose.yml
├── .env.example
└── .gitignore
```

---

## Local Setup (Windows PowerShell)

### 1. Environment Variables
```powershell
Copy-Item .env.example .env
```
Populate live keys in `.env` when connecting cloud services (Neo4j AuraDB Free, Pinecone Starter, Neon PostgreSQL, Google Gemini API, Langfuse Cloud, n8n). Local development, tests, and dry-runs work out of the box without live keys.

### 2. Backend (`backend/.venv`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```
Optional extras in `backend/pyproject.toml`: `.[nlp]` (`spacy`, `stanza`), `.[speech]` (`faster-whisper`), `.[agents]` (`google-adk`, `google-genai`, `langfuse`), `.[db]` (`asyncpg`), `.[evals]` (`deepeval`).

### 3. Frontend (`frontend/`)
```powershell
cd frontend
npm install
npm run dev
```
Routes:
- `http://localhost:3000/` — Two-way dashboard (Live Webcam + Text/Speech→ISL + Multi-Agent Copilot)
- `http://localhost:3000/staff-approvals` — Authorized staff approval queue & audit trail
- `http://localhost:3000/analytics` — Measured benchmarks & evaluation targets

### 4. ML Pipeline (`ml/.venv`)
```powershell
cd ml
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Verify INCLUDE-50 Zenodo manifest (no large download):
python scripts/download_include50.py
# Smoke train -> ONNX export -> SHAP auditor:
python scripts/train_isl_model.py --smoke-test --epochs 8
python scripts/export_onnx.py --checkpoint checkpoints/smoke_test/isl_bilstm_best.pt
python scripts/train_shap_auditor.py
```

### 5. Ingestion Pipeline (`ingestion/.venv`)
```powershell
cd ingestion
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python load_neo4j_ontology.py --dry-run
python index_pinecone_policies.py --dry-run
```

---

## Core API Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Service liveness & phase info |
| `GET` | `/api/analytics/summary` | Non-secret runtime readiness flags |
| `GET` | `/metrics` | Prometheus-compatible metrics (protected in production) |
| `POST` | `/api/auth/login` | Issue signed HS256 JWT staff session token |
| `WS` | `/ws/sign-stream` | JSON landmark window → ONNX prediction + SHAP audit |
| `POST` | `/api/text-to-isl` | English/Hindi → SOV ISL gloss + sign clip fallback manifest |
| `POST` | `/api/speech/transcribe` | Rate-limited audio upload → optional `faster-whisper` transcription |
| `POST` | `/api/copilot/ask` | 3-agent sequential workflow (`GlossNormalizer → PolicyGraphRAG → TicketDrafter`) |
| `GET` | `/api/drafts` | List HITL drafts (JWT staff auth required) |
| `POST` | `/api/drafts` | Create `pending_review` draft & trigger n8n webhook |
| `POST` | `/api/drafts/{draft_id}/approve` | Staff approve draft (409 on finalized/duplicate) |
| `POST` | `/api/drafts/{draft_id}/edit` | Staff edit & approve draft |
| `POST` | `/api/drafts/{draft_id}/reject` | Staff reject draft |
| `POST` | `/api/hitl/callback` | Authenticated, idempotent n8n Wait-node resume callback |

---

## Measured Verification & Evaluation Results

All values below are **real measured outputs** from this workspace:

| Metric / Suite | Measured Result | Notes |
|---|---|---|
| INCLUDE-50 Zenodo (`4010759`) | 46 zip files · **52.85 GB** | DOI `10.1145/3394171.3413528`, `cc-by-4.0` |
| ONNX Export (`isl_model.onnx`) | **714.44 KB** (opset 17) | Smoke BiLSTM (`hidden_dim=64`, 5 classes) |
| PyTorch vs ONNX Parity | **9.54e-07** max abs diff | Tolerance `1e-4` (batch 1 & 4) |
| CPU Inference Latency | **1.815 ms p50 · 2.745 ms p95 · 3.175 ms p99** | 100 runs, batch=1 (smoke model) |
| Backend `ruff check app tests` | **0 errors** | Clean across all modules |
| Backend `pytest` | **34 / 34 passed** | Unit + E2E integration + ADK golden + 50Q eval |
| ML & Ingestion `pytest` | **11 / 11 passed** | Stage 3 (3), Stage 4 (3), Stage 7 (5) |
| Next.js `npm run build` | **Exit 0** | `/`, `/staff-approvals`, `/analytics` prerendered |
| 50Q GraphRAG Eval — Answerable Recall | **1.0000** (35/35) | Threshold `0.95` |
| 50Q GraphRAG Eval — Citation Coverage | **1.0000** (35/35) | Threshold `0.95` |
| 50Q GraphRAG Eval — Refusal Accuracy | **1.0000** (15/15) | Pre-retrieval safety & scope guardrails active |
| 50Q GraphRAG Eval — Overall Score | **1.0000** (50/50) | 0 failures (threshold `0.95`) |

> **Honesty Note**: BiLSTM and SHAP metrics are from synthetic smoke data used to verify the pipeline — **not** real INCLUDE-50 accuracy benchmarks. Train on extracted INCLUDE-50 videos (e.g., Google Colab GPU) before reporting ISL recognition accuracy.

---

## Production Hardening (Phases 1–3 Complete)

- **Phase 1 (Security & Ops)**: Signed JWT staff auth with password setup/login, bcrypt hashing, rate limiting, Alembic PostgreSQL migrations, WebSocket frame/size caps, authenticated n8n callbacks, Caddy TLS reverse proxy, and hardened Docker/CI workflows.
- **Phase 2 (ML, Vision & AI Safety)**: Matched MediaPipe `1.5.0` assets with offline-first loading, mirrored selfie view + handedness flip, motion-energy sign segmentation, augmented BiLSTM training with signer-split checks & calibration metrics (ECE/Brier), pickle-free JSON SHAP tree ensemble inference, pooled Neo4j driver with `ISL_GlossAlias` lookup, `gemini-helium` / `gemini-embedding-2` server-side routing, singleton Langfuse tracing, and hardened `/api/speech/transcribe`.
- **Phase 3 (Public-Use Polish & PWA)**: Installable kiosk PWA (`manifest.ts`, service worker, 192/512/maskable/Apple PNG icons, in-app install prompt, offline indicator), Next.js error/loading/404 boundaries, skip-link & keyboard shortcuts (`Space`/Arrows/`Escape`), searchable 38-sign ISL dictionary browser, live `/api/analytics/summary` & `/api/analytics/live` snapshots, formula-safe CSV/JSON audit exports, and SEO/OpenGraph/JSON-LD metadata.

---

## Known Limitations & Future Extensions

1. **Isolated signs only**: Current model classifies isolated ISL signs assembled into a gloss buffer, not continuous sentence recognition.
2. **INCLUDE-50 constraints**: Chennai-based recordings and missing signer-ID metadata limit cross-region/signer-independent claims.
3. **Rule-based reverse translation**: Deterministic SOV rules with optional spaCy/Stanza/WordNet are a practical accessibility baseline, not full ISL linguistics.
4. **Live dataset training**: Train on extracted INCLUDE-50 videos before reporting real-world ISL recognition accuracy; keep `ml/exports/shap_auditor_trees.json` regenerated from held-out validation predictions.

See [docs/DEMO_AND_PORTFOLIO.md](docs/DEMO_AND_PORTFOLIO.md) for the live demo script and presentation outline.
