import { Pool } from 'pg';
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

function redactHost(connectionString: string): string {
  try {
    const u = new URL(connectionString);
    return `${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return 'postgres-configured';
  }
}

/**
 * Supabase PostgreSQL Repository Adapter.
 * Uses the schema defined in supabase/migrations/001_theervu_initial_schema.sql.
 * Enabled automatically when DATABASE_URL is set in the environment.
 */
export class PostgresRepository implements DatabaseRepository {
  readonly driver = 'postgres' as const;
  readonly locationLabel: string;
  private pool: Pool;

  constructor(connectionString: string) {
    this.locationLabel = redactHost(connectionString);
    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    await this.pool.query('SELECT 1');
    // Ensure reference departments exist if migration has been applied
    try {
      for (const d of DEFAULT_DEPARTMENTS) {
        await this.pool.query(
          `INSERT INTO public.departments (id, code, name, name_tamil, description, sla_days, icon_name)
           VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
          [d.id, d.code, d.name, d.nameTamil, d.description, d.slaDays, d.iconName]
        );
      }
    } catch {
      console.warn(
        '[db:postgres] Reference department sync skipped. Run supabase/migrations/001_theervu_initial_schema.sql in Supabase SQL Editor first.'
      );
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private mapProfile(r: Record<string, any>): UserProfile {
    return {
      id: r.id,
      externalUid: r.external_uid,
      role: r.role as UserRole,
      fullName: r.full_name,
      email: r.email ?? undefined,
      phone: r.phone ?? undefined,
      emailVerified: Boolean(r.email_verified),
      phoneVerified: Boolean(r.phone_verified),
      preferredLanguage: r.preferred_language || 'en',
      departmentId: r.department_id ?? undefined,
      district: r.district ?? undefined,
      wardNumber: r.ward_number ?? undefined,
      active: Boolean(r.active),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async upsertProfile(input: Parameters<DatabaseRepository['upsertProfile']>[0]): Promise<UserProfile> {
    const res = await this.pool.query(
      `INSERT INTO public.profiles (external_uid, role, full_name, email, phone, email_verified, phone_verified, preferred_language, department_id, district, ward_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (external_uid) DO UPDATE SET
         full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
         email = COALESCE(EXCLUDED.email, public.profiles.email),
         phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
         email_verified = EXCLUDED.email_verified OR public.profiles.email_verified,
         phone_verified = EXCLUDED.phone_verified OR public.profiles.phone_verified,
         preferred_language = COALESCE(EXCLUDED.preferred_language, public.profiles.preferred_language),
         department_id = COALESCE(EXCLUDED.department_id, public.profiles.department_id),
         district = COALESCE(EXCLUDED.district, public.profiles.district),
         ward_number = COALESCE(EXCLUDED.ward_number, public.profiles.ward_number)
       RETURNING *`,
      [
        input.externalUid, input.role || 'CITIZEN', input.fullName, input.email ?? null,
        input.phone ?? null, Boolean(input.emailVerified), Boolean(input.phoneVerified),
        input.preferredLanguage || 'en', input.departmentId ?? null, input.district ?? null,
        input.wardNumber ?? null,
      ]
    );
    return this.mapProfile(res.rows[0]);
  }

  async getProfileByUid(externalUid: string): Promise<UserProfile | null> {
    const res = await this.pool.query('SELECT * FROM public.profiles WHERE external_uid = $1', [externalUid]);
    return res.rows[0] ? this.mapProfile(res.rows[0]) : null;
  }

  async listProfiles(role?: UserRole): Promise<UserProfile[]> {
    const res = role
      ? await this.pool.query('SELECT * FROM public.profiles WHERE role = $1 ORDER BY created_at DESC', [role])
      : await this.pool.query('SELECT * FROM public.profiles ORDER BY created_at DESC');
    return res.rows.map((r) => this.mapProfile(r));
  }

  async updateProfileRole(externalUid: string, role: UserRole, active: boolean, departmentId?: string): Promise<UserProfile | null> {
    const res = await this.pool.query(
      `UPDATE public.profiles SET role = $2, active = $3, department_id = COALESCE($4, department_id)
       WHERE external_uid = $1 RETURNING *`,
      [externalUid, role, active, departmentId ?? null]
    );
    return res.rows[0] ? this.mapProfile(res.rows[0]) : null;
  }

  async listDepartments(): Promise<Department[]> {
    const res = await this.pool.query(`
      SELECT d.*,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.department_id = d.id) AS total_grievances,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.department_id = d.id AND g.status NOT IN ('Resolved','Rejected')) AS pending_count,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.department_id = d.id AND g.status = 'Resolved') AS resolved_count
      FROM public.departments d ORDER BY d.name ASC
    `);
    return res.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      nameTamil: r.name_tamil || '',
      description: r.description || '',
      headName: r.head_name || '',
      contactNumber: r.contact_number || '',
      email: r.email || '',
      slaDays: Number(r.sla_days || 3),
      iconName: r.icon_name || 'Building2',
      totalGrievances: Number(r.total_grievances || 0),
      pendingCount: Number(r.pending_count || 0),
      resolvedCount: Number(r.resolved_count || 0),
      active: Boolean(r.active),
    }));
  }

  async upsertDepartment(input: Parameters<DatabaseRepository['upsertDepartment']>[0]): Promise<Department> {
    await this.pool.query(
      `INSERT INTO public.departments (id, code, name, name_tamil, description, head_name, contact_number, email, sla_days, icon_name, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, name_tamil = EXCLUDED.name_tamil, description = EXCLUDED.description,
         head_name = EXCLUDED.head_name, contact_number = EXCLUDED.contact_number, email = EXCLUDED.email,
         sla_days = EXCLUDED.sla_days, icon_name = EXCLUDED.icon_name, active = EXCLUDED.active`,
      [
        input.id, input.code, input.name, input.nameTamil || '', input.description || '',
        input.headName || '', input.contactNumber || '', input.email || '',
        input.slaDays ?? 3, input.iconName || 'Building2', input.active !== false,
      ]
    );
    const list = await this.listDepartments();
    return list.find((d) => d.id === input.id)!;
  }

  private mapOfficer(r: Record<string, any>): Officer {
    return {
      id: r.id,
      profileId: r.profile_id ?? undefined,
      externalUid: r.external_uid ?? undefined,
      employeeCode: r.employee_code,
      name: r.name,
      nameTamil: r.name_tamil ?? undefined,
      departmentId: r.department_id,
      departmentName: r.department_name || '',
      designation: r.designation,
      phone: r.phone || '',
      email: r.email || '',
      zone: r.zone || 'General',
      district: r.district ?? undefined,
      activeCount: Number(r.active_count || 0),
      resolvedCount: Number(r.resolved_count || 0),
      maxActiveLoad: Number(r.max_active_load || 25),
      avatar: '/avatar-placeholder.svg',
      active: Boolean(r.active),
    };
  }

  async listOfficers(departmentId?: string): Promise<Officer[]> {
    const res = await this.pool.query(
      `SELECT o.*, d.name AS department_name,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.assigned_officer_id = o.id AND g.status NOT IN ('Resolved','Rejected')) AS active_count,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.assigned_officer_id = o.id AND g.status = 'Resolved') AS resolved_count
       FROM public.officers o JOIN public.departments d ON d.id = o.department_id
       ${departmentId ? 'WHERE o.department_id = $1' : ''}
       ORDER BY o.name ASC`,
      departmentId ? [departmentId] : []
    );
    return res.rows.map((r) => this.mapOfficer(r));
  }

  async getOfficerById(id: string): Promise<Officer | null> {
    const res = await this.pool.query(
      `SELECT o.*, d.name AS department_name,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.assigned_officer_id = o.id AND g.status NOT IN ('Resolved','Rejected')) AS active_count,
        (SELECT COUNT(*)::int FROM public.grievances g WHERE g.assigned_officer_id = o.id AND g.status = 'Resolved') AS resolved_count
       FROM public.officers o JOIN public.departments d ON d.id = o.department_id WHERE o.id = $1`,
      [id]
    );
    return res.rows[0] ? this.mapOfficer(res.rows[0]) : null;
  }

  async createOfficer(input: Parameters<DatabaseRepository['createOfficer']>[0]): Promise<Officer> {
    const res = await this.pool.query(
      `INSERT INTO public.officers (external_uid, employee_code, name, name_tamil, department_id, designation, zone, district, phone, email, max_active_load)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        input.externalUid ?? null, input.employeeCode, input.name, input.nameTamil || '',
        input.departmentId, input.designation, input.zone || 'General', input.district || '',
        input.phone || '', input.email || '', input.maxActiveLoad ?? 25,
      ]
    );
    return (await this.getOfficerById(res.rows[0].id))!;
  }

  private async hydrateGrievance(r: Record<string, any>): Promise<Grievance> {
    const [histRes, fbRes] = await Promise.all([
      this.pool.query('SELECT * FROM public.grievance_status_history WHERE grievance_id = $1 ORDER BY created_at ASC', [r.id]),
      this.pool.query('SELECT * FROM public.feedback WHERE grievance_id = $1', [r.id]),
    ]);
    const statusHistory: StatusHistoryItem[] = histRes.rows.map((h) => ({
      status: h.status,
      timestamp: new Date(h.created_at).toISOString(),
      updatedBy: h.updated_by_name,
      role: h.role,
      remarks: h.remarks || '',
      evidenceUrl: h.evidence_url ?? undefined,
    }));
    const fb = fbRes.rows[0];
    return {
      id: r.track_id,
      dbId: r.id,
      trackId: r.track_id,
      citizenId: r.citizen_uid,
      verificationMethod: r.verification_method,
      citizenName: r.citizen_name,
      citizenPhone: r.citizen_phone || '',
      citizenEmail: r.citizen_email || undefined,
      language: r.language,
      originalTranscript: r.original_transcript,
      summaryEn: r.summary_en,
      summaryTa: r.summary_ta || '',
      category: r.category,
      departmentId: r.department_id,
      departmentName: r.department_name,
      priority: r.priority,
      priorityReason: r.priority_reason || '',
      confidenceScore: Number(r.confidence_score ?? 0.5),
      location: {
        address: r.address,
        landmark: r.landmark || undefined,
        district: r.district,
        constituency: r.constituency || undefined,
        wardNumber: r.ward_number || undefined,
        pincode: r.pincode || undefined,
        lat: r.lat !== null && r.lat !== undefined ? Number(r.lat) : undefined,
        lng: r.lng !== null && r.lng !== undefined ? Number(r.lng) : undefined,
      },
      locationConsent: Boolean(r.location_consent),
      attachments: [],
      entities: r.entities || {},
      status: r.status,
      assignedOfficerId: r.assigned_officer_id ?? undefined,
      assignedOfficerName: r.assigned_officer_name ?? undefined,
      assignedOfficerPhone: r.assigned_officer_phone ?? undefined,
      assignedAt: r.assigned_at ? new Date(r.assigned_at).toISOString() : undefined,
      targetResolutionDate: new Date(r.target_resolution_date).toISOString(),
      estimatedDays: Number(r.estimated_days ?? 3),
      escalated: Boolean(r.escalated),
      escalatedAt: r.escalated_at ? new Date(r.escalated_at).toISOString() : undefined,
      escalationReason: r.escalation_reason ?? undefined,
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : undefined,
      resolutionRemarks: r.resolution_remarks ?? undefined,
      resolutionRemarksTa: r.resolution_remarks_ta ?? undefined,
      resolutionEvidenceUrl: r.resolution_evidence_url ?? undefined,
      resolutionVerifiedByCitizen: r.resolution_verified_by_citizen ?? undefined,
      feedback: fb ? {
        rating: Number(fb.rating),
        comment: fb.comment || '',
        isResolvedSatisfied: Boolean(fb.is_resolved_satisfied),
        submittedAt: new Date(fb.created_at).toISOString(),
      } : undefined,
      statusHistory,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
      isDuplicateOf: r.is_duplicate_of ?? undefined,
    };
  }

  async createGrievance(input: CreateGrievanceInput): Promise<Grievance> {
    const res = await this.pool.query(
      `INSERT INTO public.grievances (
        track_id, citizen_uid, verification_method, citizen_name, citizen_phone, citizen_email,
        language, original_transcript, summary_en, summary_ta, category, department_id, department_name,
        priority, priority_reason, confidence_score, address, landmark, district, constituency,
        ward_number, pincode, lat, lng, location_consent, entities, status, estimated_days, target_resolution_date
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,'Submitted',$27,$28)
      RETURNING id`,
      [
        input.trackId, input.citizenUid, input.verificationMethod, input.citizenName,
        input.citizenPhone || '', input.citizenEmail || '', input.language,
        input.originalTranscript, input.summaryEn, input.summaryTa || '', input.category,
        input.departmentId, input.departmentName, input.priority, input.priorityReason,
        input.confidenceScore, input.location.address, input.location.landmark || '',
        input.location.district, input.location.constituency || '', input.location.wardNumber || '',
        input.location.pincode || '', input.location.lat ?? null, input.location.lng ?? null,
        Boolean(input.locationConsent), JSON.stringify(input.entities || {}),
        input.estimatedDays, input.targetResolutionDate,
      ]
    );
    const grievanceDbId = res.rows[0].id;
    await this.pool.query(
      `INSERT INTO public.grievance_status_history (grievance_id, status, updated_by_uid, updated_by_name, role, remarks)
       VALUES ($1,'Submitted',$2,$3,'CITIZEN','Complaint registered successfully.')`,
      [grievanceDbId, input.citizenUid, input.citizenName]
    );
    return (await this.getGrievanceByTrackOrId(input.trackId))!;
  }

  async getGrievanceByTrackOrId(idOrTrackId: string): Promise<Grievance | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrTrackId);
    const res = isUuid
      ? await this.pool.query('SELECT * FROM public.grievances WHERE id = $1 OR track_id = $2', [idOrTrackId, idOrTrackId])
      : await this.pool.query('SELECT * FROM public.grievances WHERE track_id = $1', [idOrTrackId]);
    return res.rows[0] ? this.hydrateGrievance(res.rows[0]) : null;
  }

  async listGrievances(filters?: GrievanceFilters): Promise<Grievance[]> {
    const clauses: string[] = [];
    const args: unknown[] = [];
    const push = (expr: string, val: unknown) => {
      args.push(val);
      clauses.push(expr.replace('?', `$${args.length}`));
    };
    if (filters?.category) push('category = ?', filters.category);
    if (filters?.status) push('status = ?', filters.status);
    if (filters?.priority) push('priority = ?', filters.priority);
    if (filters?.departmentId) push('department_id = ?', filters.departmentId);
    if (filters?.district) push('LOWER(district) = LOWER(?)', filters.district);
    if (filters?.citizenUid) push('citizen_uid = ?', filters.citizenUid);
    if (filters?.assignedOfficerId) push('assigned_officer_id = ?', filters.assignedOfficerId);
    if (filters?.search) {
      const q = `%${filters.search.toLowerCase()}%`;
      args.push(q);
      const p = `$${args.length}`;
      clauses.push(`(LOWER(track_id) LIKE ${p} OR LOWER(citizen_name) LIKE ${p} OR LOWER(summary_en) LIKE ${p} OR LOWER(address) LIKE ${p} OR LOWER(district) LIKE ${p})`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    args.push(Math.max(1, Math.min(filters?.limit ?? 500, 1000)));
    const limIdx = `$${args.length}`;
    args.push(Math.max(0, filters?.offset ?? 0));
    const offIdx = `$${args.length}`;
    const res = await this.pool.query(`SELECT * FROM public.grievances ${where} ORDER BY created_at DESC LIMIT ${limIdx} OFFSET ${offIdx}`, args);
    return Promise.all(res.rows.map((r) => this.hydrateGrievance(r)));
  }

  async updateGrievanceStatus(input: Parameters<DatabaseRepository['updateGrievanceStatus']>[0]): Promise<Grievance | null> {
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing?.dbId) return null;
    const isResolved = input.status === 'Resolved';
    await this.pool.query(
      `UPDATE public.grievances SET
        status = $2,
        resolved_at = CASE WHEN $3 THEN NOW() ELSE resolved_at END,
        resolution_remarks = CASE WHEN $3 THEN $4 ELSE resolution_remarks END,
        resolution_remarks_ta = CASE WHEN $3 THEN COALESCE($5, resolution_remarks_ta) ELSE resolution_remarks_ta END,
        resolution_evidence_url = CASE WHEN $3 THEN COALESCE($6, resolution_evidence_url) ELSE resolution_evidence_url END
       WHERE id = $1`,
      [existing.dbId, input.status, isResolved, input.remarks, input.remarksTa ?? null, input.evidenceUrl ?? null]
    );
    await this.pool.query(
      `INSERT INTO public.grievance_status_history (grievance_id, status, updated_by_uid, updated_by_name, role, remarks, evidence_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [existing.dbId, input.status, input.updatedByUid, input.updatedByName, input.role, input.remarks, input.evidenceUrl ?? null]
    );
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async assignOfficer(input: Parameters<DatabaseRepository['assignOfficer']>[0]): Promise<Grievance | null> {
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    const officer = await this.getOfficerById(input.officerId);
    if (!existing?.dbId || !officer) return null;
    const label = `${officer.name} (${officer.designation})`;
    await this.pool.query(
      `UPDATE public.grievances SET status = 'Assigned', assigned_officer_id = $2, assigned_officer_name = $3, assigned_officer_phone = $4, assigned_at = NOW() WHERE id = $1`,
      [existing.dbId, officer.id, label, officer.phone]
    );
    await this.pool.query(
      `INSERT INTO public.grievance_status_history (grievance_id, status, updated_by_uid, updated_by_name, role, remarks)
       VALUES ($1,'Assigned',$2,$3,$4,$5)`,
      [existing.dbId, input.updatedByUid, input.updatedByName, input.role, `Assigned to ${label}`]
    );
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async escalateGrievance(input: Parameters<DatabaseRepository['escalateGrievance']>[0]): Promise<Grievance | null> {
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing?.dbId) return null;
    await this.pool.query(
      `UPDATE public.grievances SET escalated = TRUE, escalated_at = NOW(), escalation_reason = $2, priority = 'Critical' WHERE id = $1`,
      [existing.dbId, input.reason]
    );
    await this.pool.query(
      `INSERT INTO public.grievance_status_history (grievance_id, status, updated_by_uid, updated_by_name, role, remarks)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [existing.dbId, existing.status, input.updatedByUid, input.updatedByName, input.role, `Escalated: ${input.reason}`]
    );
    return this.getGrievanceByTrackOrId(existing.dbId);
  }

  async submitFeedback(input: Parameters<DatabaseRepository['submitFeedback']>[0]): Promise<Grievance | null> {
    const existing = await this.getGrievanceByTrackOrId(input.idOrTrackId);
    if (!existing?.dbId) return null;
    await this.pool.query(
      `INSERT INTO public.feedback (grievance_id, citizen_uid, rating, comment, is_resolved_satisfied)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (grievance_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, is_resolved_satisfied = EXCLUDED.is_resolved_satisfied`,
      [existing.dbId, input.citizenUid, input.rating, input.comment, input.isResolvedSatisfied]
    );
    await this.pool.query('UPDATE public.grievances SET resolution_verified_by_citizen = $2 WHERE id = $1', [existing.dbId, input.isResolvedSatisfied]);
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
    const res = await this.pool.query(
      `INSERT INTO public.grievance_evidence (grievance_id, evidence_stage, file_name, mime_type, file_size_bytes, storage_bucket, storage_path, sha256_hash, uploaded_by_uid, uploaded_by_role)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, created_at`,
      [
        input.grievanceId, input.evidenceStage, input.fileName, input.mimeType, input.fileSizeBytes,
        input.storageBucket, input.storagePath, input.sha256Hash ?? null, input.uploadedByUid, input.uploadedByRole,
      ]
    );
    return { ...input, id: res.rows[0].id, createdAt: new Date(res.rows[0].created_at).toISOString() };
  }

  async listEvidenceByGrievance(grievanceDbId: string): Promise<EvidenceRecord[]> {
    const res = await this.pool.query('SELECT * FROM public.grievance_evidence WHERE grievance_id = $1 ORDER BY created_at DESC', [grievanceDbId]);
    return res.rows.map((r) => ({
      id: r.id, grievanceId: r.grievance_id, evidenceStage: r.evidence_stage, fileName: r.file_name,
      mimeType: r.mime_type, fileSizeBytes: Number(r.file_size_bytes), storageBucket: r.storage_bucket,
      storagePath: r.storage_path, sha256Hash: r.sha256_hash ?? undefined, uploadedByUid: r.uploaded_by_uid,
      uploadedByRole: r.uploaded_by_role, createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createNotification(input: Parameters<DatabaseRepository['createNotification']>[0]): Promise<NotificationItem> {
    const res = await this.pool.query(
      `INSERT INTO public.notifications (recipient_uid, grievance_id, track_id, title, title_ta, message, message_ta, type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, created_at`,
      [input.recipientUid, input.grievanceDbId ?? null, input.trackId ?? null, input.title, input.titleTa || '', input.message, input.messageTa || '', input.type]
    );
    return {
      id: res.rows[0].id, recipientUid: input.recipientUid, grievanceId: input.trackId || input.grievanceDbId || '',
      trackId: input.trackId, title: input.title, titleTa: input.titleTa || '', message: input.message,
      messageTa: input.messageTa || '', type: input.type, read: false, createdAt: new Date(res.rows[0].created_at).toISOString(),
    };
  }

  async listNotifications(recipientUid: string, limit = 50): Promise<NotificationItem[]> {
    const res = await this.pool.query('SELECT * FROM public.notifications WHERE recipient_uid = $1 ORDER BY created_at DESC LIMIT $2', [recipientUid, limit]);
    return res.rows.map((r) => ({
      id: r.id, recipientUid: r.recipient_uid, grievanceId: r.track_id || r.grievance_id || '', trackId: r.track_id ?? undefined,
      title: r.title, titleTa: r.title_ta || '', message: r.message, messageTa: r.message_ta || '',
      type: r.type, read: Boolean(r.is_read), createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async markNotificationRead(id: string, recipientUid: string): Promise<boolean> {
    const res = await this.pool.query('UPDATE public.notifications SET is_read = TRUE WHERE id = $1 AND recipient_uid = $2', [id, recipientUid]);
    return (res.rowCount ?? 0) > 0;
  }

  async saveDuplicateCandidate(input: Omit<DuplicateCandidateRecord, 'id' | 'createdAt' | 'reviewedAt'>): Promise<DuplicateCandidateRecord> {
    const res = await this.pool.query(
      `INSERT INTO public.duplicate_candidates (source_grievance_id, matched_grievance_id, text_similarity, geo_distance_km, category_match, combined_score, explanation, review_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (source_grievance_id, matched_grievance_id) DO UPDATE SET
         text_similarity = EXCLUDED.text_similarity, geo_distance_km = EXCLUDED.geo_distance_km,
         category_match = EXCLUDED.category_match, combined_score = EXCLUDED.combined_score, explanation = EXCLUDED.explanation
       RETURNING *`,
      [input.sourceGrievanceId, input.matchedGrievanceId, input.textSimilarity, input.geoDistanceKm ?? null, input.categoryMatch, input.combinedScore, input.explanation, input.reviewStatus || 'pending']
    );
    const r = res.rows[0];
    return {
      id: r.id, sourceGrievanceId: r.source_grievance_id, matchedGrievanceId: r.matched_grievance_id,
      textSimilarity: Number(r.text_similarity), geoDistanceKm: r.geo_distance_km !== null ? Number(r.geo_distance_km) : null,
      categoryMatch: Boolean(r.category_match), combinedScore: Number(r.combined_score), explanation: r.explanation,
      reviewStatus: r.review_status, reviewedByUid: r.reviewed_by_uid ?? undefined,
      reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async listDuplicateCandidates(status?: string): Promise<DuplicateCandidateRecord[]> {
    const res = await this.pool.query(
      `SELECT dc.*, gs.track_id AS source_track_id, gm.track_id AS matched_track_id
       FROM public.duplicate_candidates dc
       LEFT JOIN public.grievances gs ON gs.id = dc.source_grievance_id
       LEFT JOIN public.grievances gm ON gm.id = dc.matched_grievance_id
       ${status ? 'WHERE dc.review_status = $1' : ''} ORDER BY dc.combined_score DESC LIMIT 200`,
      status ? [status] : []
    );
    return res.rows.map((r) => ({
      id: r.id, sourceGrievanceId: r.source_grievance_id, matchedGrievanceId: r.matched_grievance_id,
      sourceTrackId: r.source_track_id ?? undefined, matchedTrackId: r.matched_track_id ?? undefined,
      textSimilarity: Number(r.text_similarity), geoDistanceKm: r.geo_distance_km !== null ? Number(r.geo_distance_km) : null,
      categoryMatch: Boolean(r.category_match), combinedScore: Number(r.combined_score), explanation: r.explanation,
      reviewStatus: r.review_status, reviewedByUid: r.reviewed_by_uid ?? undefined,
      reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async reviewDuplicateCandidate(id: string, status: 'confirmed_duplicate' | 'dismissed', reviewerUid: string): Promise<DuplicateCandidateRecord | null> {
    const res = await this.pool.query(
      'UPDATE public.duplicate_candidates SET review_status = $2, reviewed_by_uid = $3, reviewed_at = NOW() WHERE id = $1 RETURNING id',
      [id, status, reviewerUid]
    );
    if (!res.rowCount) return null;
    const list = await this.listDuplicateCandidates();
    return list.find((i) => i.id === id) || null;
  }

  async replaceHotspots(hotspots: Array<Omit<CivicHotspot, 'id' | 'computedAt'>>): Promise<CivicHotspot[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM public.civic_hotspots');
      const created: CivicHotspot[] = [];
      for (const h of hotspots) {
        const res = await client.query(
          `INSERT INTO public.civic_hotspots (cluster_label, district, ward_number, category, center_lat, center_lng, radius_km, complaint_count, critical_count, risk_score, risk_level, explanation, preventive_recommendation, grievance_ids)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, computed_at`,
          [h.clusterLabel, h.district, h.wardNumber || '', h.category, h.centerLat, h.centerLng, h.radiusKm, h.complaintCount, h.criticalCount, h.riskScore, h.riskLevel, h.explanation, h.preventiveRecommendation, JSON.stringify(h.grievanceIds || [])]
        );
        created.push({ ...h, id: res.rows[0].id, computedAt: new Date(res.rows[0].computed_at).toISOString() });
      }
      await client.query('COMMIT');
      return created;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async listHotspots(district?: string): Promise<CivicHotspot[]> {
    const res = district
      ? await this.pool.query('SELECT * FROM public.civic_hotspots WHERE LOWER(district) = LOWER($1) ORDER BY risk_score DESC', [district])
      : await this.pool.query('SELECT * FROM public.civic_hotspots ORDER BY risk_score DESC');
    return res.rows.map((r) => ({
      id: r.id, clusterLabel: r.cluster_label, district: r.district, wardNumber: r.ward_number || '',
      category: r.category, centerLat: Number(r.center_lat), centerLng: Number(r.center_lng),
      radiusKm: Number(r.radius_km), complaintCount: Number(r.complaint_count), criticalCount: Number(r.critical_count),
      riskScore: Number(r.risk_score), riskLevel: r.risk_level, explanation: r.explanation || '',
      preventiveRecommendation: r.preventive_recommendation || '', grievanceIds: r.grievance_ids || [],
      computedAt: new Date(r.computed_at).toISOString(),
    }));
  }

  async savePredictions(predictions: Array<Omit<AIPrediction, 'id' | 'createdAt'>>): Promise<AIPrediction[]> {
    const created: AIPrediction[] = [];
    for (const p of predictions) {
      const res = await this.pool.query(
        `INSERT INTO public.ai_predictions (scope_type, scope_value, horizon_days, forecast_date, predicted_volume, baseline_volume, lower_bound, upper_bound, risk_score, model_name, is_experimental, caveat)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, created_at`,
        [p.scopeType, p.scopeValue, p.horizonDays, p.forecastDate, p.predictedVolume, p.baselineVolume, p.lowerBound ?? null, p.upperBound ?? null, p.riskScore, p.modelName, p.isExperimental, p.caveat]
      );
      created.push({ ...p, id: res.rows[0].id, createdAt: new Date(res.rows[0].created_at).toISOString() });
    }
    return created;
  }

  async listPredictions(scopeType?: string, scopeValue?: string): Promise<AIPrediction[]> {
    const clauses: string[] = [];
    const args: unknown[] = [];
    if (scopeType) { args.push(scopeType); clauses.push(`scope_type = $${args.length}`); }
    if (scopeValue) { args.push(scopeValue); clauses.push(`LOWER(scope_value) = LOWER($${args.length})`); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await this.pool.query(`SELECT * FROM public.ai_predictions ${where} ORDER BY forecast_date ASC LIMIT 200`, args);
    return res.rows.map((r) => ({
      id: r.id, scopeType: r.scope_type, scopeValue: r.scope_value, horizonDays: Number(r.horizon_days),
      forecastDate: new Date(r.forecast_date).toISOString().slice(0, 10), predictedVolume: Number(r.predicted_volume),
      baselineVolume: Number(r.baseline_volume), lowerBound: r.lower_bound !== null ? Number(r.lower_bound) : null,
      upperBound: r.upper_bound !== null ? Number(r.upper_bound) : null, riskScore: Number(r.risk_score),
      modelName: r.model_name, isExperimental: Boolean(r.is_experimental), caveat: r.caveat,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async createRecommendation(input: Parameters<DatabaseRepository['createRecommendation']>[0]): Promise<AIRecommendation> {
    const res = await this.pool.query(
      `INSERT INTO public.ai_recommendations (grievance_id, recommendation_type, title, rationale, suggested_payload, confidence)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [input.grievanceDbId ?? null, input.recommendationType, input.title, input.rationale, JSON.stringify(input.suggestedPayload || {}), input.confidence]
    );
    const r = res.rows[0];
    return {
      id: r.id, grievanceId: r.grievance_id, recommendationType: r.recommendation_type, title: r.title,
      rationale: r.rationale, suggestedPayload: r.suggested_payload || {}, confidence: Number(r.confidence),
      status: r.status, createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async listRecommendations(status?: string): Promise<AIRecommendation[]> {
    const res = status
      ? await this.pool.query('SELECT * FROM public.ai_recommendations WHERE status = $1 ORDER BY created_at DESC LIMIT 200', [status])
      : await this.pool.query('SELECT * FROM public.ai_recommendations ORDER BY created_at DESC LIMIT 200');
    return res.rows.map((r) => ({
      id: r.id, grievanceId: r.grievance_id, recommendationType: r.recommendation_type, title: r.title,
      rationale: r.rationale, suggestedPayload: r.suggested_payload || {}, confidence: Number(r.confidence),
      status: r.status, reviewedByUid: r.reviewed_by_uid, reviewedByRole: r.reviewed_by_role,
      reviewNotes: r.review_notes, reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async reviewRecommendation(input: Parameters<DatabaseRepository['reviewRecommendation']>[0]): Promise<AIRecommendation | null> {
    const res = await this.pool.query(
      `UPDATE public.ai_recommendations SET status = $2, reviewed_by_uid = $3, reviewed_by_role = $4, review_notes = $5, reviewed_at = NOW()
       WHERE id = $1 RETURNING *`,
      [input.id, input.status, input.reviewerUid, input.reviewerRole, input.notes ?? null]
    );
    if (!res.rows[0]) return null;
    const r = res.rows[0];
    return {
      id: r.id, grievanceId: r.grievance_id, recommendationType: r.recommendation_type, title: r.title,
      rationale: r.rationale, suggestedPayload: r.suggested_payload || {}, confidence: Number(r.confidence),
      status: r.status, reviewedByUid: r.reviewed_by_uid, reviewedByRole: r.reviewed_by_role,
      reviewNotes: r.review_notes, reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async saveEvidenceResult(input: Omit<AIEvidenceResult, 'id' | 'createdAt' | 'reviewedAt'>): Promise<AIEvidenceResult> {
    const res = await this.pool.query(
      `INSERT INTO public.ai_evidence_results (evidence_id, grievance_id, detector_engine, image_valid, blur_score, detections, comparison_score, mismatch_alert, mismatch_reason, requires_human_review, human_review_status, disclaimer)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,'pending',$10) RETURNING id, created_at`,
      [input.evidenceId ?? null, input.grievanceId, input.detectorEngine, input.imageValid, input.blurScore ?? null, JSON.stringify(input.detections || []), input.comparisonScore ?? null, input.mismatchAlert, input.mismatchReason ?? null, input.disclaimer]
    );
    return { ...input, id: res.rows[0].id, requiresHumanReview: true, humanReviewStatus: 'pending', createdAt: new Date(res.rows[0].created_at).toISOString() };
  }

  async listEvidenceResults(grievanceDbId?: string): Promise<AIEvidenceResult[]> {
    const res = grievanceDbId
      ? await this.pool.query('SELECT * FROM public.ai_evidence_results WHERE grievance_id = $1 ORDER BY created_at DESC', [grievanceDbId])
      : await this.pool.query('SELECT * FROM public.ai_evidence_results ORDER BY created_at DESC LIMIT 200');
    return res.rows.map((r) => ({
      id: r.id, evidenceId: r.evidence_id, grievanceId: r.grievance_id, detectorEngine: r.detector_engine,
      imageValid: Boolean(r.image_valid), blurScore: r.blur_score !== null ? Number(r.blur_score) : null,
      detections: r.detections || [], comparisonScore: r.comparison_score !== null ? Number(r.comparison_score) : null,
      mismatchAlert: Boolean(r.mismatch_alert), mismatchReason: r.mismatch_reason,
      requiresHumanReview: Boolean(r.requires_human_review), humanReviewStatus: r.human_review_status,
      reviewedByUid: r.reviewed_by_uid, reviewNotes: r.review_notes,
      reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : null,
      disclaimer: r.disclaimer, createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async reviewEvidenceResult(input: Parameters<DatabaseRepository['reviewEvidenceResult']>[0]): Promise<AIEvidenceResult | null> {
    const res = await this.pool.query(
      'UPDATE public.ai_evidence_results SET human_review_status = $2, reviewed_by_uid = $3, review_notes = $4, reviewed_at = NOW() WHERE id = $1 RETURNING id',
      [input.id, input.status, input.reviewerUid, input.notes ?? null]
    );
    if (!res.rowCount) return null;
    const list = await this.listEvidenceResults();
    return list.find((r) => r.id === input.id) || null;
  }

  async saveModelRun(input: Omit<AIModelRun, 'id' | 'createdAt'>): Promise<AIModelRun> {
    const res = await this.pool.query(
      `INSERT INTO public.ai_model_runs (model_name, model_version, task_type, dataset_version, train_size, test_size, metrics, baseline_metrics, is_experimental, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, created_at`,
      [input.modelName, input.modelVersion, input.taskType, input.datasetVersion, input.trainSize, input.testSize, JSON.stringify(input.metrics || {}), JSON.stringify(input.baselineMetrics || {}), input.isExperimental, input.notes || '']
    );
    return { ...input, id: res.rows[0].id, createdAt: new Date(res.rows[0].created_at).toISOString() };
  }

  async listModelRuns(limit = 50): Promise<AIModelRun[]> {
    const res = await this.pool.query('SELECT * FROM public.ai_model_runs ORDER BY created_at DESC LIMIT $1', [limit]);
    return res.rows.map((r) => ({
      id: r.id, modelName: r.model_name, modelVersion: r.model_version, taskType: r.task_type,
      datasetVersion: r.dataset_version, trainSize: Number(r.train_size), testSize: Number(r.test_size),
      metrics: r.metrics || {}, baselineMetrics: r.baseline_metrics || {},
      isExperimental: Boolean(r.is_experimental), notes: r.notes || '', createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async addAuditLog(input: Parameters<DatabaseRepository['addAuditLog']>[0]): Promise<AuditLog> {
    const res = await this.pool.query(
      `INSERT INTO public.audit_logs (user_uid, user_name, user_role, action, entity_type, entity_id, grievance_id, details, metadata, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, created_at`,
      [input.userUid, input.userName, input.userRole, input.action, input.entityType || 'grievance', input.entityId ?? null, input.grievanceDbId ?? null, input.details.slice(0, 2000), JSON.stringify(input.metadata || {}), input.ipAddress ?? null]
    );
    return {
      id: res.rows[0].id, timestamp: new Date(res.rows[0].created_at).toISOString(),
      userId: input.userUid, userName: input.userName, userRole: input.userRole, action: input.action,
      entityType: input.entityType || 'grievance', entityId: input.entityId,
      details: input.details.slice(0, 2000), grievanceId: input.grievanceDbId, metadata: input.metadata,
    };
  }

  async listAuditLogs(limit = 200): Promise<AuditLog[]> {
    const res = await this.pool.query('SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT $1', [Math.min(limit, 500)]);
    return res.rows.map((r) => ({
      id: r.id, timestamp: new Date(r.created_at).toISOString(), userId: r.user_uid, userName: r.user_name,
      userRole: r.user_role, action: r.action, entityType: r.entity_type, entityId: r.entity_id ?? undefined,
      details: r.details || '', grievanceId: r.grievance_id ?? undefined, metadata: r.metadata || {},
    }));
  }

  async getConfig(key: string): Promise<Record<string, unknown> | null> {
    const res = await this.pool.query('SELECT value FROM public.platform_config WHERE key = $1', [key]);
    return res.rows[0]?.value ?? null;
  }

  async listConfig(): Promise<Record<string, unknown>> {
    const res = await this.pool.query('SELECT key, value FROM public.platform_config');
    const out: Record<string, unknown> = {};
    for (const r of res.rows) out[r.key] = r.value;
    return out;
  }

  async setConfig(key: string, value: Record<string, unknown>, updatedByUid: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO public.platform_config (key, value, updated_by_uid) VALUES ($1,$2,$3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by_uid = EXCLUDED.updated_by_uid, updated_at = NOW()`,
      [key, JSON.stringify(value), updatedByUid]
    );
  }
}
