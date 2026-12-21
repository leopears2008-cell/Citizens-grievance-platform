import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db';
import { authenticate, isFirebaseAdminConfigured, requireRole, type AuthenticatedRequest } from '../middleware/auth';
import { pingAiService } from '../aiClient';
import { config } from '../config';

export const adminRouter = Router();

const departmentSchema = z.object({
  id: z.string().trim().min(2).max(60),
  code: z.string().trim().min(2).max(10).toUpperCase(),
  name: z.string().trim().min(2).max(160),
  nameTamil: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  headName: z.string().trim().max(120).optional().default(''),
  contactNumber: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  slaDays: z.number().int().min(1).max(90).optional().default(3),
  iconName: z.string().trim().max(50).optional().default('Building2'),
  active: z.boolean().optional().default(true),
});

const officerSchema = z.object({
  externalUid: z.string().trim().max(128).optional(),
  employeeCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  nameTamil: z.string().trim().max(160).optional().default(''),
  departmentId: z.string().trim().min(2).max(60),
  designation: z.string().trim().min(2).max(120),
  zone: z.string().trim().max(80).optional().default('General'),
  district: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  maxActiveLoad: z.number().int().min(1).max(200).optional().default(25),
});

const roleUpdateSchema = z.object({
  role: z.enum(['CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN']),
  active: z.boolean(),
  departmentId: z.string().trim().max(60).optional(),
});

const configUpdateSchema = z.object({
  key: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9._-]+$/),
  value: z.record(z.string(), z.unknown()),
});

// Public department reference catalog
adminRouter.get('/departments', async (_req, res) => {
  try {
    return res.json(await getDb().listDepartments());
  } catch {
    return res.status(500).json({ error: 'Unable to load departments.' });
  }
});

adminRouter.post('/departments', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = departmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid department payload.', details: parsed.error.flatten() });
  try {
    const dept = await getDb().upsertDepartment(parsed.data);
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'UPSERT_DEPARTMENT',
      entityType: 'department',
      entityId: dept.id,
      details: `Updated department ${dept.name} (SLA: ${dept.slaDays}d).`,
      ipAddress: req.ip,
    });
    return res.json(dept);
  } catch {
    return res.status(500).json({ error: 'Failed to save department.' });
  }
});

// Officers management (Admin+)
adminRouter.get('/officers', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const deptId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
    return res.json(await getDb().listOfficers(deptId));
  } catch {
    return res.status(500).json({ error: 'Unable to load officers.' });
  }
});

adminRouter.post('/officers', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = officerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid officer payload.', details: parsed.error.flatten() });
  try {
    const officer = await getDb().createOfficer(parsed.data);
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'CREATE_OFFICER',
      entityType: 'officer',
      entityId: officer.id,
      details: `Added officer ${officer.name} (${officer.employeeCode}) to ${officer.departmentId}.`,
      ipAddress: req.ip,
    });
    return res.status(201).json(officer);
  } catch (err) {
    console.error('[officers:create]', err instanceof Error ? err.message : err);
    return res.status(409).json({ error: 'Unable to create officer (employee code may already exist or department missing).' });
  }
});

// Notifications for authenticated user
adminRouter.get('/notifications', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    return res.json(await getDb().listNotifications(req.user!.uid));
  } catch {
    return res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

adminRouter.patch('/notifications/:id/read', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const ok = await getDb().markNotificationRead(req.params.id, req.user!.uid);
    return res.json({ ok });
  } catch {
    return res.status(500).json({ error: 'Unable to update notification.' });
  }
});

// Current authenticated user session & role resolution
adminRouter.get('/me', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.user!;
    const profile = await getDb().upsertProfile({
      externalUid: user.uid,
      role: user.role,
      fullName: user.name,
      email: user.email,
      phone: user.phone,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
    });
    return res.json({ user, profile });
  } catch {
    return res.status(500).json({ error: 'Unable to load profile.' });
  }
});

// Audit logs (Admin+)
adminRouter.get('/audit-logs', authenticate, requireRole('ADMIN'), async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 200, 500);
    return res.json(await getDb().listAuditLogs(limit));
  } catch {
    return res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

// User management (Super Admin only)
adminRouter.get('/users', authenticate, requireRole('SUPER_ADMIN'), async (req, res) => {
  try {
    const role = typeof req.query.role === 'string' ? (req.query.role as any) : undefined;
    return res.json(await getDb().listProfiles(role));
  } catch {
    return res.status(500).json({ error: 'Unable to list users.' });
  }
});

adminRouter.patch('/users/:uid/role', authenticate, requireRole('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = roleUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid role update.' });
  try {
    const updated = await getDb().updateProfileRole(
      req.params.uid,
      parsed.data.role,
      parsed.data.active,
      parsed.data.departmentId
    );
    if (!updated) return res.status(404).json({ error: 'User profile not found.' });
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'UPDATE_USER_ROLE',
      entityType: 'profile',
      entityId: req.params.uid,
      details: `Set role=${parsed.data.role}, active=${parsed.data.active}`,
      ipAddress: req.ip,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Unable to update user role.' });
  }
});

// Platform configuration (Super Admin only)
adminRouter.get('/platform/config', authenticate, requireRole('SUPER_ADMIN'), async (_req, res) => {
  try {
    return res.json(await getDb().listConfig());
  } catch {
    return res.status(500).json({ error: 'Unable to load configuration.' });
  }
});

adminRouter.put('/platform/config', authenticate, requireRole('SUPER_ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = configUpdateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid configuration entry.' });
  try {
    await getDb().setConfig(parsed.data.key, parsed.data.value, req.user!.uid);
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'UPDATE_PLATFORM_CONFIG',
      entityType: 'config',
      entityId: parsed.data.key,
      details: `Updated platform config key "${parsed.data.key}".`,
      ipAddress: req.ip,
    });
    return res.json({ key: parsed.data.key, value: parsed.data.value });
  } catch {
    return res.status(500).json({ error: 'Unable to update configuration.' });
  }
});

// System Health (detailed view for Admin+, safe summary publicly via /healthz)
adminRouter.get('/system/health', authenticate, requireRole('ADMIN'), async (_req, res) => {
  const db = getDb();
  const [dbOk, aiOk] = await Promise.all([db.ping(), pingAiService()]);
  return res.json({
    status: dbOk ? 'ok' : 'degraded',
    app: config.appName,
    version: config.appVersion,
    database: {
      driver: db.driver,
      status: dbOk ? 'connected' : 'error',
      pathOrHost: db.locationLabel,
    },
    auth: {
      firebaseAdminConfigured: isFirebaseAdminConfigured(),
      devAuthEnabled: config.allowDevAuth,
    },
    ai: {
      geminiConfigured: Boolean(config.geminiApiKey),
      fastApiUrl: config.aiServiceUrl,
      fastApiReachable: aiOk,
    },
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});
