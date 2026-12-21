# THEERVU AI 2.0 — Deployment & Beginner-Friendly Database Guide

## Best Free, Beginner-Friendly Database Recommendation

### Recommended for Cloud Production: **Supabase PostgreSQL (Free Tier)**
- **Free Limits:** 500 MB PostgreSQL database + 1 GB private Storage + unlimited API requests (sufficient for college projects, hackathons, and pilots).
- **Beginner-Friendly:** Visual spreadsheet-like **Table Editor**, built-in **SQL Editor**, automatic backups, and clear dashboards.
- **Civic AI Superpowers:** Built-in **PostGIS** (for spatial hotspot queries) and **pgvector** (for semantic duplicate embeddings) on the free tier.

### Zero-Setup Local Option (Included Out of the Box): **Node.js Built-In SQLite**
- When `DATABASE_URL` is left empty, Express automatically persists real ACID relational data at `data/theervu.db` using Node 24's built-in `node:sqlite`. Zero Docker, zero account setup!

### Step-by-Step Supabase Setup (5 Minutes)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**.
3. Paste and run `supabase/migrations/001_theervu_initial_schema.sql`.
4. (Optional) Create private Storage bucket `grievance-evidence` (instructions at bottom of the SQL file).
5. Go to **Project Settings → Database → Connection string (URI)** and set `DATABASE_URL` in your `.env`.
6. Restart the Express server — it automatically switches from `sqlite` to `postgres`!

## Independent Deployment Topology

| Component | Recommended Free/Starter Host | Build / Start Command |
| --- | --- | --- |
| **Frontend** (or unified app) | Render / Railway / Vercel (static) | `npm run build` (`dist/client`) |
| **Express Backend** | Render / Railway / Fly.io | `npm run build` → `npm start` (`GET /healthz`) |
| **FastAPI AI Service** | Render / HuggingFace Spaces / Docker | `uvicorn app.main:app --host 0.0.0.0 --port 8000` (`GET /health`) |
| **Database & Storage** | Supabase Free Tier | Run `supabase/migrations/001_theervu_initial_schema.sql` |

## Local Windows 11 Startup (3 Commands)

```powershell
# 1. Start Express + Vite dev server (uses local SQLite automatically if DATABASE_URL is empty)
npm run dev

# 2. (Optional) Start Python FastAPI AI microservice in a second terminal
npm run ai:start

# 3. Verify everything
npm run lint
npm run test:backend
npm run test:ai
npm run build
```

## Docker Build for AI Microservice

```powershell
docker build -t theervu-ai-service ./ai-service
docker run -p 8000:8000 -e AI_SERVICE_TOKEN=change-me theervu-ai-service
```
