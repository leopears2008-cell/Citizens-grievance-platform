import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { config } from './server/config';
import { closeDatabase, getDb, initDatabase } from './server/db';
import {
  authenticate,
  initializeFirebaseAdmin,
  isFirebaseAdminConfigured,
  requireRole,
  type AuthenticatedRequest,
} from './server/middleware/auth';
import { rateLimiter, requestLogger, securityHeaders } from './server/middleware/security';
import {
  detectDuplicatesAI,
  draftResolutionBilingual,
  pingAiService,
  understandComplaint,
} from './server/aiClient';
import { grievancesRouter } from './server/routes/grievances';
import { adminRouter } from './server/routes/admin';
import { intelligenceRouter } from './server/routes/intelligence';
import { hotspotsRouter } from './server/routes/hotspots';
import { evidenceRouter } from './server/routes/evidence';
import { recommendationsRouter } from './server/routes/recommendations';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(requestLogger);
  app.use(rateLimiter);
  app.use(express.json({ limit: '10mb' }));

  // =========================================================================
  // Public Health Endpoint
  // =========================================================================
  app.get('/healthz', async (_req, res) => {
    let dbStatus = 'not-initialized';
    let dbDriver = 'none';
    try {
      const db = getDb();
      dbDriver = db.driver;
      dbStatus = (await db.ping()) ? 'connected' : 'error';
    } catch {
      dbStatus = 'error';
    }
    return res.status(dbStatus === 'connected' ? 200 : 503).json({
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      app: config.appName,
      version: config.appVersion,
      database: { driver: dbDriver, status: dbStatus },
      auth: { firebaseConfigured: isFirebaseAdminConfigured() },
      ai: { geminiConfigured: Boolean(config.geminiApiKey) },
    });
  });

  // =========================================================================
  // Preserved Legacy AI Endpoints (backward-compatible with NivaranAI client)
  // =========================================================================
  const analyzeSchema = z.object({
    text: z.string().trim().min(1).max(10000),
    languageHint: z.string().max(40).optional(),
  });

  app.post('/api/ai/analyze-complaint', authenticate, async (req, res) => {
    const parsed = analyzeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Complaint text is required.' });
    try {
      const result = await understandComplaint(parsed.data.text, parsed.data.languageHint);
      return res.json(result);
    } catch {
      return res.status(500).json({ error: 'AI analysis failed.' });
    }
  });

  app.post('/api/ai/check-duplicates', authenticate, async (req, res) => {
    const schema = z.object({
      text: z.string().trim().min(1).max(10000),
      category: z.string().trim().min(1).max(100),
      district: z.string().trim().max(100).optional(),
      lat: z.number().min(-90).max(90).optional(),
      lng: z.number().min(-180).max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Complaint text is invalid or too long.' });
    try {
      const candidates = (await getDb().listGrievances({ limit: 250 })).filter(
        (c) => c.status !== 'Resolved' && c.status !== 'Rejected'
      );
      const result = await detectDuplicatesAI({ ...parsed.data, candidates });
      return res.json(result);
    } catch {
      return res.json({ duplicates: [] });
    }
  });

  app.post('/api/ai/suggest-resolution', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      grievanceId: z.string().trim().min(1).max(120),
      actionTaken: z.string().max(5000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid resolution request.' });
    try {
      const grievance = await getDb().getGrievanceByTrackOrId(parsed.data.grievanceId);
      if (!grievance) return res.status(404).json({ error: 'Grievance not found.' });
      const draft = await draftResolutionBilingual(grievance, parsed.data.actionTaken);
      return res.json(draft);
    } catch {
      return res.status(500).json({ error: 'Failed to generate resolution draft.' });
    }
  });

  // =========================================================================
  // THEERVU AI 2.0 Modular API Routers
  // =========================================================================
  app.use('/api/grievances', grievancesRouter);
  app.use('/api/complaints', grievancesRouter); // Alias for convenience
  app.use('/api/intelligence', intelligenceRouter);
  app.use('/api/hotspots', hotspotsRouter);
  app.use('/api/evidence', evidenceRouter);
  app.use('/api/recommendations', recommendationsRouter);
  app.use('/api', adminRouter);

  // Analytics alias using real DB overview
  app.get('/api/analytics', authenticate, requireRole('OFFICER'), async (_req, res) => {
    try {
      const db = getDb();
      const complaints = await db.listGrievances({ limit: 1000 });
      const resolved = complaints.filter((c) => c.status === 'Resolved').length;
      const pending = complaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length;
      const critical = complaints.filter((c) => c.priority === 'Critical' && c.status !== 'Resolved').length;
      const high = complaints.filter((c) => c.priority === 'High' && c.status !== 'Resolved').length;
      const inProgress = complaints.filter((c) => c.status === 'In Progress' || c.status === 'Under Review').length;

      const categoryMap: Record<string, number> = {};
      const priorityMap: Record<string, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
      const districtMap: Record<string, number> = {};
      for (const c of complaints) {
        categoryMap[c.category] = (categoryMap[c.category] || 0) + 1;
        priorityMap[c.priority] = (priorityMap[c.priority] || 0) + 1;
        districtMap[c.location?.district || 'Unknown'] = (districtMap[c.location?.district || 'Unknown'] || 0) + 1;
      }
      const durations = complaints
        .filter((c) => c.resolvedAt)
        .map((c) => new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime())
        .filter((v) => Number.isFinite(v) && v >= 0);
      const fb = complaints.map((c) => c.feedback).filter(Boolean) as Array<{ rating: number }>;

      const timelineData = Array.from({ length: 7 }, (_, index) => {
        const start = new Date(Date.now() - (6 - index) * 86_400_000);
        start.setHours(0, 0, 0, 0);
        const end = new Date(start.getTime() + 86_400_000);
        return {
          day: start.toLocaleDateString('en-IN', { weekday: 'short' }),
          submitted: complaints.filter((c) => {
            const v = new Date(c.createdAt).getTime();
            return v >= start.getTime() && v < end.getTime();
          }).length,
          resolved: complaints.filter((c) => {
            const v = c.resolvedAt ? new Date(c.resolvedAt).getTime() : NaN;
            return Number.isFinite(v) && v >= start.getTime() && v < end.getTime();
          }).length,
        };
      });

      return res.json({
        metrics: {
          total: complaints.length,
          resolved,
          pending,
          critical,
          high,
          inProgress,
          resolutionRate: complaints.length ? Math.round((resolved / complaints.length) * 100) : 0,
          avgResolutionHours: durations.length
            ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length / 3_600_000) * 10) / 10
            : null,
          citizenSatisfactionScore: fb.length
            ? Math.round((fb.reduce((s, item) => s + item.rating, 0) / fb.length) * 10) / 10
            : null,
        },
        categoryData: Object.entries(categoryMap).map(([name, value]) => ({ name, value })),
        priorityData: Object.entries(priorityMap).map(([name, value]) => ({ name, value })),
        districtData: Object.entries(districtMap).map(([district, total]) => ({ district, total })),
        timelineData,
      });
    } catch {
      return res.status(500).json({ error: 'Unable to compute analytics.' });
    }
  });

  // Catch-all for unknown API routes
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));

  // Bounded error handler
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error?.status === 413 ? 413 : error?.status === 400 ? 400 : 500;
    if (status === 500) console.error('[server:error]', error instanceof Error ? error.name : 'unknown');
    return res.status(status).json({
      error: status === 413 ? 'Request is too large.' : status === 400 ? 'Invalid request.' : 'Internal server error.',
    });
  });

  return app;
}

async function startServer() {
  initializeFirebaseAdmin();
  await initDatabase();

  const app = createApp();

  if (config.isProd) {
    // Support running from dist/server/server.js or root
    const clientDirectory = path.resolve(process.cwd(), 'dist', 'client');
    app.use(express.static(clientDirectory, { index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(clientDirectory, 'index.html')));
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const aiReachable = await pingAiService();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.info(`${config.appName} server listening on http://localhost:${config.port}`);
    console.info(`[status] FastAPI AI service (${config.aiServiceUrl}): ${aiReachable ? 'online' : 'offline (fallback active)'}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };
  process.once('SIGINT', () => { void shutdown(); });
  process.once('SIGTERM', () => { void shutdown(); });
}

// Start automatically when executed directly (not when imported by test suites)
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith('server.ts') ||
  process.argv[1].endsWith('server.js') ||
  process.argv[1].endsWith('server.cjs') ||
  process.argv[1].endsWith('start-server.mjs')
);

if (isDirectRun) {
  startServer().catch((error) => {
    console.error('Server failed to start:', error instanceof Error ? error.message : 'unknown');
    process.exitCode = 1;
  });
}
