# THEERVU AI 2.0 (தீர்வு AI) — REST API Documentation

Base URL (local dev): `http://localhost:3000`  
Authentication: `Authorization: Bearer <FIREBASE_ID_TOKEN>` (for local automated testing ONLY when `ALLOW_DEV_AUTH=true` and `NODE_ENV!=production`: `X-Dev-User-Id`, `X-Dev-User-Role`, `X-Dev-Department-Id`).

## Public & Health Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/healthz` | Service health, active DB driver (`sqlite` / `postgres`), auth & AI config status |
| `GET` | `/api/departments` | Reference civic department catalog with live complaint counts |
| `GET` | `/api/intelligence/rag/documents` | List indexed civic knowledge guide documents |
| `POST` | `/api/intelligence/rag/ask` | Ask the grounded Tamil/English RAG Civic Knowledge Assistant |

## Grievances (`/api/grievances` and alias `/api/complaints`)

| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/grievances` | `CITIZEN` | List grievances (Citizen sees own; Officer sees department; Admin+ sees all) |
| `GET` | `/api/grievances/:id` | `CITIZEN` | Retrieve single grievance by track ID or UUID (ownership enforced) |
| `POST` | `/api/grievances` | Verified `CITIZEN` | Create grievance (Zod validated, persists duplicate candidates automatically) |
| `PATCH` | `/api/grievances/:id/status` | `OFFICER` | Update status with lifecycle transition validation & department scope |
| `PATCH` | `/api/grievances/:id/assign` | `ADMIN` | Assign field officer & emit notification + audit log |
| `POST` | `/api/grievances/:id/escalate` | `ADMIN` | Escalate complaint to `Critical` with recorded reason |
| `POST` | `/api/grievances/:id/feedback` | Owner `CITIZEN` | Submit 1–5 rating; unsatisfied resolved feedback reopens grievance |
| `GET` | `/api/grievances/export/csv` | `ADMIN` | CSV export with formula-injection neutralization |

## Intelligence Endpoints (`/api/intelligence`)

| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/intelligence/overview` | `OFFICER` | Real database KPIs, category/department/SLA/monthly/ward/risk metrics |
| `POST` | `/api/intelligence/understand` | `CITIZEN` | Multilingual NLP analysis (Tamil/English/Tanglish) |
| `POST` | `/api/intelligence/duplicates` | `CITIZEN` | Semantic + geo + category duplicate similarity search |
| `GET` | `/api/intelligence/duplicates/candidates` | `OFFICER` | List persisted duplicate candidates |
| `PATCH` | `/api/intelligence/duplicates/candidates/:id` | `OFFICER` | Confirm or dismiss duplicate candidate (originals preserved) |
| `GET` | `/api/intelligence/hotspots` | `OFFICER` | Fetch cached hotspots (`?refresh=true` recomputes DBSCAN) |
| `POST` | `/api/intelligence/predict` | `OFFICER` | Chronological complaint volume forecast vs baseline |
| `POST` | `/api/intelligence/evidence` | Owner / `OFFICER` | Image validation, sharpness, before/after comparison, optional YOLO |
| `GET` | `/api/intelligence/recommendations` | `OFFICER` | List AI officer assistant recommendations |
| `PATCH` | `/api/intelligence/recommendations/:id/approve` | `OFFICER` | Approve/reject/apply recommendation (human-in-the-loop) |
| `GET` | `/api/intelligence/model-metrics` | `ADMIN` | Retrieve ML model evaluation runs |
| `POST` | `/api/intelligence/voice/transcribe` | `CITIZEN` | Optional FastAPI Whisper transcription proxy |

## Operations, RBAC & Super Admin

| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/me` | `CITIZEN` | Current user session & resolved RBAC role |
| `GET` / `POST` | `/api/officers` | `OFFICER` / `ADMIN` | List or create field officer records |
| `POST` | `/api/departments` | `ADMIN` | Create or update department SLA metadata |
| `GET` / `PATCH` | `/api/notifications`, `/:id/read` | `CITIZEN` | User-scoped persistent notifications |
| `GET` | `/api/audit-logs` | `ADMIN` | Append-only audit history |
| `POST` | `/api/recommendations/generate` | `ADMIN` | Generate SLA escalation & workload recommendations |
| `POST` | `/api/recommendations/draft-response` | `OFFICER` | Draft bilingual response text |
| `POST` | `/api/hotspots/compute` | `ADMIN` | Recompute & persist DBSCAN clusters |
| `GET` | `/api/evidence/results` | `OFFICER` | List computer vision evidence analysis results |
| `PATCH` | `/api/evidence/results/:id/review` | `OFFICER` | Record human verification decision |
| `GET` / `PATCH` | `/api/users`, `/:uid/role` | `SUPER_ADMIN` | Manage platform user roles |
| `GET` / `PUT` | `/api/platform/config` | `SUPER_ADMIN` | Manage platform configuration keys |
| `GET` | `/api/system/health` | `ADMIN` | Detailed DB, auth, Gemini, and FastAPI status |

## Preserved Legacy Endpoints
- `POST /api/ai/analyze-complaint`
- `POST /api/ai/check-duplicates`
- `POST /api/ai/suggest-resolution`
