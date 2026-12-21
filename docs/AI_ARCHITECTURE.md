# THEERVU AI 2.0 (தீர்வு AI) — AI Architecture

```mermaid
flowchart LR
  UI["React 19 Frontend"] -->|"REST + Firebase Bearer Token"| EXP["Express 4 API Gateway"]
  EXP -->|"Structured JSON"| GEM["Google Gemini (configurable model)"]
  EXP -->|"Internal HTTP + X-AI-Service-Token"| PY["Python FastAPI AI Microservice"]
  EXP -->|"Repository Pattern"| DB[("Supabase PostgreSQL / Local SQLite")]
  EXP --> RAG["RAG Civic Knowledge Assistant"]
  PY --> NLP["nlp_service.py (Tamil/English/Tanglish)"]
  PY --> DUP["duplicate_service.py (TF-IDF + Geo + Category)"]
  PY --> HOT["hotspot_service.py (DBSCAN Haversine)"]
  PY --> PRD["prediction_service.py (Chronological Forecast)"]
  PY --> VIS["vision_service.py (Quality + Histogram + Optional YOLO)"]
  PY --> VOX["voice_service.py (Optional Whisper Tiny)"]
```

## Hardware Optimization (Windows 11, 8 GB RAM, CPU-First)

- All heavy ML dependencies (`sentence-transformers`, `ultralytics` YOLO, `openai-whisper`) are **opt-in** via environment flags and **lazy-loaded** on first request.
- Default runtime uses lightweight CPU-friendly libraries: `scikit-learn`, `numpy`, `pandas`, `Pillow`.
- Express backend applies timeouts (`AI_SERVICE_TIMEOUT_MS`), single retry on 5xx/network blips, and transparently labeled fallbacks if FastAPI or Gemini is unavailable.

## Responsible AI Boundaries

1. **No invented facts:** NLP never fabricates locations, phone numbers, or personal details.
2. **Preserve originals:** Duplicate detection flags candidates for officer confirmation and never deletes citizen records.
3. **Hotspots ≠ Forecasts:** DBSCAN identifies *existing* spatial clusters. Forecasting uses a separate chronological regression model compared against a 7-day moving-average baseline.
4. **Human review mandatory:** Computer vision checks never auto-approve resolution or claim authenticity. AI recommendations require explicit human approval.
5. **RAG abstention:** When official reference snippets do not cover a question, the assistant explicitly abstains rather than hallucinating policies or phone numbers.
