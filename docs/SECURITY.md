# THEERVU AI 2.0 — Security & Privacy Guide

## Implemented Controls

1. **Authentication:** Preserves Firebase Authentication ID token verification (`firebase-admin`). Explicit dev header auth (`ALLOW_DEV_AUTH=true`) is hard-blocked whenever `NODE_ENV=production`.
2. **4-Role RBAC:** Least-privilege hierarchy `CITIZEN` < `OFFICER` (department-scoped) < `ADMIN` < `SUPER_ADMIN`.
3. **Database Isolation:**
   - Supabase PostgreSQL migration enables **Row Level Security (RLS)** on all 16 tables with zero permissive policies for anonymous clients.
   - Express verifies Firebase tokens & role claims before executing parameterized SQL queries (zero SQL injection via string concatenation).
4. **Input & Payload Validation:** Strict **Zod** schemas on all Express API endpoints; **Pydantic** validation on all FastAPI endpoints.
5. **CSV Formula Injection Protection:** Exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` are neutralized.
6. **HTTP Hardening:** `x-powered-by` disabled, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, updated CSP allowing OpenStreetMap tiles & Noto Sans Tamil fonts.
7. **Rate Limiting & Logging:** Per-IP sliding-window rate limits (stricter on `/api/ai/*` and `/api/intelligence/*`) plus structured JSON request logs with `X-Request-Id` correlation IDs (never logging tokens, secrets, or complaint bodies).
8. **AI Service Boundary:** Browser never communicates directly with FastAPI or Gemini. Express proxies requests with shared secret `X-AI-Service-Token`, timeout, and single safe retry.
9. **Audit Ledger:** Append-only `audit_logs` records grievance creation, status transitions, officer assignments, escalations, duplicate reviews, recommendation approvals, evidence human reviews, CSV exports, and role/config changes.
10. **Evidence Privacy:** Private Supabase Storage bucket (`public = FALSE`) recommended for production using short-lived signed URLs; automated vision checks never auto-approve resolution.

## Remaining Pre-Production Requirements
- Configure real Firebase service account & rotate any demo keys.
- Use Redis/API-gateway shared rate limiting for multi-replica deployments.
- Complete legal review for India's DPDP Act, 2023 & applicable retention/deletion policies before accepting real citizen data.
- Enable malware scanning on uploaded files before exposing evidence to staff browsers.
