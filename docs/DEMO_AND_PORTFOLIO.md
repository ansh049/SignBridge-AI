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
   - Click **Review Ticket Draft (pending_review)** → submit draft to queue.
   - Navigate to **`/staff-approvals`**, click **Load Approval Queue**, enter a comment, and **Approve**.
   - Show the immutable **Audit Trail** updated live and note duplicate-action `409 Conflict` protection.
6. **Analytics Honesty**
   - Open **`/analytics`** to review real measured ONNX latency, parity, test counts, and the distinction between smoke tests and future INCLUDE-50 GPU benchmarks.

---

## Technical Presentation Outline (8 Slides)

1. **Problem Statement**: Accessibility barriers for deaf/hard-of-hearing citizens at Indian public-service counters.
2. **Two-Way Architecture**: Direction A (ISL → Text → Action) & Direction B (English/Hindi → ISL Visuals).
3. **Privacy-First Computer Vision**: Browser MediaPipe + shared `landmark_preprocessing.py` (`FEATURE_DIM = 220`).
4. **ML, ONNX Runtime & SHAP Auditing**: BiLSTM baseline, `1.82 ms` p50 CPU smoke inference, and separate reliability auditor.
5. **Hybrid GraphRAG**: Neo4j ontology + Pinecone policy chunks with refusal-first grounding.
6. **3-Agent Google ADK Workflow**: `GlossNormalizer` → `PolicyGraphRAG` → `TicketDrafter` with typed Pydantic v2 handoffs.
7. **Human-in-the-Loop Governance**: Neon PostgreSQL ORM + n8n main-workflow `Wait` node (30m timeout) + idempotent callbacks.
8. **Measured Results, Honest Limitations & Roadmap**: 34/34 backend tests, 11/11 ML/ingestion tests, 0.9333 overall 50Q score, real failure analysis, and next steps toward full INCLUDE-50 training.
