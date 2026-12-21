# THEERVU AI 2.0 (தீர்வு AI) — Implementation Roadmap

## Overview

Transforming the NivaranAI baseline into **THEERVU AI 2.0 (தீர்வு AI)** while preserving Firebase Authentication, Gemini AI integration, Tamil/English localization, existing React components, Firestore security rules, and CI workflows.

---

## Database Strategy (Free & Beginner-Friendly)

| Environment | Engine | Why |
| --- | --- | --- |
| **Cloud Production (Recommended)** | **Supabase PostgreSQL (Free Tier)** | 500 MB PostgreSQL, visual Table Editor, SQL Editor, built-in PostGIS (hotspots), `pgvector` (semantic duplicates), 1 GB private Storage with signed URLs, RLS security |
| **Local Development (Zero Setup)** | **Built-in Node.js `node:sqlite`** (`data/theervu.db`) | Works immediately on Windows 11 with zero install, zero Docker, real persistent ACID SQL database |
| **Legacy Compatibility** | **Cloud Firestore** (`firestore.rules`) | Existing rules and emulator tests preserved intact |

---

## Phased Delivery Plan

### Phase 1: Foundation, Database & Strong Express Backend
- Copy baseline into active workspace (original preserved as backup).
- Create `docs/ARCHITECTURE_AUDIT.md` and `docs/IMPLEMENTATION_ROADMAP.md`.
- Create `supabase/migrations/001_theervu_initial_schema.sql` (15 core entities + RLS + indexes + triggers + optional PostGIS notes).
- Build `server/db/` (`types.ts`, `sqlite.ts`, `postgres.ts`, `index.ts`) implementing full ACID persistence and automatic schema migrations + default department catalog (reference metadata only — zero fake citizen complaints).
- Build `server/config.ts`, `server/middleware/auth.ts`, `server/middleware/security.ts`, `server/civicFeatures.ts`, `server/ragAssistant.ts`, `server/aiClient.ts`.
- Build modular routes: `grievances.ts`, `admin.ts`, `intelligence.ts`, `hotspots.ts`, `evidence.ts`, `recommendations.ts`.
- Update `server.ts` and `scripts/build-server.mjs`.

### Phase 2: FastAPI AI Microservice (`ai-service/`)
- Scaffold FastAPI app with `config.py`, `schemas/`, `utils/`, `Dockerfile`, `requirements.txt`.
- Shared-secret auth (`X-AI-Service-Token`), health check, CPU-first lazy loading, Windows 11 / 8 GB RAM safe defaults.

### Phase 3: Multilingual NLP & Duplicate Detection
- `nlp_service.py`: Tamil, English, Tanglish detection, category classification, entity extraction (duration, equipment, affected scope, urgency markers), priority scoring, confidence calibration, clarification prompts. Never fabricates locations.
- `duplicate_service.py`: TF-IDF/character-ngram cosine similarity (plus optional lazy `sentence-transformers`), Haversine geographical distance, category matching, explainable match reasons.

### Phase 4: Predictive Civic Intelligence
- `hotspot_service.py`: Real DBSCAN spatial clustering (Haversine metric) + ward/district aggregation + explainable risk scores + preventive recommendations.
- `prediction_service.py`: Separate time-series forecasting model (ridge/gradient boosting regression vs naive moving-average baseline) with chronological train/test split, MAE/RMSE metrics, and explicit `experimental` status when historical data is insufficient.
- `ai-service/app/models/hotspot_model.py`.

### Phase 5: Computer Vision Evidence Intelligence
- `vision_service.py`: Safe image validation (magic bytes, size, dimensions), blur/exposure/quality checks, optional OpenCV/YOLO pothole/garbage/waterlogging detection, original vs resolution image comparison, mismatch alerts. Always flags results as requiring human verification.
- `src/components/EvidenceVerification.tsx`.

### Phase 6: Multilingual Voice, AI Officer Assistant & RAG
- `voice_service.py`: Optional lazy Whisper integration + language detection + Tanglish normalization + formal complaint drafting.
- `server/routes/recommendations.ts`: Human-in-the-loop officer assignment, SLA alerts, workload analysis, bilingual response drafting, approve/reject endpoints.
- `server/ragAssistant.ts`: Official civic procedure documents, chunking, semantic/lexical retrieval, citations, Tamil/English answers, strict abstention when unsupported.

### Phase 7: Brand Identity, 4 Portals & Intelligence Command Centre
- Rebrand UI to **THEERVU AI 2.0 (தீர்வு AI)** with custom SVG logo, Deep Navy (`#10243A`), Emerald (`#10B981`), Teal (`#0F766E`), White (`#FFFFFF`), Soft Grey (`#F3F6F8`), `Noto Sans Tamil`, dark & light modes, Framer Motion subtle transitions.
- 4 Role Portals: Citizen, Officer, Administrator, Super Admin.
- New Components:
  - `src/components/TheervuLogo.tsx`
  - `src/components/CivicIntelligenceDashboard.tsx`
  - `src/components/PredictiveHotspotMap.tsx` (Leaflet + OpenStreetMap)
  - `src/components/RiskAnalytics.tsx` (Recharts)
  - `src/components/AIRecommendations.tsx`
  - `src/components/EvidenceVerification.tsx`
  - `src/components/CivicKnowledgeAssistant.tsx`
  - `src/components/SuperAdminPortal.tsx`
  - `src/services/intelligenceApi.ts`

### Phase 8: ML Training, Testing, Security & Deployment
- `ai-service/training/train_models.py` (reproducible category classifier + forecasting baseline evaluation + report output).
- Backend tests (`tests/backend.api.test.ts` using `node:test`), Python AI tests (`ai-service/tests/test_ai_service.py` using `pytest`).
- Run `npm run lint`, `npm run build`, backend tests, Python `pytest`.
- Complete documentation: `AI_ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `ML_MODEL_EVALUATION.md`, `SECURITY.md`, `DEPLOYMENT.md`, updated `README.md`, `.env.example`.
