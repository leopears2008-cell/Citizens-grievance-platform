import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  Grievance,
  Department,
  Officer,
  UserProfile,
  NotificationItem,
  AuditLog,
  DuplicateCandidateRecord,
  CivicHotspot,
  AIPrediction,
  AIRecommendation,
  AIEvidenceResult,
  AIModelRun,
  StatusHistoryItem,
  UserRole,
} from '../../src/types';
import { DEFAULT_DEPARTMENTS } from '../civicFeatures';
import type {
  CreateGrievanceInput,
  DatabaseRepository,
  EvidenceRecord,
  GrievanceFilters,
} from './types';

function nowIso(): string {
  return new Date().toISOString();
}

function uid(): string {
  return crypto.randomUUID();
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class SqliteRepository implements DatabaseRepository {
  readonly driver = 'sqlite' as const;
  readonly locationLabel: string;
  private db: DatabaseSync | null = null;

  constructor(private readonly dbPath: string) {
    this.locationLabel = dbPath;
  }

  private getDb(): DatabaseSync {
    if (!this.db) throw new Error('SQLite database is not initialized.');
    return this.db;
  }

  async init(): Promise<void> {
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        external_uid TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL DEFAULT 'CITIZEN',
        full_name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        email_verified INTEGER NOT NULL DEFAULT 0,
        phone_verified INTEGER NOT NULL DEFAULT 0,
        preferred_language TEXT NOT NULL DEFAULT 'en',
        department_id TEXT,
        district TEXT,
        ward_number TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS departments (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        name_tamil TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        head_name TEXT NOT NULL DEFAULT '',
        contact_number TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        sla_days INTEGER NOT NULL DEFAULT 3,
        icon_name TEXT NOT NULL DEFAULT 'Building2',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS officers (
        id TEXT PRIMARY KEY,
        profile_id TEXT,
        external_uid TEXT UNIQUE,
        employee_code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        name_tamil TEXT DEFAULT '',
        department_id TEXT NOT NULL REFERENCES departments(id),
        designation TEXT NOT NULL,
        zone TEXT NOT NULL DEFAULT 'General',
        district TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        max_active_load INTEGER NOT NULL DEFAULT 25,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS grievances (
        id TEXT PRIMARY KEY,
        track_id TEXT UNIQUE NOT NULL,
        citizen_profile_id TEXT,
        citizen_uid TEXT NOT NULL,
        verification_method TEXT NOT NULL DEFAULT 'email',
        citizen_name TEXT NOT NULL,
        citizen_phone TEXT NOT NULL DEFAULT '',
        citizen_email TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'English',
        original_transcript TEXT NOT NULL,
        summary_en TEXT NOT NULL,
        summary_ta TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        department_id TEXT NOT NULL REFERENCES departments(id),
        department_name TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'Medium',
        priority_reason TEXT NOT NULL DEFAULT '',
        confidence_score REAL NOT NULL DEFAULT 0.5,
        address TEXT NOT NULL,
        landmark TEXT DEFAULT '',
        district TEXT NOT NULL,
        constituency TEXT DEFAULT '',
        ward_number TEXT DEFAULT '',
        pincode TEXT DEFAULT '',
        lat REAL,
        lng REAL,
        location_consent INTEGER NOT NULL DEFAULT 0,
        attachments_json TEXT NOT NULL DEFAULT '[]',
        entities_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'Submitted',
        assigned_officer_id TEXT REFERENCES officers(id),
        assigned_officer_name TEXT,
        assigned_officer_phone TEXT,
        assigned_at TEXT,
        estimated_days INTEGER NOT NULL DEFAULT 3,
        target_resolution_date TEXT NOT NULL,
        escalated INTEGER NOT NULL DEFAULT 0,
        escalated_at TEXT,
        escalation_reason TEXT,
        resolved_at TEXT,
        resolution_remarks TEXT,
        resolution_remarks_ta TEXT,
        resolution_evidence_url TEXT,
        resolution_verified_by_citizen INTEGER,
        is_duplicate_of TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_grievances_citizen_uid ON grievances(citizen_uid);
      CREATE INDEX IF NOT EXISTS idx_grievances_status ON grievances(status);
      CREATE INDEX IF NOT EXISTS idx_grievances_department ON grievances(department_id);
      CREATE INDEX IF NOT EXISTS idx_grievances_district ON grievances(district);
      CREATE INDEX IF NOT EXISTS idx_grievances_created ON grievances(created_at DESC);

      CREATE TABLE IF NOT EXISTS grievance_evidence (
        id TEXT PRIMARY KEY,
        grievance_id TEXT NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
        evidence_stage TEXT NOT NULL DEFAULT 'initial',
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL DEFAULT 0,
        storage_bucket TEXT NOT NULL DEFAULT 'grievance-evidence',
        storage_path TEXT NOT NULL,
        sha256_hash TEXT,
        uploaded_by_uid TEXT NOT NULL,
        uploaded_by_role TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS grievance_status_history (
        id TEXT PRIMARY KEY,
        grievance_id TEXT NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        updated_by_uid TEXT NOT NULL,
        updated_by_name TEXT NOT NULL,
        role TEXT NOT NULL,
        remarks TEXT NOT NULL DEFAULT '',
        evidence_url TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_uid TEXT NOT NULL,
        grievance_id TEXT,
        track_id TEXT,
        title TEXT NOT NULL,
        title_ta TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL,
        message_ta TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS feedback (
        id TEXT PRIMARY KEY,
        grievance_id TEXT UNIQUE NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
        citizen_uid TEXT NOT NULL,
        rating INTEGER NOT NULL,
        comment TEXT NOT NULL DEFAULT '',
        is_resolved_satisfied INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS duplicate_candidates (
        id TEXT PRIMARY KEY,
        source_grievance_id TEXT NOT NULL,
        matched_grievance_id TEXT NOT NULL,
        text_similarity REAL NOT NULL,
        geo_distance_km REAL,
        category_match INTEGER NOT NULL DEFAULT 0,
        combined_score REAL NOT NULL,
        explanation TEXT NOT NULL,
        review_status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by_uid TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(source_grievance_id, matched_grievance_id)
      );

      CREATE TABLE IF NOT EXISTS civic_hotspots (
        id TEXT PRIMARY KEY,
        cluster_label TEXT NOT NULL,
        district TEXT NOT NULL,
        ward_number TEXT DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Mixed',
        center_lat REAL NOT NULL,
        center_lng REAL NOT NULL,
        radius_km REAL NOT NULL DEFAULT 0.5,
        complaint_count INTEGER NOT NULL,
        critical_count INTEGER NOT NULL DEFAULT 0,
        risk_score REAL NOT NULL,
        risk_level TEXT NOT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        preventive_recommendation TEXT NOT NULL DEFAULT '',
        grievance_ids_json TEXT NOT NULL DEFAULT '[]',
        computed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_predictions (
        id TEXT PRIMARY KEY,
        scope_type TEXT NOT NULL,
        scope_value TEXT NOT NULL,
        horizon_days INTEGER NOT NULL,
        forecast_date TEXT NOT NULL,
        predicted_volume REAL NOT NULL,
        baseline_volume REAL NOT NULL,
        lower_bound REAL,
        upper_bound REAL,
        risk_score REAL NOT NULL,
        model_name TEXT NOT NULL,
        is_experimental INTEGER NOT NULL DEFAULT 1,
        caveat TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_recommendations (
        id TEXT PRIMARY KEY,
        grievance_id TEXT,
        recommendation_type TEXT NOT NULL,
        title TEXT NOT NULL,
        rationale TEXT NOT NULL,
        suggested_payload_json TEXT NOT NULL DEFAULT '{}',
        confidence REAL NOT NULL DEFAULT 0.5,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by_uid TEXT,
        reviewed_by_role TEXT,
        review_notes TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_evidence_results (
        id TEXT PRIMARY KEY,
        evidence_id TEXT,
        grievance_id TEXT NOT NULL,
        detector_engine TEXT NOT NULL,
        image_valid INTEGER NOT NULL DEFAULT 1,
        blur_score REAL,
        detections_json TEXT NOT NULL DEFAULT '[]',
        comparison_score REAL,
        mismatch_alert INTEGER NOT NULL DEFAULT 0,
        mismatch_reason TEXT,
        requires_human_review INTEGER NOT NULL DEFAULT 1,
        human_review_status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by_uid TEXT,
        review_notes TEXT,
        reviewed_at TEXT,
        disclaimer TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_model_runs (
        id TEXT PRIMARY KEY,
        model_name TEXT NOT NULL,
        model_version TEXT NOT NULL,
        task_type TEXT NOT NULL,
        dataset_version TEXT NOT NULL,
        train_size INTEGER NOT NULL DEFAULT 0,
        test_size INTEGER NOT NULL DEFAULT 0,
        metrics_json TEXT NOT NULL DEFAULT '{}',
        baseline_metrics_json TEXT NOT NULL DEFAULT '{}',
        is_experimental INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_uid TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL DEFAULT 'grievance',
        entity_id TEXT,
        grievance_id TEXT,
        details TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS platform_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_by_uid TEXT,
        updated_at TEXT NOT NULL
      );
    `);

    // Seed ONLY reference civic department metadata (no fake citizen complaints)
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO departments
        (id, code, name, name_tamil, description, head_name, contact_number, email, sla_days, icon_name, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, '', '', '', ?, ?, 1, ?, ?)
    `);
    const ts = nowIso();
    for (const d of DEFAULT_DEPARTMENTS) {
      stmt.run(d.id, d.code, d.name, d.nameTamil, d.description, d.slaDays, d.iconName, ts, ts);
    }
  }

  async ping(): Promise<boolean> {
    try {
      this.getDb().prepare('SELECT 1 AS ok').get();
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  private mapProfile(row: Record<string, unknown>): UserProfile {
    return {
      id: String(row.id),
      externalUid: String(row.external_uid),
      role: row.role as UserRole,
      fullName: String(row.full_name),
      email: row.email ? String(row.email) : undefined,
      phone: row.phone ? String(row.phone) : undefined,
      emailVerified: Boolean(row.email_verified),
      phoneVerified: Boolean(row.phone_verified),
      preferredLanguage: (row.preferred_language as 'en' | 'ta') || 'en',
      departmentId: row.department_id ? String(row.department_id) : undefined,
      district: row.district ? String(row.district) : undefined,
      wardNumber: row.ward_number ? String(row.ward_number) : undefined,
      active: Boolean(row.active),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async upsertProfile(input: Parameters<DatabaseRepository['upsertProfile']>[0]): Promise<UserProfile> {
    const db = this.getDb();
    const existing = db.prepare('SELECT * FROM profiles WHERE external_uid = ?').get(input.externalUid) as Record<string, unknown> | undefined;
    const ts = nowIso();
    if (existing) {
      db.prepare(`
        UPDATE profiles SET
          full_name = COALESCE(?, full_name),
          email = COALESCE(?, email),
          phone = COALESCE(?, phone),
          email_verified = COALESCE(?, email_verified),
          phone_verified = COALESCE(?, phone_verified),
          preferred_language = COALESCE(?, preferred_language),
          department_id = COALESCE(?, department_id),
          district = COALESCE(?, district),
          ward_number = COALESCE(?, ward_number),
          updated_at = ?
        WHERE external_uid = ?
      `).run(
        input.fullName ?? null,
        input.email ?? null,
        input.phone ?? null,
        input.emailVerified !== undefined ? (input.emailVerified ? 1 : 0) : null,
        input.phoneVerified !== undefined ? (input.phoneVerified ? 1 : 0) : null,
        input.preferredLanguage ?? null,
        input.departmentId ?? null,
        input.district ?? null,
        input.wardNumber ?? null,
        ts,
        input.externalUid
      );
    } else {
      db.prepare(`
        INSERT INTO profiles (id, external_uid, role, full_name, email, phone, email_verified, phone_verified, preferred_language, department_id, district, ward_number, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        uid(),
        input.externalUid,
        input.role || 'CITIZEN',
        input.fullName,
        input.email ?? null,
        input.phone ?? null,
        input.emailVerified ? 1 : 0,
        input.phoneVerified ? 1 : 0,
        input.preferredLanguage || 'en',
        input.departmentId ?? null,
        input.district ?? null,
        input.wardNumber ?? null,
        ts,
        ts
      );
    }
    const row = db.prepare('SELECT * FROM profiles WHERE external_uid = ?').get(input.externalUid) as Record<string, unknown>;
    return this.mapProfile(row);
  }

  async getProfileByUid(externalUid: string): Promise<UserProfile | null> {
    const row = this.getDb().prepare('SELECT * FROM profiles WHERE external_uid = ?').get(externalUid) as Record<string, unknown> | undefined;
    return row ? this.mapProfile(row) : null;
  }

  async listProfiles(role?: UserRole): Promise<UserProfile[]> {
    const rows = role
      ? (this.getDb().prepare('SELECT * FROM profiles WHERE role = ? ORDER BY created_at DESC').all(role) as Record<string, unknown>[])
      : (this.getDb().prepare('SELECT * FROM profiles ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map((r) => this.mapProfile(r));
  }

  async updateProfileRole(externalUid: string, role: UserRole, active: boolean, departmentId?: string): Promise<UserProfile | null> {
    const db = this.getDb();
    const res = db.prepare('UPDATE profiles SET role = ?, active = ?, department_id = COALESCE(?, department_id), updated_at = ? WHERE external_uid = ?')
      .run(role, active ? 1 : 0, departmentId ?? null, nowIso(), externalUid);
    if (res.changes === 0) return null;
    return this.getProfileByUid(externalUid);
  }

  async listDepartments(): Promise<Department[]> {
    const db = this.getDb();
    const rows = db.prepare(`
      SELECT d.*,
        (SELECT COUNT(*) FROM grievances g WHERE g.department_id = d.id) AS total_grievances,
        (SELECT COUNT(*) FROM grievances g WHERE g.department_id = d.id AND g.status NOT IN ('Resolved','Rejected')) AS pending_count,
        (SELECT COUNT(*) FROM grievances g WHERE g.department_id = d.id AND g.status = 'Resolved') AS resolved_count
      FROM departments d ORDER BY d.name ASC
    `).all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      nameTamil: String(r.name_tamil || ''),
      description: String(r.description || ''),
      headName: String(r.head_name || ''),
      contactNumber: String(r.contact_number || ''),
      email: String(r.email || ''),
      slaDays: Number(r.sla_days || 3),
      iconName: String(r.icon_name || 'Building2'),
      totalGrievances: Number(r.total_grievances || 0),
      pendingCount: Number(r.pending_count || 0),
      resolvedCount: Number(r.resolved_count || 0),
      active: Boolean(r.active),
    }));
  }

  async upsertDepartment(input: Parameters<DatabaseRepository['upsertDepartment']>[0]): Promise<Department> {
    const db = this.getDb();
    const ts = nowIso();
    db.prepare(`
      INSERT INTO departments (id, code, name, name_tamil, description, head_name, contact_number, email, sla_days, icon_name, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        name_tamil = excluded.name_tamil,
        description = excluded.description,
        head_name = excluded.head_name,
        contact_number = excluded.contact_number,
        email = excluded.email,
        sla_days = excluded.sla_days,
        icon_name = excluded.icon_name,
        active = excluded.active,
        updated_at = excluded.updated_at
    `).run(
      input.id,
      input.code,
      input.name,
      input.nameTamil || '',
      input.description || '',
      input.headName || '',
      input.contactNumber || '',
      input.email || '',
      input.slaDays ?? 3,
      input.iconName || 'Building2',
      input.active === false ? 0 : 1,
      ts,
      ts
    );
    const list = await this.listDepartments();
    return list.find((d) => d.id === input.id)!;
  }

  private mapOfficer(row: Record<string, unknown>): Officer {
    return {
      id: String(row.id),
      profileId: row.profile_id ? String(row.profile_id) : undefined,
      externalUid: row.external_uid ? String(row.external_uid) : undefined,
      employeeCode: String(row.employee_code),
      name: String(row.name),
      nameTamil: row.name_tamil ? String(row.name_tamil) : undefined,
      departmentId: String(row.department_id),
      departmentName: String(row.department_name || ''),
      designation: String(row.designation),
      phone: String(row.phone || ''),
      email: String(row.email || ''),
      zone: String(row.zone || 'General'),
      district: row.district ? String(row.district) : undefined,
      activeCount: Number(row.active_count || 0),
      resolvedCount: Number(row.resolved_count || 0),
      maxActiveLoad: Number(row.max_active_load || 25),
      avatar: '/avatar-placeholder.svg',
      active: Boolean(row.active),
    };
  }

  async listOfficers(departmentId?: string): Promise<Officer[]> {
    const db = this.getDb();
    const sql = `
      SELECT o.*, d.name AS department_name,
        (SELECT COUNT(*) FROM grievances g WHERE g.assigned_officer_id = o.id AND g.status NOT IN ('Resolved','Rejected')) AS active_count,
        (SELECT COUNT(*) FROM grievances g WHERE g.assigned_officer_id = o.id AND g.status = 'Resolved') AS resolved_count
      FROM officers o
      JOIN departments d ON d.id = o.department_id
      ${departmentId ? 'WHERE o.department_id = ?' : ''}
      ORDER BY o.name ASC
    `;
    const rows = departmentId
      ? (db.prepare(sql).all(departmentId) as Record<string, unknown>[])
      : (db.prepare(sql).all() as Record<string, unknown>[]);
    return rows.map((r) => this.mapOfficer(r));
  }

  async getOfficerById(id: string): Promise<Officer | null> {
    const row = this.getDb().prepare(`
      SELECT o.*, d.name AS department_name,
        (SELECT COUNT(*) FROM grievances g WHERE g.assigned_officer_id = o.id AND g.status NOT IN ('Resolved','Rejected')) AS active_count,
        (SELECT COUNT(*) FROM grievances g WHERE g.assigned_officer_id = o.id AND g.status = 'Resolved') AS resolved_count
      FROM officers o JOIN departments d ON d.id = o.department_id WHERE o.id = ?
    `).get(id) as Record<string, unknown> | undefined;
    return row ? this.mapOfficer(row) : null;
  }

  async createOfficer(input: Parameters<DatabaseRepository['createOfficer']>[0]): Promise<Officer> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO officers (id, external_uid, employee_code, name, name_tamil, department_id, designation, zone, district, phone, email, max_active_load, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id,
      input.externalUid ?? null,
      input.employeeCode,
      input.name,
      input.nameTamil || '',
      input.departmentId,
      input.designation,
      input.zone || 'General',
      input.district || '',
      input.phone || '',
      input.email || '',
      input.maxActiveLoad ?? 25,
      ts,
      ts
    );
    return (await this.getOfficerById(id))!;
  }

  private hydrateGrievance(row: Record<string, unknown>): Grievance {
    const db = this.getDb();
    const historyRows = db.prepare(
      'SELECT * FROM grievance_status_history WHERE grievance_id = ? ORDER BY created_at ASC'
    ).all(String(row.id)) as Record<string, unknown>[];
    const feedbackRow = db.prepare('SELECT * FROM feedback WHERE grievance_id = ?').get(String(row.id)) as Record<string, unknown> | undefined;

    const statusHistory: StatusHistoryItem[] = historyRows.map((h) => ({
      status: h.status as Grievance['status'],
      timestamp: String(h.created_at),
      updatedBy: String(h.updated_by_name),
      role: h.role as UserRole,
      remarks: String(h.remarks || ''),
      evidenceUrl: h.evidence_url ? String(h.evidence_url) : undefined,
    }));

    return {
      id: String(row.track_id),
      dbId: String(row.id),
      trackId: String(row.track_id),
      citizenId: String(row.citizen_uid),
      verificationMethod: (row.verification_method as 'phone' | 'email' | 'dev') || 'email',
      citizenName: String(row.citizen_name),
      citizenPhone: String(row.citizen_phone || ''),
      citizenEmail: row.citizen_email ? String(row.citizen_email) : undefined,
      language: row.language as Grievance['language'],
      originalTranscript: String(row.original_transcript),
      summaryEn: String(row.summary_en),
      summaryTa: String(row.summary_ta || ''),
      category: row.category as Grievance['category'],
      departmentId: String(row.department_id),
      departmentName: String(row.department_name),
      priority: row.priority as Grievance['priority'],
      priorityReason: String(row.priority_reason || ''),
      confidenceScore: Number(row.confidence_score ?? 0.5),
      location: {
        address: String(row.address),
        landmark: row.landmark ? String(row.landmark) : undefined,
        district: String(row.district),
        constituency: row.constituency ? String(row.constituency) : undefined,
        wardNumber: row.ward_number ? String(row.ward_number) : undefined,
        pincode: row.pincode ? String(row.pincode) : undefined,
        lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : undefined,
        lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : undefined,
      },
      locationConsent: Boolean(row.location_consent),
      attachments: safeJsonParse(row.attachments_json as string, []),
      entities: safeJsonParse(row.entities_json as string, {}),
      status: row.status as Grievance['status'],
      assignedOfficerId: row.assigned_officer_id ? String(row.assigned_officer_id) : undefined,
      assignedOfficerName: row.assigned_officer_name ? String(row.assigned_officer_name) : undefined,
      assignedOfficerPhone: row.assigned_officer_phone ? String(row.assigned_officer_phone) : undefined,
      assignedAt: row.assigned_at ? String(row.assigned_at) : undefined,
      targetResolutionDate: String(row.target_resolution_date),
      estimatedDays: Number(row.estimated_days ?? 3),
      escalated: Boolean(row.escalated),
      escalatedAt: row.escalated_at ? String(row.escalated_at) : undefined,
      escalationReason: row.escalation_reason ? String(row.escalation_reason) : undefined,
      resolvedAt: row.resolved_at ? String(row.resolved_at) : undefined,
      resolutionRemarks: row.resolution_remarks ? String(row.resolution_remarks) : undefined,
      resolutionRemarksTa: row.resolution_remarks_ta ? String(row.resolution_remarks_ta) : undefined,
      resolutionEvidenceUrl: row.resolution_evidence_url ? String(row.resolution_evidence_url) : undefined,
      resolutionVerifiedByCitizen:
        row.resolution_verified_by_citizen !== null && row.resolution_verified_by_citizen !== undefined
          ? Boolean(row.resolution_verified_by_citizen)
          : undefined,
      feedback: feedbackRow
        ? {
            rating: Number(feedbackRow.rating),
            comment: String(feedbackRow.comment || ''),
            isResolvedSatisfied: Boolean(feedbackRow.is_resolved_satisfied),
            submittedAt: String(feedbackRow.created_at),
          }
        : undefined,
      statusHistory,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      isDuplicateOf: row.is_duplicate_of ? String(row.is_duplicate_of) : undefined,
    };
  }

  async createGrievance(input: CreateGrievanceInput): Promise<Grievance> {
    const db = this.getDb();
    const id = uid();
    const ts = nowIso();
    db.prepare(`
      INSERT INTO grievances (
        id, track_id, citizen_uid, verification_method, citizen_name, citizen_phone, citizen_email,
        language, original_transcript, summary_en, summary_ta, category, department_id, department_name,
        priority, priority_reason, confidence_score, address, landmark, district, constituency,
        ward_number, pincode, lat, lng, location_consent, attachments_json, entities_json,
        status, estimated_days, target_resolution_date, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?)
    `).run(
      id,
      input.trackId,
      input.citizenUid,
      input.verificationMethod,
      input.citizenName,
      input.citizenPhone || '',
      input.citizenEmail || '',
      input.language,
      input.originalTranscript,
      input.summaryEn,
      input.summaryTa || '',
      input.category,
      input.departmentId,
      input.departmentName,
      input.priority,
      input.priorityReason,
      input.confidenceScore,
      input.location.address,
      input.location.landmark || '',
      input.location.district,
      input.location.constituency || '',
      input.location.wardNumber || '',
      input.location.pincode || '',
      input.location.lat ?? null,
      input.location.lng ?? null,
      input.locationConsent ? 1 : 0,
      JSON.stringify(input.attachments || []),
      JSON.stringify(input.entities || {}),
      input.estimatedDays,
      input.targetResolutionDate,
      ts,
      ts
    );

    db.prepare(`
      INSERT INTO grievance_status_history (id, grievance_id, status, updated_by_uid, updated_by_name, role, remarks, created_at)
      VALUES (?, ?, 'Submitted', ?, ?, 'CITIZEN', 'Complaint registered successfully.', ?)
    `).run(uid(), id, input.citizenUid, input.citizenName, ts);

    return (await this.getGrievanceByTrackOrId(input.trackId))!;
  }

  async getGrievanceByTrackOrId(idOrTrackId: string): Promise<Grievance | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM grievances WHERE track_id = ? OR id = ?')
      .get(idOrTrackId, idOrTrackId) as Record<string, unknown> | undefined;
    return row ? this.hydrateGrievance(row) : null;
  }

  async listGrievances(filters?: GrievanceFilters): Promise<Grievance[]> {
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (filters?.category) { clauses.push('category = ?'); args.push(filters.category); }
    if (filters?.status) { clauses.push('status = ?'); args.push(filters.status); }
    if (filters?.priority) { clauses.push('priority = ?'); args.push(filters.priority); }
    if (filters?.departmentId) { clauses.push('department_id = ?'); args.push(filters.departmentId); }
    if (filters?.district) { clauses.push('LOWER(district) = LOWER(?)'); args.push(filters.district); }
    if (filters?.citizenUid) { clauses.push('citizen_uid = ?'); args.push(filters.citizenUid); }
    if (filters?.assignedOfficerId) { clauses.push('assigned_officer_id = ?'); args.push(filters.assignedOfficerId); }
    if (filters?.search) {
      const q = `%${filters.search.toLowerCase()}%`;
      clauses.push('(LOWER(track_id) LIKE ? OR LOWER(citizen_name) LIKE ? OR LOWER(summary_en) LIKE ? OR LOWER(address) LIKE ? OR LOWER(district) LIKE ?)');
      args.push(q, q, q, q, q);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.max(1, Math.min(filters?.limit ?? 500, 1000));
    const offset = Math.max(0, filters?.offset ?? 0);
    const rows = this.getDb()
      .prepare(`SELECT * FROM grievances ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset) as Record<string, unknown>[];
    return rows.map((r) => this.hydrateGrievance(r));
  }

  async updateGrievanceStatus(input: Parameters<DatabaseRepository['updateGrievanceStatus']>[0]): Promise<Grievance | null> {
    const db = this.getDb();
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing || !existing.dbId) return null;
    const ts = nowIso();
    const isResolved = input.status === 'Resolved';
    db.prepare(`
      UPDATE grievances SET
        status = ?,
        updated_at = ?,
        resolved_at = CASE WHEN ? THEN ? ELSE resolved_at END,
        resolution_remarks = CASE WHEN ? THEN ? ELSE resolution_remarks END,
        resolution_remarks_ta = CASE WHEN ? THEN COALESCE(?, resolution_remarks_ta) ELSE resolution_remarks_ta END,
        resolution_evidence_url = CASE WHEN ? THEN COALESCE(?, resolution_evidence_url) ELSE resolution_evidence_url END
      WHERE id = ?
    `).run(
      input.status,
      ts,
      isResolved ? 1 : 0, ts,
      isResolved ? 1 : 0, input.remarks,
      isResolved ? 1 : 0, input.remarksTa ?? null,
      isResolved ? 1 : 0, input.evidenceUrl ?? null,
      existing.dbId
    );
    db.prepare(`
      INSERT INTO grievance_status_history (id, grievance_id, status, updated_by_uid, updated_by_name, role, remarks, evidence_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(uid(), existing.dbId, input.status, input.updatedByUid, input.updatedByName, input.role, input.remarks, input.evidenceUrl ?? null, ts);

    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async assignOfficer(input: Parameters<DatabaseRepository['assignOfficer']>[0]): Promise<Grievance | null> {
    const db = this.getDb();
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    const officer = await this.getOfficerById(input.officerId);
    if (!existing || !existing.dbId || !officer) return null;
    const ts = nowIso();
    const officerLabel = `${officer.name} (${officer.designation})`;
    db.prepare(`
      UPDATE grievances SET
        status = 'Assigned',
        assigned_officer_id = ?,
        assigned_officer_name = ?,
        assigned_officer_phone = ?,
        assigned_at = ?,
        updated_at = ?
      WHERE id = ?
    `).run(officer.id, officerLabel, officer.phone, ts, ts, existing.dbId);
    db.prepare(`
      INSERT INTO grievance_status_history (id, grievance_id, status, updated_by_uid, updated_by_name, role, remarks, created_at)
      VALUES (?, ?, 'Assigned', ?, ?, ?, ?, ?)
    `).run(uid(), existing.dbId, input.updatedByUid, input.updatedByName, input.role, `Assigned to ${officerLabel}`, ts);
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async escalateGrievance(input: Parameters<DatabaseRepository['escalateGrievance']>[0]): Promise<Grievance | null> {
    const db = this.getDb();
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing || !existing.dbId) return null;
    const ts = nowIso();
    db.prepare(`
      UPDATE grievances SET escalated = 1, escalated_at = ?, escalation_reason = ?, priority = 'Critical', updated_at = ?
      WHERE id = ?
    `).run(ts, input.reason, ts, existing.dbId);
    db.prepare(`
      INSERT INTO grievance_status_history (id, grievance_id, status, updated_by_uid, updated_by_name, role, remarks, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(uid(), existing.dbId, existing.status, input.updatedByUid, input.updatedByName, input.role, `Escalated: ${input.reason}`, ts);
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async submitFeedback(input: Parameters<DatabaseRepository['submitFeedback']>[0]): Promise<Grievance | null> {
    const db = this.getDb();
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing || !existing.dbId) return null;
    const ts = nowIso();
    db.prepare(`
      INSERT INTO feedback (id, grievance_id, citizen_uid, rating, comment, is_resolved_satisfied, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(grievance_id) DO UPDATE SET
        rating = excluded.rating,
        comment = excluded.comment,
        is_resolved_satisfied = excluded.is_resolved_satisfied,
        created_at = excluded.created_at
    `).run(uid(), existing.dbId, input.citizenUid, input.rating, input.comment, input.isResolvedSatisfied ? 1 : 0, ts);

    db.prepare(`
      UPDATE grievances SET resolution_verified_by_citizen = ?, updated_at = ? WHERE id = ?
    `).run(input.isResolvedSatisfied ? 1 : 0, ts, existing.dbId);

    if (!input.isResolvedSatisfied && existing.status === 'Resolved') {
      await this.updateGrievanceStatus({
        idOrTrackId: existing.dbId,
        status: 'Reopened',
        updatedByUid: input.citizenUid,
        updatedByName: existing.citizenName,
        role: 'CITIZEN',
        remarks: `Reopened by citizen feedback: ${input.comment || 'Issue not yet resolved.'}`,
      });
    }
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async createEvidenceRecord(input: Omit<EvidenceRecord, 'id' | 'createdAt'>): Promise<EvidenceRecord> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO grievance_evidence (id, grievance_id, evidence_stage, file_name, mime_type, file_size_bytes, storage_bucket, storage_path, sha256_hash, uploaded_by_uid, uploaded_by_role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.grievanceId, input.evidenceStage, input.fileName, input.mimeType,
      input.fileSizeBytes, input.storageBucket, input.storagePath, input.sha256Hash ?? null,
      input.uploadedByUid, input.uploadedByRole, ts
    );
    return { ...input, id, createdAt: ts };
  }

  async listEvidenceByGrievance(grievanceDbId: string): Promise<EvidenceRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM grievance_evidence WHERE grievance_id = ? ORDER BY created_at DESC')
      .all(grievanceDbId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      grievanceId: String(r.grievance_id),
      evidenceStage: r.evidence_stage as EvidenceRecord['evidenceStage'],
      fileName: String(r.file_name),
      mimeType: String(r.mime_type),
      fileSizeBytes: Number(r.file_size_bytes),
      storageBucket: String(r.storage_bucket),
      storagePath: String(r.storage_path),
      sha256Hash: r.sha256_hash ? String(r.sha256_hash) : undefined,
      uploadedByUid: String(r.uploaded_by_uid),
      uploadedByRole: r.uploaded_by_role as UserRole,
      createdAt: String(r.created_at),
    }));
  }

  async createNotification(input: Parameters<DatabaseRepository['createNotification']>[0]): Promise<NotificationItem> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO notifications (id, recipient_uid, grievance_id, track_id, title, title_ta, message, message_ta, type, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id, input.recipientUid, input.grievanceDbId ?? null, input.trackId ?? null,
      input.title, input.titleTa || '', input.message, input.messageTa || '', input.type, ts
    );
    return {
      id,
      recipientUid: input.recipientUid,
      grievanceId: input.trackId || input.grievanceDbId || '',
      trackId: input.trackId,
      title: input.title,
      titleTa: input.titleTa || '',
      message: input.message,
      messageTa: input.messageTa || '',
      type: input.type,
      read: false,
      createdAt: ts,
    };
  }

  async listNotifications(recipientUid: string, limit = 50): Promise<NotificationItem[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM notifications WHERE recipient_uid = ? ORDER BY created_at DESC LIMIT ?')
      .all(recipientUid, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      recipientUid: String(r.recipient_uid),
      grievanceId: String(r.track_id || r.grievance_id || ''),
      trackId: r.track_id ? String(r.track_id) : undefined,
      title: String(r.title),
      titleTa: String(r.title_ta || ''),
      message: String(r.message),
      messageTa: String(r.message_ta || ''),
      type: r.type as NotificationItem['type'],
      read: Boolean(r.is_read),
      createdAt: String(r.created_at),
    }));
  }

  async markNotificationRead(id: string, recipientUid: string): Promise<boolean> {
    const res = this.getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_uid = ?').run(id, recipientUid);
    return res.changes > 0;
  }

  async saveDuplicateCandidate(input: Omit<DuplicateCandidateRecord, 'id' | 'createdAt' | 'reviewedAt'>): Promise<DuplicateCandidateRecord> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO duplicate_candidates (id, source_grievance_id, matched_grievance_id, text_similarity, geo_distance_km, category_match, combined_score, explanation, review_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source_grievance_id, matched_grievance_id) DO UPDATE SET
        text_similarity = excluded.text_similarity,
        geo_distance_km = excluded.geo_distance_km,
        category_match = excluded.category_match,
        combined_score = excluded.combined_score,
        explanation = excluded.explanation
    `).run(
      id, input.sourceGrievanceId, input.matchedGrievanceId, input.textSimilarity,
      input.geoDistanceKm ?? null, input.categoryMatch ? 1 : 0, input.combinedScore,
      input.explanation, input.reviewStatus || 'pending', ts
    );
    const row = this.getDb()
      .prepare('SELECT * FROM duplicate_candidates WHERE source_grievance_id = ? AND matched_grievance_id = ?')
      .get(input.sourceGrievanceId, input.matchedGrievanceId) as Record<string, unknown>;
    return {
      id: String(row.id),
      sourceGrievanceId: String(row.source_grievance_id),
      matchedGrievanceId: String(row.matched_grievance_id),
      textSimilarity: Number(row.text_similarity),
      geoDistanceKm: row.geo_distance_km !== null ? Number(row.geo_distance_km) : null,
      categoryMatch: Boolean(row.category_match),
      combinedScore: Number(row.combined_score),
      explanation: String(row.explanation),
      reviewStatus: row.review_status as DuplicateCandidateRecord['reviewStatus'],
      reviewedByUid: row.reviewed_by_uid ? String(row.reviewed_by_uid) : undefined,
      reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
      createdAt: String(row.created_at),
    };
  }

  async listDuplicateCandidates(status?: string): Promise<DuplicateCandidateRecord[]> {
    const sql = `
      SELECT dc.*, gs.track_id AS source_track_id, gm.track_id AS matched_track_id
      FROM duplicate_candidates dc
      LEFT JOIN grievances gs ON gs.id = dc.source_grievance_id
      LEFT JOIN grievances gm ON gm.id = dc.matched_grievance_id
      ${status ? 'WHERE dc.review_status = ?' : ''}
      ORDER BY dc.combined_score DESC LIMIT 200
    `;
    const rows = status
      ? (this.getDb().prepare(sql).all(status) as Record<string, unknown>[])
      : (this.getDb().prepare(sql).all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      sourceGrievanceId: String(r.source_grievance_id),
      matchedGrievanceId: String(r.matched_grievance_id),
      sourceTrackId: r.source_track_id ? String(r.source_track_id) : undefined,
      matchedTrackId: r.matched_track_id ? String(r.matched_track_id) : undefined,
      textSimilarity: Number(r.text_similarity),
      geoDistanceKm: r.geo_distance_km !== null ? Number(r.geo_distance_km) : null,
      categoryMatch: Boolean(r.category_match),
      combinedScore: Number(r.combined_score),
      explanation: String(r.explanation),
      reviewStatus: r.review_status as DuplicateCandidateRecord['reviewStatus'],
      reviewedByUid: r.reviewed_by_uid ? String(r.reviewed_by_uid) : undefined,
      reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  async reviewDuplicateCandidate(id: string, status: 'confirmed_duplicate' | 'dismissed', reviewerUid: string): Promise<DuplicateCandidateRecord | null> {
    const ts = nowIso();
    const res = this.getDb()
      .prepare('UPDATE duplicate_candidates SET review_status = ?, reviewed_by_uid = ?, reviewed_at = ? WHERE id = ?')
      .run(status, reviewerUid, ts, id);
    if (res.changes === 0) return null;
    const list = await this.listDuplicateCandidates();
    return list.find((item) => item.id === id) || null;
  }

  async replaceHotspots(hotspots: Array<Omit<CivicHotspot, 'id' | 'computedAt'>>): Promise<CivicHotspot[]> {
    const db = this.getDb();
    db.exec('DELETE FROM civic_hotspots');
    const ts = nowIso();
    const stmt = db.prepare(`
      INSERT INTO civic_hotspots (id, cluster_label, district, ward_number, category, center_lat, center_lng, radius_km, complaint_count, critical_count, risk_score, risk_level, explanation, preventive_recommendation, grievance_ids_json, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const created: CivicHotspot[] = [];
    for (const h of hotspots) {
      const id = uid();
      stmt.run(
        id, h.clusterLabel, h.district, h.wardNumber || '', h.category,
        h.centerLat, h.centerLng, h.radiusKm, h.complaintCount, h.criticalCount,
        h.riskScore, h.riskLevel, h.explanation, h.preventiveRecommendation,
        JSON.stringify(h.grievanceIds || []), ts
      );
      created.push({ ...h, id, computedAt: ts });
    }
    return created;
  }

  async listHotspots(district?: string): Promise<CivicHotspot[]> {
    const rows = district
      ? (this.getDb().prepare('SELECT * FROM civic_hotspots WHERE LOWER(district) = LOWER(?) ORDER BY risk_score DESC').all(district) as Record<string, unknown>[])
      : (this.getDb().prepare('SELECT * FROM civic_hotspots ORDER BY risk_score DESC').all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      clusterLabel: String(r.cluster_label),
      district: String(r.district),
      wardNumber: String(r.ward_number || ''),
      category: String(r.category),
      centerLat: Number(r.center_lat),
      centerLng: Number(r.center_lng),
      radiusKm: Number(r.radius_km),
      complaintCount: Number(r.complaint_count),
      criticalCount: Number(r.critical_count),
      riskScore: Number(r.risk_score),
      riskLevel: r.risk_level as CivicHotspot['riskLevel'],
      explanation: String(r.explanation || ''),
      preventiveRecommendation: String(r.preventive_recommendation || ''),
      grievanceIds: safeJsonParse(r.grievance_ids_json as string, []),
      computedAt: String(r.computed_at),
    }));
  }

  async savePredictions(predictions: Array<Omit<AIPrediction, 'id' | 'createdAt'>>): Promise<AIPrediction[]> {
    const db = this.getDb();
    const ts = nowIso();
    const stmt = db.prepare(`
      INSERT INTO ai_predictions (id, scope_type, scope_value, horizon_days, forecast_date, predicted_volume, baseline_volume, lower_bound, upper_bound, risk_score, model_name, is_experimental, caveat, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const created: AIPrediction[] = [];
    for (const p of predictions) {
      const id = uid();
      stmt.run(
        id, p.scopeType, p.scopeValue, p.horizonDays, p.forecastDate,
        p.predictedVolume, p.baselineVolume, p.lowerBound ?? null, p.upperBound ?? null,
        p.riskScore, p.modelName, p.isExperimental ? 1 : 0, p.caveat, ts
      );
      created.push({ ...p, id, createdAt: ts });
    }
    return created;
  }

  async listPredictions(scopeType?: string, scopeValue?: string): Promise<AIPrediction[]> {
    const clauses: string[] = [];
    const args: string[] = [];
    if (scopeType) { clauses.push('scope_type = ?'); args.push(scopeType); }
    if (scopeValue) { clauses.push('LOWER(scope_value) = LOWER(?)'); args.push(scopeValue); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.getDb()
      .prepare(`SELECT * FROM ai_predictions ${where} ORDER BY forecast_date ASC LIMIT 200`)
      .all(...args) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      scopeType: r.scope_type as AIPrediction['scopeType'],
      scopeValue: String(r.scope_value),
      horizonDays: Number(r.horizon_days),
      forecastDate: String(r.forecast_date),
      predictedVolume: Number(r.predicted_volume),
      baselineVolume: Number(r.baseline_volume),
      lowerBound: r.lower_bound !== null ? Number(r.lower_bound) : null,
      upperBound: r.upper_bound !== null ? Number(r.upper_bound) : null,
      riskScore: Number(r.risk_score),
      modelName: String(r.model_name),
      isExperimental: Boolean(r.is_experimental),
      caveat: String(r.caveat),
      createdAt: String(r.created_at),
    }));
  }

  async createRecommendation(input: Parameters<DatabaseRepository['createRecommendation']>[0]): Promise<AIRecommendation> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO ai_recommendations (id, grievance_id, recommendation_type, title, rationale, suggested_payload_json, confidence, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      id, input.grievanceDbId ?? null, input.recommendationType, input.title,
      input.rationale, JSON.stringify(input.suggestedPayload || {}), input.confidence, ts, ts
    );
    return {
      id,
      grievanceId: input.grievanceDbId ?? null,
      recommendationType: input.recommendationType,
      title: input.title,
      rationale: input.rationale,
      suggestedPayload: input.suggestedPayload || {},
      confidence: input.confidence,
      status: 'pending',
      createdAt: ts,
      updatedAt: ts,
    };
  }

  async listRecommendations(status?: string): Promise<AIRecommendation[]> {
    const rows = status
      ? (this.getDb().prepare('SELECT * FROM ai_recommendations WHERE status = ? ORDER BY created_at DESC LIMIT 200').all(status) as Record<string, unknown>[])
      : (this.getDb().prepare('SELECT * FROM ai_recommendations ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      grievanceId: r.grievance_id ? String(r.grievance_id) : null,
      recommendationType: r.recommendation_type as AIRecommendation['recommendationType'],
      title: String(r.title),
      rationale: String(r.rationale),
      suggestedPayload: safeJsonParse(r.suggested_payload_json as string, {}),
      confidence: Number(r.confidence),
      status: r.status as AIRecommendation['status'],
      reviewedByUid: r.reviewed_by_uid ? String(r.reviewed_by_uid) : null,
      reviewedByRole: r.reviewed_by_role ? String(r.reviewed_by_role) : null,
      reviewNotes: r.review_notes ? String(r.review_notes) : null,
      reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async reviewRecommendation(input: Parameters<DatabaseRepository['reviewRecommendation']>[0]): Promise<AIRecommendation | null> {
    const ts = nowIso();
    const res = this.getDb().prepare(`
      UPDATE ai_recommendations SET status = ?, reviewed_by_uid = ?, reviewed_by_role = ?, review_notes = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `).run(input.status, input.reviewerUid, input.reviewerRole, input.notes ?? null, ts, ts, input.id);
    if (res.changes === 0) return null;
    const list = await this.listRecommendations();
    return list.find((r) => r.id === input.id) || null;
  }

  async saveEvidenceResult(input: Omit<AIEvidenceResult, 'id' | 'createdAt' | 'reviewedAt'>): Promise<AIEvidenceResult> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO ai_evidence_results (
        id, evidence_id, grievance_id, detector_engine, image_valid, blur_score, detections_json,
        comparison_score, mismatch_alert, mismatch_reason, requires_human_review, human_review_status, disclaimer, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?)
    `).run(
      id, input.evidenceId ?? null, input.grievanceId, input.detectorEngine,
      input.imageValid ? 1 : 0, input.blurScore ?? null, JSON.stringify(input.detections || []),
      input.comparisonScore ?? null, input.mismatchAlert ? 1 : 0, input.mismatchReason ?? null,
      input.disclaimer, ts
    );
    return { ...input, id, requiresHumanReview: true, humanReviewStatus: 'pending', createdAt: ts };
  }

  async listEvidenceResults(grievanceDbId?: string): Promise<AIEvidenceResult[]> {
    const rows = grievanceDbId
      ? (this.getDb().prepare('SELECT * FROM ai_evidence_results WHERE grievance_id = ? ORDER BY created_at DESC').all(grievanceDbId) as Record<string, unknown>[])
      : (this.getDb().prepare('SELECT * FROM ai_evidence_results ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      evidenceId: r.evidence_id ? String(r.evidence_id) : null,
      grievanceId: String(r.grievance_id),
      detectorEngine: String(r.detector_engine),
      imageValid: Boolean(r.image_valid),
      blurScore: r.blur_score !== null ? Number(r.blur_score) : null,
      detections: safeJsonParse(r.detections_json as string, []),
      comparisonScore: r.comparison_score !== null ? Number(r.comparison_score) : null,
      mismatchAlert: Boolean(r.mismatch_alert),
      mismatchReason: r.mismatch_reason ? String(r.mismatch_reason) : null,
      requiresHumanReview: Boolean(r.requires_human_review),
      humanReviewStatus: r.human_review_status as AIEvidenceResult['humanReviewStatus'],
      reviewedByUid: r.reviewed_by_uid ? String(r.reviewed_by_uid) : null,
      reviewNotes: r.review_notes ? String(r.review_notes) : null,
      reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
      disclaimer: String(r.disclaimer),
      createdAt: String(r.created_at),
    }));
  }

  async reviewEvidenceResult(input: Parameters<DatabaseRepository['reviewEvidenceResult']>[0]): Promise<AIEvidenceResult | null> {
    const ts = nowIso();
    const res = this.getDb().prepare(`
      UPDATE ai_evidence_results SET human_review_status = ?, reviewed_by_uid = ?, review_notes = ?, reviewed_at = ?
      WHERE id = ?
    `).run(input.status, input.reviewerUid, input.notes ?? null, ts, input.id);
    if (res.changes === 0) return null;
    const list = await this.listEvidenceResults();
    return list.find((r) => r.id === input.id) || null;
  }

  async saveModelRun(input: Omit<AIModelRun, 'id' | 'createdAt'>): Promise<AIModelRun> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO ai_model_runs (id, model_name, model_version, task_type, dataset_version, train_size, test_size, metrics_json, baseline_metrics_json, is_experimental, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.modelName, input.modelVersion, input.taskType, input.datasetVersion,
      input.trainSize, input.testSize, JSON.stringify(input.metrics || {}),
      JSON.stringify(input.baselineMetrics || {}), input.isExperimental ? 1 : 0,
      input.notes || '', ts
    );
    return { ...input, id, createdAt: ts };
  }

  async listModelRuns(limit = 50): Promise<AIModelRun[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM ai_model_runs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      modelName: String(r.model_name),
      modelVersion: String(r.model_version),
      taskType: r.task_type as AIModelRun['taskType'],
      datasetVersion: String(r.dataset_version),
      trainSize: Number(r.train_size),
      testSize: Number(r.test_size),
      metrics: safeJsonParse(r.metrics_json as string, {}),
      baselineMetrics: safeJsonParse(r.baseline_metrics_json as string, {}),
      isExperimental: Boolean(r.is_experimental),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at),
    }));
  }

  async addAuditLog(input: Parameters<DatabaseRepository['addAuditLog']>[0]): Promise<AuditLog> {
    const id = uid();
    const ts = nowIso();
    this.getDb().prepare(`
      INSERT INTO audit_logs (id, user_uid, user_name, user_role, action, entity_type, entity_id, grievance_id, details, metadata_json, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.userUid, input.userName, input.userRole, input.action,
      input.entityType || 'grievance', input.entityId ?? null, input.grievanceDbId ?? null,
      input.details.slice(0, 2000), JSON.stringify(input.metadata || {}), input.ipAddress ?? null, ts
    );
    return {
      id,
      timestamp: ts,
      userId: input.userUid,
      userName: input.userName,
      userRole: input.userRole,
      action: input.action,
      entityType: input.entityType || 'grievance',
      entityId: input.entityId,
      details: input.details.slice(0, 2000),
      grievanceId: input.grievanceDbId,
      metadata: input.metadata,
    };
  }

  async listAuditLogs(limit = 200): Promise<AuditLog[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?')
      .all(Math.min(limit, 500)) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      timestamp: String(r.created_at),
      userId: String(r.user_uid),
      userName: String(r.user_name),
      userRole: r.user_role as AuditLog['userRole'],
      action: String(r.action),
      entityType: String(r.entity_type || 'grievance'),
      entityId: r.entity_id ? String(r.entity_id) : undefined,
      details: String(r.details || ''),
      grievanceId: r.grievance_id ? String(r.grievance_id) : undefined,
      metadata: safeJsonParse(r.metadata_json as string, {}),
    }));
  }

  async getConfig(key: string): Promise<Record<string, unknown> | null> {
    const row = this.getDb().prepare('SELECT value_json FROM platform_config WHERE key = ?').get(key) as Record<string, unknown> | undefined;
    return row ? safeJsonParse(row.value_json as string, null) : null;
  }

  async listConfig(): Promise<Record<string, unknown>> {
    const rows = this.getDb().prepare('SELECT key, value_json FROM platform_config').all() as Record<string, unknown>[];
    const result: Record<string, unknown> = {};
    for (const r of rows) {
      result[String(r.key)] = safeJsonParse(r.value_json as string, {});
    }
    return result;
  }

  async setConfig(key: string, value: Record<string, unknown>, updatedByUid: string): Promise<void> {
    this.getDb().prepare(`
      INSERT INTO platform_config (key, value_json, updated_by_uid, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by_uid = excluded.updated_by_uid, updated_at = excluded.updated_at
    `).run(key, JSON.stringify(value), updatedByUid, nowIso());
  }
}
