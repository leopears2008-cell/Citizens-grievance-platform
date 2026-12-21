# THEERVU AI 2.0 (தீர்வு AI) — Architecture Audit

**Audit date:** 21 December 2026  
**Baseline repository:** `AI-powered-citizen-grievance-platform` (NivaranAI), copied into the active workspace `c:\Users\pc\Desktop\citizen grievence` with the original folder left untouched as backup.

---

## 1. Key Discrepancies Between Prompt Assumptions and Actual Baseline

| Item Referenced in Brief | Actual Baseline Status | Resolution Strategy |
| --- | --- | --- |
| `server/civicFeatures.ts` | **Missing** — domain rules were inline inside `server.ts` | Create modular `server/civicFeatures.ts` reusing and expanding the inline SLA/department/priority rules |
| `server/ragAssistant.ts` | **Missing** — no RAG module existed | Create `server/ragAssistant.ts` with chunking, retrieval, citations, and Tamil/English fallback |
| `server/routes/` | **Missing** — all routes lived in a single 673-line `server.ts` | Refactor into modular `server/routes/` (`grievances.ts`, `admin.ts`, `intelligence.ts`, `hotspots.ts`, `evidence.ts`, `recommendations.ts`) |
| `supabase/migrations/` | **Missing** — baseline uses Cloud Firestore (`firestore.rules`), not Supabase | Add `supabase/migrations/001_theervu_initial_schema.sql` with all 15+ entities, PostGIS/pgvector-ready design, and RLS |
| Database inconsistency (docs vs runtime) | Baseline README & `PRODUCTION_AUDIT.md` describe Firestore; `server.ts` lines 633–638 explicitly return `410 Gone` for retired in-memory endpoints (`/api/complaints`, `/api/audit-logs`, `/api/analytics`, `/api/departments`, `/api/officers`, `/api/notifications`). Meanwhile, no SQL database or backend-mediated persistence existed. | Implement a real persistent SQL repository layer (`server/db/`) supporting **Supabase PostgreSQL** (`DATABASE_URL`) in production and **built-in Node.js `node:sqlite`** (`data/theervu.db`) for zero-config local Windows persistence. Preserve `firestore.rules` and existing tests for backward compatibility. |
| `recharts` & `leaflet` | **Not installed** in `package.json` (`AnalyticsView.tsx` used raw CSS bars; `InteractiveMap.tsx` used positioned buttons) | Install `recharts`, `leaflet`, `@types/leaflet`, `zod`, `pg`, `@types/pg`, `framer-motion` |
| Python FastAPI `ai-service/` | **Missing** | Create complete CPU-first, lazy-loading FastAPI microservice under `ai-service/` |
| Role model (4 portals) | Only `CITIZEN` and `ADMIN` were enforced (`OfficerPortal.tsx` existed in `src/components/` but was unrouted and had hardcoded mock officer profile `Er. K. Vasanthakumar`) | Implement real 4-role RBAC (`CITIZEN`, `OFFICER`, `ADMIN`, `SUPER_ADMIN`) in Express backend, database schema, and UI portals without fabricated identities |

---

## 2. Frontend Architecture Audit

- **Stack:** React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`).
- **Entry & Routing:** `src/App.tsx` uses view-state switching via `AppContext.tsx` (`activeTab`), with lazy-loaded components.
- **Preserved Components (14):**
  - `Header.tsx`, `HeroSection.tsx`, `GrievanceForm.tsx`, `VoiceInputModal.tsx`
  - `CitizenVerification.tsx`, `CitizenTracker.tsx`, `CitizenHistory.tsx`
  - `AdminLogin.tsx`, `AdminDashboard.tsx`, `OfficerPortal.tsx`
  - `AnalyticsView.tsx`, `InteractiveMap.tsx`, `MLADirectory.tsx`, `LegalPage.tsx`
- **Localization:** `src/locales/translations.ts` supports English (`en`) and Tamil (`ta`), though `AdminDashboard.tsx` and `MLADirectory.tsx` are partially untranslated.
- **Typography & Theme:** Currently uses indigo/slate palette (`#4f46e5`, `#0f172a`) with no `Noto Sans Tamil` webfont loaded and no dark mode toggle.

## 3. Backend Architecture Audit

- **Stack:** Express 4.21, TypeScript, `@google/genai`, `firebase-admin`.
- **Existing Endpoints in `server.ts`:**
  - `POST /api/ai/analyze-complaint` (Firebase authenticated, Gemini `gemini-3.6-flash` + heuristic fallback)
  - `POST /api/ai/check-duplicates` (Firebase authenticated, reads Firestore active grievances + Gemini or keyword overlap)
  - `POST /api/ai/suggest-resolution` (Admin-only, reads Firestore + Gemini bilingual draft + fallback)
  - `GET /healthz` (returns `{ status: 'ok' }`)
  - `410 Gone` stubs: `/api/complaints`, `/api/audit-logs`, `/api/analytics`, `/api/departments`, `/api/officers`, `/api/notifications`
- **Security Controls Already Present:**
  - `x-powered-by` disabled, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, production HSTS/CSP).
  - Process-local rate limiting (10/min for `/api/ai/*`, 60/min otherwise).
  - 1 MB JSON body limit and bounded error responses.
  - Firebase Admin ID token verification and email allowlist check for admin routes.
- **Issues / Gaps Found:**
  1. No **Zod** runtime schema validation on API payloads.
  2. No **request logging** or correlation IDs.
  3. No **REST API persistence** for grievances, departments, officers, evidence, notifications, feedback, hotspots, predictions, recommendations, or audit logs.
  4. **CSP** in production (`img-src 'self' data: blob:`) blocks OpenStreetMap tiles (`https://*.tile.openstreetmap.org`) and `style-src`/`font-src` block Google Fonts (`Noto Sans Tamil`). Must update CSP safely.
  5. **Build script bug risk:** `scripts/build-server.mjs` compiles only `server.ts` to `dist/.server-build/server.js` and renames it to `dist/server.cjs`, ignoring sibling module files under `server/`. Must update `build-server.mjs` to bundle/preserve the full `server/` module tree.
  6. **Rate limiter** is process-local; document shared Redis/gateway upgrade for multi-instance production.

## 4. Database & Persistence Audit

- **Actual Baseline:** Cloud Firestore (`firebase-applet-config.json`, `firestore.rules`, `tests/firestore.rules.test.ts`).
- **Firestore Strengths:** Strong ownership/field-allowlist rules, append-only client audit logs, phone/verified-email verification claims, bounded attachment DataURLs.
- **Firestore Weaknesses for THEERVU AI 2.0:**
  - Poor fit for spatial clustering queries (DBSCAN/PostGIS), temporal forecasting aggregations, joins across recommendations/evidence/model runs, and free-tier read quotas.
  - Images embedded as base64 DataURLs inside documents (max 400 KB) instead of private object storage.
  - No `officers`/`super_admin` token authorization rules.
- **Recommended Free, Beginner-Friendly Database:**
  - **Cloud Production:** **Supabase PostgreSQL (Free Tier)** — 500 MB PostgreSQL, visual Table Editor, SQL Editor, Row Level Security (RLS), built-in PostGIS extension, `pgvector` for semantic duplicate embeddings, and 1 GB Supabase Storage for private evidence with signed URLs.
  - **Local Zero-Config Development (Windows 11):** Built-in Node.js 24 **`node:sqlite`** (`DatabaseSync`) storing real ACID relational data on disk at `data/theervu.db` with automatic schema migration. Switching to Supabase PostgreSQL requires only setting `DATABASE_URL` (no code rewrite).

## 5. Authentication & Authorization Audit

- **Preserved:** Firebase Authentication (Anonymous browsing, Phone OTP / verified Email for citizens, verified Email + active admin registry for admins).
- **Gaps:**
  - No backend role model for `OFFICER` (department-scoped access) or `SUPER_ADMIN` (platform config, model metrics, user management).
  - No local dev-mode guard: if `FIREBASE_SERVICE_ACCOUNT_JSON` is missing in production, protected routes correctly fail closed (`503`). Add optional explicit `ALLOW_DEV_AUTH=true` ONLY for non-production local testing with clearly scoped `X-Dev-User-*` headers so automated backend tests and local previews can verify RBAC without exposing fake auth in production.

## 6. AI, Voice, RAG, Maps & Analytics Audit

- **Gemini AI:** Working integration with `@google/genai` (note: model name `gemini-3.6-flash` should be configurable via `GEMINI_MODEL` env var, defaulting to `gemini-2.5-flash` or configured value so API calls don't fail on invalid model IDs).
- **Voice:** `VoiceInputModal.tsx` uses browser Web Speech API with accessible modal semantics. Preserve it and add optional FastAPI Whisper transcription endpoint + language detection.
- **RAG:** Not implemented yet. Build `server/ragAssistant.ts` with official civic procedure knowledge base, chunking, TF-IDF cosine retrieval, source citations, and abstention when evidence is missing.
- **Maps:** `InteractiveMap.tsx` is a non-geographic button selector. Keep it as quick district filter on home, and add `PredictiveHotspotMap.tsx` powered by Leaflet + OpenStreetMap for real coordinate-based complaint markers and DBSCAN hotspot circles.
- **Analytics:** `AnalyticsView.tsx` has basic CSS bars. Add `CivicIntelligenceDashboard.tsx` and `RiskAnalytics.tsx` powered by Recharts with real backend database aggregates.

## 7. Testing, CI/CD & Deployment Audit

- **Existing scripts (`package.json`):** `dev`, `build`, `start`, `preview`, `clean`, `lint` (`tsc --noEmit`), `test` (Firebase emulator rules test — requires Java, which is not installed locally), `test:rules`, `provision-admin`.
- **CI (`.github/workflows/ci.yml`):** Uses Bun + Java 21 to run `lint`, `test:rules`, and `build`. Preserve it and add backend Node test + Python pytest verification.
- **Local Toolchain Detected:** Node `v24.21.0`, npm `11.19.0`, Python `3.12.10`, `pip`, `pytest`, Docker Desktop. (Bun and Java are not installed locally.)
- **Deployment:** `vercel.json` present. Add `ai-service/Dockerfile`, `docker-compose.yml` (optional), and comprehensive `.env.example`.

## 8. Recommended Implementation Sequence

1. **Phase 1:** Rebrand identity tokens/branding, database audit & migration (`supabase/migrations/001_theervu_initial_schema.sql`), Node SQLite + Supabase PostgreSQL dual adapter (`server/db/`), robust Express backend (`server/civicFeatures.ts`, `server/ragAssistant.ts`, `server/routes/*`, Zod, RBAC, audit logging).
2. **Phase 2:** Python FastAPI AI microservice (`ai-service/`) with shared-secret auth, timeouts, retries, lazy loading, and CPU-first defaults.
3. **Phase 3:** Multilingual NLP (Tamil/English/Tanglish) + semantic/geo duplicate detection services integrated with Express.
4. **Phase 4:** Predictive Civic Intelligence (DBSCAN spatial clustering + separate chronological forecasting model with baseline comparison).
5. **Phase 5:** Computer Vision evidence validation, detection & mismatch review workflow (`vision_service.py`, `evidence.ts`, `EvidenceVerification.tsx`).
6. **Phase 6:** AI Officer Assistant (`recommendations.ts`, `AIRecommendations.tsx`) + RAG Civic Knowledge Assistant (`CivicKnowledgeAssistant.tsx`).
7. **Phase 7:** THEERVU AI 2.0 UI/UX transformation — brand logo, color palette, dark/light mode, Noto Sans Tamil, 4 role portals (Citizen, Officer, Admin, Super Admin), `CivicIntelligenceDashboard.tsx`, `PredictiveHotspotMap.tsx`, `RiskAnalytics.tsx`.
8. **Phase 8:** Reproducible ML training/evaluation scripts, automated test suites (Node `node:test`, Python `pytest`, TypeScript `tsc`, Vite production build), security docs, API docs, and deployment guides.
