-- ============================================================================
-- THEERVU AI 2.0 (தீர்வு AI) — Initial Supabase PostgreSQL Migration
-- Migration: 001_theervu_initial_schema.sql
--
-- Features:
--   - All 15 core civic governance & AI intelligence entities
--   - UUID primary keys & strict foreign-key relationships
--   - Indexes for SLA monitoring, ward trends, geospatial queries, and audit trails
--   - Automatic updated_at triggers
--   - Row Level Security (RLS) policies enforcing least-privilege access
--   - Optional PostGIS & pgvector extension notes (uncomment in Supabase SQL editor)
-- ============================================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Optional extensions (supported on Supabase Free Tier — uncomment when ready):
-- CREATE EXTENSION IF NOT EXISTS "postgis";
-- CREATE EXTENSION IF NOT EXISTS "vector";

-- Helper: auto-update updated_at column
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. profiles (linked to Firebase Auth UID via external_uid)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_uid TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'CITIZEN'
    CHECK (role IN ('CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN')),
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 120),
  email TEXT,
  phone TEXT,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_language TEXT NOT NULL DEFAULT 'en'
    CHECK (preferred_language IN ('en', 'ta')),
  department_id TEXT,
  district TEXT,
  ward_number TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_external_uid ON public.profiles(external_uid);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. departments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_tamil TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  head_name TEXT NOT NULL DEFAULT '',
  contact_number TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  sla_days INTEGER NOT NULL DEFAULT 3 CHECK (sla_days BETWEEN 1 AND 90),
  icon_name TEXT NOT NULL DEFAULT 'Building2',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. officers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.officers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  external_uid TEXT UNIQUE,
  employee_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_tamil TEXT DEFAULT '',
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  designation TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT 'General',
  district TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  max_active_load INTEGER NOT NULL DEFAULT 25 CHECK (max_active_load BETWEEN 1 AND 200),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_officers_department ON public.officers(department_id);
CREATE INDEX IF NOT EXISTS idx_officers_active ON public.officers(active);

CREATE TRIGGER trg_officers_updated_at
  BEFORE UPDATE ON public.officers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. grievances
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grievances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id TEXT UNIQUE NOT NULL,
  citizen_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  citizen_uid TEXT NOT NULL,
  verification_method TEXT NOT NULL DEFAULT 'email'
    CHECK (verification_method IN ('phone', 'email', 'dev')),
  citizen_name TEXT NOT NULL CHECK (char_length(citizen_name) BETWEEN 1 AND 120),
  citizen_phone TEXT NOT NULL DEFAULT '',
  citizen_email TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'English'
    CHECK (language IN ('Tamil', 'English', 'Tanglish', 'Other')),
  original_transcript TEXT NOT NULL CHECK (char_length(original_transcript) BETWEEN 1 AND 10000),
  summary_en TEXT NOT NULL CHECK (char_length(summary_en) BETWEEN 1 AND 2000),
  summary_ta TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN (
    'Street Light', 'Water Supply', 'Roads & Potholes', 'Sanitation & Drainage',
    'Electricity & Power', 'Public Health & Fogging', 'Transport & Traffic',
    'Encroachment & Parks', 'Other'
  )),
  department_id TEXT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  department_name TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Medium'
    CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
  priority_reason TEXT NOT NULL DEFAULT '',
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (confidence_score BETWEEN 0 AND 1),
  address TEXT NOT NULL CHECK (char_length(address) BETWEEN 1 AND 500),
  landmark TEXT DEFAULT '',
  district TEXT NOT NULL CHECK (char_length(district) BETWEEN 1 AND 100),
  constituency TEXT DEFAULT '',
  ward_number TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  lat DOUBLE PRECISION CHECK (lat IS NULL OR (lat BETWEEN -90 AND 90)),
  lng DOUBLE PRECISION CHECK (lng IS NULL OR (lng BETWEEN -180 AND 180)),
  location_consent BOOLEAN NOT NULL DEFAULT FALSE,
  entities JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN (
    'Submitted', 'AI Classified', 'Assigned', 'Under Review',
    'In Progress', 'Resolved', 'Reopened', 'Rejected'
  )),
  assigned_officer_id UUID REFERENCES public.officers(id) ON DELETE SET NULL,
  assigned_officer_name TEXT,
  assigned_officer_phone TEXT,
  assigned_at TIMESTAMPTZ,
  estimated_days INTEGER NOT NULL DEFAULT 3 CHECK (estimated_days BETWEEN 0 AND 365),
  target_resolution_date TIMESTAMPTZ NOT NULL,
  escalated BOOLEAN NOT NULL DEFAULT FALSE,
  escalated_at TIMESTAMPTZ,
  escalation_reason TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_remarks TEXT,
  resolution_remarks_ta TEXT,
  resolution_evidence_url TEXT,
  resolution_verified_by_citizen BOOLEAN,
  is_duplicate_of UUID REFERENCES public.grievances(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grievances_track_id ON public.grievances(track_id);
CREATE INDEX IF NOT EXISTS idx_grievances_citizen_uid ON public.grievances(citizen_uid);
CREATE INDEX IF NOT EXISTS idx_grievances_status ON public.grievances(status);
CREATE INDEX IF NOT EXISTS idx_grievances_priority ON public.grievances(priority);
CREATE INDEX IF NOT EXISTS idx_grievances_department ON public.grievances(department_id);
CREATE INDEX IF NOT EXISTS idx_grievances_district_ward ON public.grievances(district, ward_number);
CREATE INDEX IF NOT EXISTS idx_grievances_category_created ON public.grievances(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_grievances_officer ON public.grievances(assigned_officer_id);
CREATE INDEX IF NOT EXISTS idx_grievances_sla_due ON public.grievances(target_resolution_date)
  WHERE status NOT IN ('Resolved', 'Rejected');

CREATE TRIGGER trg_grievances_updated_at
  BEFORE UPDATE ON public.grievances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. grievance_evidence (references private Supabase Storage paths)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grievance_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  evidence_stage TEXT NOT NULL DEFAULT 'initial'
    CHECK (evidence_stage IN ('initial', 'inspection', 'resolution', 'document')),
  file_name TEXT NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 180),
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0 AND file_size_bytes <= 10485760),
  storage_bucket TEXT NOT NULL DEFAULT 'grievance-evidence',
  storage_path TEXT NOT NULL,
  sha256_hash TEXT,
  uploaded_by_uid TEXT NOT NULL,
  uploaded_by_role TEXT NOT NULL CHECK (uploaded_by_role IN ('CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_grievance ON public.grievance_evidence(grievance_id);

-- ----------------------------------------------------------------------------
-- 6. grievance_status_history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grievance_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN (
    'Submitted', 'AI Classified', 'Assigned', 'Under Review',
    'In Progress', 'Resolved', 'Reopened', 'Rejected'
  )),
  updated_by_uid TEXT NOT NULL,
  updated_by_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN')),
  remarks TEXT NOT NULL DEFAULT '',
  evidence_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_history_grievance ON public.grievance_status_history(grievance_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 7. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_uid TEXT NOT NULL,
  grievance_id UUID REFERENCES public.grievances(id) ON DELETE CASCADE,
  track_id TEXT,
  title TEXT NOT NULL,
  title_ta TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  message_ta TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN (
    'status_update', 'assignment', 'resolution', 'info_requested', 'escalation', 'ai_alert'
  )),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_uid, is_read, created_at DESC);

-- ----------------------------------------------------------------------------
-- 8. feedback
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID UNIQUE NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  citizen_uid TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '' CHECK (char_length(comment) <= 1000),
  is_resolved_satisfied BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 9. duplicate_candidates (preserves every original complaint!)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.duplicate_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_grievance_id UUID NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  matched_grievance_id UUID NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  text_similarity DOUBLE PRECISION NOT NULL CHECK (text_similarity BETWEEN 0 AND 1),
  geo_distance_km DOUBLE PRECISION,
  category_match BOOLEAN NOT NULL DEFAULT FALSE,
  combined_score DOUBLE PRECISION NOT NULL CHECK (combined_score BETWEEN 0 AND 1),
  explanation TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'confirmed_duplicate', 'dismissed')),
  reviewed_by_uid TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_grievance_id, matched_grievance_id)
);

CREATE INDEX IF NOT EXISTS idx_duplicates_status ON public.duplicate_candidates(review_status, combined_score DESC);

-- ----------------------------------------------------------------------------
-- 10. civic_hotspots (DBSCAN spatial clustering outputs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.civic_hotspots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cluster_label TEXT NOT NULL,
  district TEXT NOT NULL,
  ward_number TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Mixed',
  center_lat DOUBLE PRECISION NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
  center_lng DOUBLE PRECISION NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  complaint_count INTEGER NOT NULL CHECK (complaint_count >= 1),
  critical_count INTEGER NOT NULL DEFAULT 0,
  risk_score DOUBLE PRECISION NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  risk_level TEXT NOT NULL CHECK (risk_level IN ('Low', 'Moderate', 'High', 'Critical')),
  explanation TEXT NOT NULL DEFAULT '',
  preventive_recommendation TEXT NOT NULL DEFAULT '',
  grievance_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_run_id UUID,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hotspots_risk ON public.civic_hotspots(risk_score DESC);
CREATE INDEX IF NOT EXISTS idx_hotspots_district ON public.civic_hotspots(district);

-- ----------------------------------------------------------------------------
-- 11. ai_predictions (chronological forecasting outputs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('city', 'district', 'ward', 'category')),
  scope_value TEXT NOT NULL,
  horizon_days INTEGER NOT NULL CHECK (horizon_days BETWEEN 1 AND 90),
  forecast_date DATE NOT NULL,
  predicted_volume DOUBLE PRECISION NOT NULL CHECK (predicted_volume >= 0),
  baseline_volume DOUBLE PRECISION NOT NULL CHECK (baseline_volume >= 0),
  lower_bound DOUBLE PRECISION,
  upper_bound DOUBLE PRECISION,
  risk_score DOUBLE PRECISION NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  model_name TEXT NOT NULL,
  is_experimental BOOLEAN NOT NULL DEFAULT TRUE,
  caveat TEXT NOT NULL DEFAULT 'Insufficient historical data; treat as experimental guidance only.',
  model_run_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_predictions_scope_date ON public.ai_predictions(scope_type, scope_value, forecast_date);

-- ----------------------------------------------------------------------------
-- 12. ai_recommendations (human-in-the-loop approval required)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID REFERENCES public.grievances(id) ON DELETE CASCADE,
  recommendation_type TEXT NOT NULL CHECK (recommendation_type IN (
    'department_routing', 'officer_assignment', 'sla_escalation',
    'preventive_maintenance', 'duplicate_merge_review', 'response_draft', 'evidence_review'
  )),
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  suggested_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (confidence BETWEEN 0 AND 1),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'applied')),
  reviewed_by_uid TEXT,
  reviewed_by_role TEXT,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recommendations_status ON public.ai_recommendations(status, created_at DESC);

CREATE TRIGGER trg_recommendations_updated_at
  BEFORE UPDATE ON public.ai_recommendations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 13. ai_evidence_results (never auto-approves resolution!)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_evidence_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID REFERENCES public.grievance_evidence(id) ON DELETE SET NULL,
  grievance_id UUID NOT NULL REFERENCES public.grievances(id) ON DELETE CASCADE,
  detector_engine TEXT NOT NULL,
  image_valid BOOLEAN NOT NULL DEFAULT TRUE,
  blur_score DOUBLE PRECISION,
  detections JSONB NOT NULL DEFAULT '[]'::jsonb,
  comparison_score DOUBLE PRECISION,
  mismatch_alert BOOLEAN NOT NULL DEFAULT FALSE,
  mismatch_reason TEXT,
  requires_human_review BOOLEAN NOT NULL DEFAULT TRUE,
  human_review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (human_review_status IN ('pending', 'verified', 'flagged', 'rejected')),
  reviewed_by_uid TEXT,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  disclaimer TEXT NOT NULL DEFAULT 'Automated object detection cannot verify authenticity or approve resolution.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_results_grievance ON public.ai_evidence_results(grievance_id);

-- ----------------------------------------------------------------------------
-- 14. ai_model_runs (reproducible ML evaluation registry)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_model_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  task_type TEXT NOT NULL CHECK (task_type IN (
    'nlp_classifier', 'priority_classifier', 'duplicate_detector',
    'hotspot_clustering', 'volume_forecast', 'vision_detector'
  )),
  dataset_version TEXT NOT NULL,
  train_size INTEGER NOT NULL DEFAULT 0,
  test_size INTEGER NOT NULL DEFAULT 0,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  baseline_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_experimental BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 15. audit_logs (append-only accountability ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_role TEXT NOT NULL CHECK (user_role IN ('CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN', 'SYSTEM')),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT 'grievance',
  entity_id TEXT,
  grievance_id UUID REFERENCES public.grievances(id) ON DELETE SET NULL,
  details TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 16. platform_config (Super Admin settings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by_uid TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- Seed ONLY reference civic departments (no fake citizen complaints!)
-- ----------------------------------------------------------------------------
INSERT INTO public.departments (id, code, name, name_tamil, description, sla_days, icon_name)
VALUES
  ('dept-water', 'WTR', 'Water Supply & Drainage', 'குடிநீர் & கழிவுநீர்', 'Water pipe leakage, supply interruption, sewage overflow, contaminated water', 2, 'Droplets'),
  ('dept-electric', 'ELC', 'Electricity & Power Safety', 'மின்சாரம் & பாதுகாப்பு', 'Exposed wires, transformer sparks, outages, voltage fluctuation', 1, 'Zap'),
  ('dept-roads', 'RDS', 'Roads & Public Works', 'சாலைகள் & பொதுப்பணி', 'Potholes, damaged roads, footpath repairs, cave-ins', 5, 'Construction'),
  ('dept-sanitation', 'SAN', 'Sanitation & Solid Waste', 'தூய்மை & திடக்கழிவு', 'Garbage collection, overflowing bins, street cleaning', 2, 'Trash2'),
  ('dept-streetlight', 'SLT', 'Street Lighting Infrastructure', 'தெருவிளக்கு பராமரிப்பு', 'Non-working streetlights, broken poles, timer issues', 3, 'Lightbulb'),
  ('dept-health', 'HLT', 'Public Health & Vector Control', 'பொது சுகாதாரம்', 'Mosquito fogging, stagnant water, epidemic prevention', 2, 'HeartPulse'),
  ('dept-transport', 'TRN', 'Transport & Traffic Signals', 'போக்குவரத்து & சிக்னல்கள்', 'Broken signals, bus shelter repairs, traffic signage', 3, 'TrafficCone'),
  ('dept-parks', 'PRK', 'Parks & Encroachment', 'பூங்காக்கள் & ஆக்கிரமிப்பு', 'Park maintenance, public land encroachment', 7, 'Trees')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- Express uses the service_role key server-side with Firebase RBAC checks.
-- Direct anon/authenticated browser access is denied by default unless explicitly
-- granted by policies below.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grievances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grievance_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grievance_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duplicate_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.civic_hotspots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_evidence_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_model_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_config ENABLE ROW LEVEL SECURITY;

-- Public read-only access to active reference department catalog
DROP POLICY IF EXISTS "departments_public_read" ON public.departments;
CREATE POLICY "departments_public_read" ON public.departments
  FOR SELECT USING (active = TRUE);

-- Note: All private tables intentionally have NO permissive policies for anon role.
-- The Express backend accesses Supabase PostgreSQL with least-privilege server
-- credentials after verifying Firebase ID tokens and role permissions.

-- ============================================================================
-- Private Storage Bucket Setup (run in Supabase Dashboard -> Storage or SQL):
--   INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
--   VALUES ('grievance-evidence', 'grievance-evidence', FALSE, 10485760,
--           ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
--   ON CONFLICT (id) DO NOTHING;
-- Serve evidence only via short-lived signed URLs issued by Express.
-- ============================================================================
