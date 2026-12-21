import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

export const config = {
  appName: 'THEERVU AI 2.0',
  appVersion: '2.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,

  // Database configuration
  // Set DATABASE_URL to a Supabase PostgreSQL connection string for cloud production.
  // When unset, the backend uses built-in Node.js SQLite at SQLITE_DB_PATH for local ACID persistence.
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  sqliteDbPath: process.env.SQLITE_DB_PATH
    ? path.resolve(process.env.SQLITE_DB_PATH)
    : path.resolve(process.cwd(), 'data', 'theervu.db'),

  // Firebase Auth verification (preserved from baseline)
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || '',

  // Role allowlists (comma-separated emails; Firebase token email_verified must be true)
  adminEmails: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  superAdminEmails: (process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  officerEmails: (process.env.OFFICER_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),

  // Explicit opt-in local development auth header bypass (NEVER enabled in production)
  allowDevAuth:
    process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_AUTH === 'true',

  // Generative AI (Gemini)
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),

  // Python FastAPI AI Microservice
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  aiServiceToken: (process.env.AI_SERVICE_TOKEN || '').trim(),
  aiServiceTimeoutMs: Number(process.env.AI_SERVICE_TIMEOUT_MS) || 8000,

  // Supabase Storage (optional signed URL configuration)
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  supabaseEvidenceBucket: (process.env.SUPABASE_EVIDENCE_BUCKET || 'grievance-evidence').trim(),

  // Rate limits (requests per minute)
  rateLimitDefault: Number(process.env.RATE_LIMIT_DEFAULT) || 120,
  rateLimitAi: Number(process.env.RATE_LIMIT_AI) || 20,

  // CORS
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
};
