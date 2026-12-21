<div align="center">

# THEERVU AI 2.0 (தீர்வு AI)

### Advanced AI-Powered Citizen Grievance & Civic Intelligence Platform

**"Your Voice. Our Priority. Smart Solutions."**

[![React 19](https://img.shields.io/badge/React-19-10243A?style=for-the-badge&logo=react&logoColor=10B981)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-0F766E?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4.21-10243A?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-0F766E?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-10B981?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)

</div>

> **Pre-production build:** Built by transforming the NivaranAI baseline while preserving Firebase Authentication, Gemini AI integration, Tamil/English localization, existing components, and Firestore rules/tests. Configure your own operator identity, Firebase credentials, and database before public deployment.

---

## Key Modules Implemented

1. **Multilingual NLP Engine** (`ai-service/app/services/nlp_service.py`, Gemini + FastAPI + heuristic fallback) — Tamil, English, and Tanglish understanding, entity extraction, priority rules, clarification prompts. Never fabricates locations.
2. **Semantic & Geospatial Duplicate Detection** (`duplicate_service.py`) — TF-IDF/character n-gram cosine similarity (optional SentenceTransformers), Haversine distance, category matching, officer review workflow. Preserves every original complaint.
3. **Predictive Civic Intelligence** (`hotspot_service.py`, `prediction_service.py`, `PredictiveHotspotMap.tsx`, `RiskAnalytics.tsx`) — DBSCAN Haversine hotspot clustering clearly separated from chronological volume forecasting (evaluated vs 7-day moving-average baseline, explicitly labeled experimental when history < 21 days).
4. **Computer Vision Evidence Intelligence** (`vision_service.py`, `EvidenceVerification.tsx`) — Image validation, sharpness scoring, before/after comparison, mismatch alerts, optional lazy YOLO, mandatory human verification.
5. **Multilingual Voice Assistant** (`VoiceInputModal.tsx`, `voice_service.py`) — Preserved browser Web Speech API + optional lazy Whisper transcription adapter.
6. **AI Officer Assistant** (`server/routes/recommendations.ts`, `AIRecommendations.tsx`) — Human-in-the-loop SLA escalation, workload-balanced assignment recommendations, and bilingual response drafting.
7. **RAG Civic Knowledge Assistant** (`server/ragAssistant.ts`, `CivicKnowledgeAssistant.tsx`) — Source-grounded Tamil & English answers with document citations and strict abstention when unsupported.
8. **Civic Intelligence Command Centre & 4 Role Portals** (`CivicIntelligenceDashboard.tsx`, `OfficerPortal.tsx`, `AdminDashboard.tsx`, `SuperAdminPortal.tsx`) — Real database KPIs, Leaflet + OpenStreetMap hotspot map, Recharts visualizations, light/dark mode, Noto Sans Tamil typography.

---

## Best Free, Beginner-Friendly Database

- **Recommended Cloud Database:** **Supabase PostgreSQL (Free Tier)** — 500 MB database, 1 GB private Storage, visual Table Editor, SQL Editor, RLS, PostGIS, and `pgvector`. Apply [`supabase/migrations/001_theervu_initial_schema.sql`](supabase/migrations/001_theervu_initial_schema.sql) and set `DATABASE_URL`.
- **Zero-Config Local Persistence:** When `DATABASE_URL` is unset, Express automatically persists real ACID relational data via Node.js 24's built-in **`node:sqlite`** at `data/theervu.db`.

---

## Quick Start (Windows 11, CPU-First / 8 GB RAM)

```powershell
# 1. Configure environment
copy .env.example .env

# 2. Install JS dependencies
npm install --legacy-peer-deps

# 3. Run Express + Vite (local SQLite DB initializes automatically)
npm run dev

# 4. (Optional) Start Python FastAPI AI microservice in another terminal
npm run ai:start
```

---

## Verification Commands

| Command | Purpose |
| --- | --- |
| `npm run lint` | TypeScript type-check (`tsc --noEmit`) |
| `npm run test:backend` | Express API, RBAC, SQLite persistence, RAG, CSV & intelligence tests (`node:test`) |
| `npm run test:ai` | Python AI services tests (`pytest`) |
| `npm run ai:train` | Reproducible ML benchmark training & evaluation report |
| `npm run build` | Production Vite client build + TypeScript server compilation |
| `npm run start` | Run compiled production server |

---

## Documentation

- [`docs/ARCHITECTURE_AUDIT.md`](docs/ARCHITECTURE_AUDIT.md)
- [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md)
- [`docs/AI_ARCHITECTURE.md`](docs/AI_ARCHITECTURE.md)
- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md)
- [`docs/ML_MODEL_EVALUATION.md`](docs/ML_MODEL_EVALUATION.md)
- [`docs/SECURITY.md`](docs/SECURITY.md)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
