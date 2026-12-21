import { Router } from 'express';
import { z } from 'zod';
import {
  ALLOWED_STATUS_TRANSITIONS,
  computeTargetResolutionDate,
  csvSafeCell,
  generateTrackId,
  getDepartmentForCategory,
  getSlaDays,
  VALID_CATEGORIES,
  VALID_PRIORITIES,
  VALID_STATUSES,
} from '../civicFeatures';
import { getDb } from '../db';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth';
import { detectDuplicatesAI } from '../aiClient';

export const grievancesRouter = Router();

const createGrievanceSchema = z.object({
  citizenName: z.string().trim().min(1).max(120),
  citizenPhone: z.string().trim().max(30).optional().default(''),
  citizenEmail: z.string().trim().email().or(z.literal('')).optional().default(''),
  language: z.enum(['Tamil', 'English', 'Tanglish', 'Other']).default('English'),
  originalTranscript: z.string().trim().min(5).max(10000),
  summaryEn: z.string().trim().min(1).max(2000).optional(),
  summaryTa: z.string().trim().max(2000).optional().default(''),
  category: z.enum(VALID_CATEGORIES as [string, ...string[]]),
  departmentId: z.string().trim().max(120).optional(),
  departmentName: z.string().trim().max(200).optional(),
  priority: z.enum(VALID_PRIORITIES as [string, ...string[]]).optional().default('Medium'),
  priorityReason: z.string().trim().max(1000).optional().default('Submitted by citizen; pending review.'),
  confidenceScore: z.number().min(0).max(1).optional().default(0.5),
  estimatedDays: z.number().int().min(0).max(365).optional(),
  location: z.object({
    address: z.string().trim().min(1).max(500),
    landmark: z.string().trim().max(200).optional(),
    district: z.string().trim().min(1).max(100),
    constituency: z.string().trim().max(120).optional(),
    wardNumber: z.string().trim().max(50).optional(),
    pincode: z.string().trim().max(12).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
  locationConsent: z.boolean().optional().default(false),
  attachments: z
    .array(
      z.object({
        id: z.string().max(80),
        url: z.string().max(600_000),
        name: z.string().max(180),
        type: z.enum(['image', 'audio', 'document']),
        uploadedAt: z.string().max(40),
      })
    )
    .max(3)
    .optional()
    .default([]),
  entities: z
    .object({
      duration: z.string().max(200).optional(),
      affectedCount: z.string().max(100).optional(),
      equipment: z.string().max(200).optional(),
      urgencyMarkers: z.array(z.string().max(100)).max(10).optional(),
    })
    .optional()
    .default({}),
});

const statusUpdateSchema = z.object({
  status: z.enum(VALID_STATUSES as [string, ...string[]]),
  remarks: z.string().trim().min(1).max(2000),
  remarksTa: z.string().trim().max(2000).optional(),
  evidenceUrl: z.string().trim().max(600_000).optional(),
});

const assignSchema = z.object({
  officerId: z.string().trim().min(1).max(100),
});

const escalateSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
});

const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
  isResolvedSatisfied: z.boolean(),
});

// List grievances (Citizen sees own; Officer sees department/assigned; Admin/SuperAdmin sees all)
grievancesRouter.get('/', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const db = getDb();
    const user = req.user!;
    const filters: Record<string, any> = {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      district: typeof req.query.district === 'string' ? req.query.district : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 200,
      offset: req.query.offset ? Number(req.query.offset) : 0,
    };

    if (user.role === 'CITIZEN') {
      filters.citizenUid = user.uid;
    } else if (user.role === 'OFFICER') {
      if (user.departmentId) filters.departmentId = user.departmentId;
      else filters.assignedOfficerId = typeof req.query.officerId === 'string' ? req.query.officerId : undefined;
    } else if (typeof req.query.departmentId === 'string') {
      filters.departmentId = req.query.departmentId;
    }

    const list = await db.listGrievances(filters);
    return res.json({ grievances: list, total: list.length });
  } catch (err) {
    console.error('[grievances:list]', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Unable to load grievances.' });
  }
});

// CSV Export (Admin+) with formula-injection neutralization
grievancesRouter.get('/export/csv', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  try {
    const list = await getDb().listGrievances({ limit: 1000 });
    const header = [
      'Track ID', 'Date', 'Category', 'Department', 'Priority', 'Status',
      'District', 'Ward', 'Summary', 'Assigned Officer', 'Escalated', 'Target Date',
    ].map(csvSafeCell).join(',');
    const rows = list.map((g) =>
      [
        g.trackId, g.createdAt, g.category, g.departmentName, g.priority, g.status,
        g.location.district, g.location.wardNumber || '', g.summaryEn,
        g.assignedOfficerName || '', g.escalated ? 'Yes' : 'No', g.targetResolutionDate,
      ].map(csvSafeCell).join(',')
    );
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'EXPORT_CSV',
      entityType: 'grievance',
      details: `Exported ${list.length} grievance records to CSV.`,
      ipAddress: req.ip,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="theervu-grievances.csv"');
    return res.send([header, ...rows].join('\n'));
  } catch {
    return res.status(500).json({ error: 'Failed to export CSV.' });
  }
});

// Get single grievance (owner, assigned/dept officer, or admin+)
grievancesRouter.get('/:id', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const g = await getDb().getGrievanceByTrackOrId(req.params.id);
    if (!g) return res.status(404).json({ error: 'Grievance not found.' });
    const user = req.user!;
    const allowed =
      user.role === 'ADMIN' ||
      user.role === 'SUPER_ADMIN' ||
      (user.role === 'OFFICER' && (!user.departmentId || g.departmentId === user.departmentId)) ||
      g.citizenId === user.uid;
    if (!allowed) return res.status(403).json({ error: 'You do not have access to this grievance.' });
    return res.json(g);
  } catch {
    return res.status(500).json({ error: 'Unable to retrieve grievance.' });
  }
});

// Create grievance (verified citizen or authenticated user)
grievancesRouter.post('/', authenticate, async (req: AuthenticatedRequest, res) => {
  const parsed = createGrievanceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid grievance data.', details: parsed.error.flatten() });
  }
  try {
    const user = req.user!;
    if (!user.emailVerified && !user.phoneVerified) {
      return res.status(403).json({ error: 'Verify your phone number or email before submitting a grievance.' });
    }
    const data = parsed.data;
    const dept = getDepartmentForCategory(data.category as any);
    const createdAt = new Date().toISOString();
    const estimatedDays = data.estimatedDays ?? getSlaDays(data.category as any, data.priority as any);
    const targetResolutionDate = computeTargetResolutionDate(createdAt, estimatedDays);
    const trackId = generateTrackId();

    const db = getDb();
    await db.upsertProfile({
      externalUid: user.uid,
      fullName: data.citizenName,
      email: user.email || data.citizenEmail || undefined,
      phone: user.phone || data.citizenPhone || undefined,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
    });

    const created = await db.createGrievance({
      trackId,
      citizenUid: user.uid,
      verificationMethod: user.authSource === 'dev' ? 'dev' : user.phoneVerified ? 'phone' : 'email',
      citizenName: data.citizenName,
      citizenPhone: user.phone || data.citizenPhone || '',
      citizenEmail: user.email || data.citizenEmail || '',
      language: data.language,
      originalTranscript: data.originalTranscript,
      summaryEn: data.summaryEn || data.originalTranscript.slice(0, 140),
      summaryTa: data.summaryTa || '',
      category: data.category as any,
      departmentId: dept.id,
      departmentName: dept.name,
      priority: data.priority as any,
      priorityReason: data.priorityReason,
      confidenceScore: data.confidenceScore,
      location: {
        ...data.location,
        lat: data.locationConsent ? data.location.lat : undefined,
        lng: data.locationConsent ? data.location.lng : undefined,
      },
      locationConsent: data.locationConsent,
      attachments: data.attachments,
      entities: data.entities,
      estimatedDays,
      targetResolutionDate,
    });

    await db.createNotification({
      recipientUid: user.uid,
      grievanceDbId: created.dbId,
      trackId: created.trackId,
      title: 'Grievance Registered',
      titleTa: 'புகார் பதிவு செய்யப்பட்டது',
      message: `Your grievance ${created.trackId} has been routed to ${dept.name}.`,
      messageTa: `உங்கள் புகார் ${created.trackId} பதிவு செய்யப்பட்டது.`,
      type: 'status_update',
    });

    await db.addAuditLog({
      userUid: user.uid,
      userName: user.name,
      userRole: user.role,
      action: 'CREATE_GRIEVANCE',
      entityType: 'grievance',
      entityId: created.trackId,
      grievanceDbId: created.dbId,
      details: `Created ${created.category} grievance in ${created.location.district}.`,
      ipAddress: req.ip,
    });

    // Background duplicate candidate persistence (never deletes original!)
    const active = (await db.listGrievances({ limit: 150 })).filter(
      (g) => g.dbId !== created.dbId && g.status !== 'Resolved' && g.status !== 'Rejected'
    );
    const dupCheck = await detectDuplicatesAI({
      text: `${created.summaryEn} ${created.originalTranscript}`,
      category: created.category,
      district: created.location.district,
      lat: created.location.lat,
      lng: created.location.lng,
      candidates: active,
    });
    for (const match of dupCheck.duplicates.slice(0, 3)) {
      if (created.dbId && match.id && match.id !== created.dbId) {
        await db.saveDuplicateCandidate({
          sourceGrievanceId: created.dbId,
          matchedGrievanceId: match.id,
          textSimilarity: match.textSimilarity ?? match.similarityScore,
          geoDistanceKm: match.geoDistanceKm ?? null,
          categoryMatch: Boolean(match.categoryMatch),
          combinedScore: match.similarityScore,
          explanation: match.explanation || 'Potential duplicate flagged automatically.',
          reviewStatus: 'pending',
        }).catch(() => {});
      }
    }

    return res.status(201).json(created);
  } catch (err) {
    console.error('[grievances:create]', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Unable to create grievance.' });
  }
});

// Update status (Officer+) with lifecycle transition validation
grievancesRouter.patch('/:id/status', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid status update.', details: parsed.error.flatten() });
  }
  try {
    const db = getDb();
    const existing = await db.getGrievanceByTrackOrId(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Grievance not found.' });
    const user = req.user!;
    if (user.role === 'OFFICER' && user.departmentId && existing.departmentId !== user.departmentId) {
      return res.status(403).json({ error: 'Officers may only update grievances in their assigned department.' });
    }
    const target = parsed.data.status as any;
    if (existing.status !== target && !ALLOWED_STATUS_TRANSITIONS[existing.status]?.includes(target)) {
      return res.status(409).json({
        error: `Cannot transition grievance from ${existing.status} to ${target}.`,
      });
    }

    const updated = await db.updateGrievanceStatus({
      idOrTrackId: existing.trackId,
      status: target,
      updatedByUid: user.uid,
      updatedByName: user.name,
      role: user.role,
      remarks: parsed.data.remarks,
      remarksTa: parsed.data.remarksTa,
      evidenceUrl: parsed.data.evidenceUrl,
    });

    if (updated?.citizenId) {
      await db.createNotification({
        recipientUid: updated.citizenId,
        grievanceDbId: updated.dbId,
        trackId: updated.trackId,
        title: `Status updated: ${target}`,
        titleTa: `புகார் நிலை புதுப்பிக்கப்பட்டது: ${target}`,
        message: parsed.data.remarks.slice(0, 200),
        messageTa: parsed.data.remarksTa?.slice(0, 200) || parsed.data.remarks.slice(0, 200),
        type: target === 'Resolved' ? 'resolution' : 'status_update',
      });
    }

    await db.addAuditLog({
      userUid: user.uid,
      userName: user.name,
      userRole: user.role,
      action: 'STATUS_UPDATE',
      entityType: 'grievance',
      entityId: existing.trackId,
      grievanceDbId: existing.dbId,
      details: `${existing.status} -> ${target}: ${parsed.data.remarks}`,
      ipAddress: req.ip,
    });

    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Failed to update grievance status.' });
  }
});

// Assign officer (Admin+)
grievancesRouter.patch('/:id/assign', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Officer ID is required.' });
  try {
    const db = getDb();
    const updated = await db.assignOfficer({
      idOrTrackId: req.params.id,
      officerId: parsed.data.officerId,
      updatedByUid: req.user!.uid,
      updatedByName: req.user!.name,
      role: req.user!.role,
    });
    if (!updated) return res.status(404).json({ error: 'Grievance or officer not found.' });
    if (updated.citizenId) {
      await db.createNotification({
        recipientUid: updated.citizenId,
        grievanceDbId: updated.dbId,
        trackId: updated.trackId,
        title: 'Officer Assigned',
        titleTa: 'அதிகாரி நியமிக்கப்பட்டுள்ளார்',
        message: `${updated.trackId} assigned to ${updated.assignedOfficerName}.`,
        messageTa: `${updated.trackId} புகார் அதிகாரியிடம் ஒப்படைக்கப்பட்டது.`,
        type: 'assignment',
      });
    }
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'OFFICER_ASSIGNMENT',
      entityType: 'grievance',
      entityId: updated.trackId,
      grievanceDbId: updated.dbId,
      details: `Assigned to officer ${parsed.data.officerId}.`,
      ipAddress: req.ip,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Failed to assign officer.' });
  }
});

// Escalate grievance (Admin+)
grievancesRouter.post('/:id/escalate', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = escalateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Escalation reason is required.' });
  try {
    const db = getDb();
    const updated = await db.escalateGrievance({
      idOrTrackId: req.params.id,
      reason: parsed.data.reason,
      updatedByUid: req.user!.uid,
      updatedByName: req.user!.name,
      role: req.user!.role,
    });
    if (!updated) return res.status(404).json({ error: 'Grievance not found.' });
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'ESCALATE_GRIEVANCE',
      entityType: 'grievance',
      entityId: updated.trackId,
      grievanceDbId: updated.dbId,
      details: `Escalated to Critical: ${parsed.data.reason}`,
      ipAddress: req.ip,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Failed to escalate grievance.' });
  }
});

// Submit citizen resolution feedback / verification (owner only)
grievancesRouter.post('/:id/feedback', authenticate, async (req: AuthenticatedRequest, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid feedback payload.' });
  try {
    const db = getDb();
    const existing = await db.getGrievanceByTrackOrId(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Grievance not found.' });
    if (existing.citizenId !== req.user!.uid && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only the complainant can submit feedback.' });
    }
    const updated = await db.submitFeedback({
      idOrTrackId: existing.trackId,
      citizenUid: req.user!.uid,
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      isResolvedSatisfied: parsed.data.isResolvedSatisfied,
    });
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'CITIZEN_FEEDBACK',
      entityType: 'grievance',
      entityId: existing.trackId,
      grievanceDbId: existing.dbId,
      details: `Rating ${parsed.data.rating}/5; satisfied=${parsed.data.isResolvedSatisfied}`,
      ipAddress: req.ip,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Failed to submit feedback.' });
  }
});
