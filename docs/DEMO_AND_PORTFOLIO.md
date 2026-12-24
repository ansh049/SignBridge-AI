# SignBridge AI — Portfolio Description, Demo Script & Presentation Outline

## Portfolio Summary (Short)

**SignBridge AI** is a full-stack, two-way Indian Sign Language (ISL) accessibility copilot built for Indian public-service counters. It combines privacy-preserving browser MediaPipe landmark extraction, ONNX Runtime CPU inference, SHAP `TreeExplainer` reliability auditing, bilingual (English/Hindi) SOV reverse translation, Hybrid GraphRAG (Neo4j + Pinecone) with strict refusal guardrails, a 3-agent Google ADK workflow, and an auditable human-in-the-loop ticket approval system (PostgreSQL + n8n).

---

## 5-Minute Live Demo Script

1. **Start Backend & Frontend**
   - Terminal 1: `cd backend; .\.venv\Scripts\Activate.ps1; uvicorn app.main:app --reload --port 8000`
   - Terminal 2: `cd frontend; npm run dev`
   - Open `http://localhost:3000` and verify **Backend Connected (ok)**.
2. **Direction A — Live Landmark Capture & SHAP Audit**
   - Click **Start Camera**; explain that MediaPipe runs locally and **only JSON landmarks** flow over `WS /ws/sign-stream` (zero raw video sent to backend).
   - Point out the separation between **Model Confidence (softmax)** and the **SHAP Reliability Auditor**.
3. **Direction B — Staff Speech/Text → ISL**
   - Enter `"Please submit your application today"` (or Hindi `"कृपया फॉर्म जमा करें"`).
   - Click **Translate to ISL Gloss Sequence** and demonstrate sequential playback, speed control, synonym mapping (`APPLICATION → FORM`), and fingerspelling fallback.
4. **Multi-Agent Copilot & Refusal Guardrail**
   - Click **Unsupported (Refusal Test)** → show `status: refused`, zero citations, and blocked ticket drafting.
   - Click **Bonafide Certificate** → show grounded Graph + Vector citations via `CitationCard`.
5. **Human-in-the-Loop Ticket Lifecycle**
   - Click **Review & Submit Request Draft** → submit draft to queue.
   - Navigate to **`/staff-approvals`**, sign in with your configured staff JWT account, enter a comment, and **Approve**.
   - Show the immutable **Audit Trail** updated live, duplicate-action `409 Conflict` protection, and **Export CSV** for compliance reporting.
6. **Analytics Honesty & Kiosk Install**
   - Open **`/analytics`** to review real measured ONNX latency, parity, **100% (50/50)** policy-safety score, live workspace counts, **Export CSV/JSON**, and the distinction between smoke tests and future INCLUDE-50 GPU benchmarks.
   - Show **Browse starter ISL dictionary (38 signs)** inside Direction B and the **Install App** kiosk button for standalone/offline deployment.

---

## Technical Presentation Outline (8 Slides)

1. **Problem Statement**: Accessibility barriers for deaf/hard-of-hearing citizens at Indian public-service counters.
2. **Two-Way Architecture**: Direction A (ISL → Text → Action) & Direction B (English/Hindi → ISL Visuals + 38-sign dictionary).
3. **Privacy-First Computer Vision**: Browser MediaPipe `1.5.0` (mirrored, local-first) + motion-energy segmentation + shared `landmark_preprocessing.py` (`FEATURE_DIM = 220`).
4. **ML, ONNX Runtime & Safe SHAP Auditing**: Augmented BiLSTM baseline, signer-split checks, ECE/Brier calibration, `1.82 ms` p50 CPU smoke inference, and pickle-free JSON SHAP tree ensemble.
5. **Hybrid GraphRAG & Safety Guardrails**: Neo4j pooled driver (`ISL_GlossAlias`) + Pinecone `gemini-embedding-2` with pre-retrieval injection/scope blocking (**50/50 = 100%**).
6. **3-Agent Workflow & Observability**: `GlossNormalizer` (`gemini-helium` or `deterministic_local`) → `PolicyGraphRAG` → `TicketDrafter` with singleton Langfuse tracing.
7. **Human-in-the-Loop Governance & Security**: JWT staff auth, bcrypt hashing, rate limits, PostgreSQL Alembic migrations, n8n `Wait` node callbacks, and CSV audit export.
8. **Measured Results, Kiosk PWA & Roadmap**: Installable offline-ready PWA, SEO/WCAG keyboard & screen-reader polish, honest smoke-vs-INCLUDE-50 disclaimer, and next steps toward GPU training.
