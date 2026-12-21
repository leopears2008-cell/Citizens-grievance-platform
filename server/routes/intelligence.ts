import { Router } from 'express';
import { z } from 'zod';
import {
  analyzeEvidenceAI,
  clusterHotspotsAI,
  detectDuplicatesAI,
  forecastVolumeAI,
  transcribeVoiceAI,
  understandComplaint,
} from '../aiClient';
import { isOverdue } from '../civicFeatures';
import { getDb } from '../db';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth';
import { answerCivicQuestion, listKnowledgeDocuments } from '../ragAssistant';
import type { IntelligenceOverview } from '../../src/types';

export const intelligenceRouter = Router();

const understandSchema = z.object({
  text: z.string().trim().min(1).max(10000),
  languageHint: z.string().max(40).optional(),
});

const duplicateSchema = z.object({
  text: z.string().trim().min(1).max(10000),
  category: z.string().trim().min(1).max(100),
  district: z.string().trim().max(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const predictSchema = z.object({
  horizonDays: z.number().int().min(1).max(30).optional().default(7),
  scopeType: z.enum(['city', 'district', 'category']).optional().default('city'),
  scopeValue: z.string().trim().max(100).optional().default('All'),
});

const evidenceSchema = z.object({
  grievanceId: z.string().trim().min(1).max(120),
  imageBase64: z.string().max(8_000_000).optional(),
  beforeImageBase64: z.string().max(8_000_000).optional(),
  expectedCategory: z.string().max(100).optional(),
});

const reviewRecSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'applied']).optional().default('approved'),
  notes: z.string().trim().max(1000).optional(),
});

const ragAskSchema = z.object({
  question: z.string().trim().min(2).max(1000),
  language: z.enum(['en', 'ta']).optional().default('en'),
});

const voiceSchema = z.object({
  audioBase64: z.string().max(10_000_000).optional(),
  filename: z.string().max(120).optional(),
  languageHint: z.string().max(30).optional(),
});

// GET /api/intelligence/overview — ALL metrics computed strictly from real DB records
intelligenceRouter.get('/overview', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = getDb();
    const [grievances, departments, duplicates, hotspots, recommendations, evidenceResults] = await Promise.all([
      db.listGrievances({ limit: 1000 }),
      db.listDepartments(),
      db.listDuplicateCandidates('pending'),
      db.listHotspots(),
      db.listRecommendations('pending'),
      db.listEvidenceResults(),
    ]);

    const nowMs = Date.now();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const resolved = grievances.filter((g) => g.status === 'Resolved');
    const pending = grievances.filter((g) => g.status !== 'Resolved' && g.status !== 'Rejected');
    const inProgress = grievances.filter((g) => g.status === 'In Progress' || g.status === 'Under Review');
    const overdue = grievances.filter((g) => isOverdue(g.status, g.targetResolutionDate, nowMs));
    const escalated = grievances.filter((g) => g.escalated);
    const critical = pending.filter((g) => g.priority === 'Critical');
    const newToday = grievances.filter((g) => g.createdAt.slice(0, 10) === todayPrefix);

    const durations = resolved
      .filter((g) => g.resolvedAt)
      .map((g) => new Date(g.resolvedAt!).getTime() - new Date(g.createdAt).getTime())
      .filter((ms) => Number.isFinite(ms) && ms >= 0);

    const onTimeResolved = resolved.filter(
      (g) => g.resolvedAt && new Date(g.resolvedAt).getTime() <= new Date(g.targetResolutionDate).getTime()
    ).length;

    const feedbackList = grievances.map((g) => g.feedback).filter(Boolean) as Array<{ rating: number }>;

    const catMap = new Map<string, { count: number; resolved: number }>();
    for (const g of grievances) {
      const curr = catMap.get(g.category) || { count: 0, resolved: 0 };
      curr.count += 1;
      if (g.status === 'Resolved') curr.resolved += 1;
      catMap.set(g.category, curr);
    }

    const departmentPerformance = departments.map((d) => {
      const dg = grievances.filter((g) => g.departmentId === d.id);
      const dRes = dg.filter((g) => g.status === 'Resolved');
      const dOver = dg.filter((g) => isOverdue(g.status, g.targetResolutionDate, nowMs));
      const dDurs = dRes
        .filter((g) => g.resolvedAt)
        .map((g) => new Date(g.resolvedAt!).getTime() - new Date(g.createdAt).getTime())
        .filter((ms) => Number.isFinite(ms) && ms >= 0);
      return {
        departmentId: d.id,
        name: d.name,
        nameTamil: d.nameTamil,
        total: dg.length,
        pending: dg.filter((g) => g.status !== 'Resolved' && g.status !== 'Rejected').length,
        resolved: dRes.length,
        overdue: dOver.length,
        slaComplianceRate: dg.length ? Math.round(((dg.length - dOver.length) / dg.length) * 100) : 100,
        avgResolutionHours: dDurs.length ? Math.round((dDurs.reduce((a, b) => a + b, 0) / dDurs.length / 3_600_000) * 10) / 10 : null,
      };
    });

    // Monthly trends (last 6 months)
    const monthlyTrends: IntelligenceOverview['monthlyTrends'] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      monthlyTrends.push({
        month: label,
        submitted: grievances.filter((g) => g.createdAt.slice(0, 7) === key).length,
        resolved: grievances.filter((g) => g.resolvedAt?.slice(0, 7) === key).length,
      });
    }

    // Ward-level aggregation
    const wardMap = new Map<string, { district: string; ward: string; total: number; critical: number }>();
    for (const g of grievances) {
      const ward = g.location.wardNumber || 'Unassigned';
      const key = `${g.location.district}::${ward}`;
      const curr = wardMap.get(key) || { district: g.location.district, ward, total: 0, critical: 0 };
      curr.total += 1;
      if (g.priority === 'Critical' || g.priority === 'High') curr.critical += 1;
      wardMap.set(key, curr);
    }
    const wardTrends = [...wardMap.values()]
      .map((w) => ({
        ...w,
        riskLevel: w.critical >= 3 ? 'Critical' : w.critical >= 1 || w.total >= 4 ? 'High' : w.total >= 2 ? 'Moderate' : 'Low',
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 12);

    const riskCounts = new Map<string, number>([['Critical', 0], ['High', 0], ['Moderate', 0], ['Low', 0]]);
    for (const h of hotspots) riskCounts.set(h.riskLevel, (riskCounts.get(h.riskLevel) || 0) + 1);
    if (hotspots.length === 0) {
      for (const g of grievances) {
        const mapped = g.priority === 'Medium' ? 'Moderate' : g.priority;
        riskCounts.set(mapped, (riskCounts.get(mapped) || 0) + 1);
      }
    }

    const payload: IntelligenceOverview = {
      totals: {
        total: grievances.length,
        newToday: newToday.length,
        pending: pending.length,
        inProgress: inProgress.length,
        resolved: resolved.length,
        overdue: overdue.length,
        escalated: escalated.length,
        critical: critical.length,
        avgResolutionHours: durations.length
          ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length / 3_600_000) * 10) / 10
          : null,
        slaComplianceRate: resolved.length
          ? Math.round((onTimeResolved / resolved.length) * 100)
          : grievances.length
          ? Math.round(((grievances.length - overdue.length) / grievances.length) * 100)
          : 100,
        citizenSatisfactionScore: feedbackList.length
          ? Math.round((feedbackList.reduce((a, f) => a + f.rating, 0) / feedbackList.length) * 10) / 10
          : null,
        duplicateCandidatesPending: duplicates.length,
        hotspotsActive: hotspots.length,
        pendingRecommendations: recommendations.length,
        evidenceAlerts: evidenceResults.filter((e) => e.mismatchAlert || e.humanReviewStatus === 'pending').length,
      },
      categoryBreakdown: [...catMap.entries()].map(([category, v]) => ({ category, ...v })),
      departmentPerformance,
      monthlyTrends,
      wardTrends,
      riskDistribution: [...riskCounts.entries()].map(([level, count]) => ({ level, count })),
      dataSource: `${db.driver}:${db.locationLabel}`,
      generatedAt: new Date().toISOString(),
    };
    return res.json(payload);
  } catch (err) {
    console.error('[intelligence:overview]', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'Unable to compute intelligence overview.' });
  }
});

// POST /api/intelligence/understand
intelligenceRouter.post('/understand', authenticate, async (req, res) => {
  const parsed = understandSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Complaint text is required.' });
  try {
    const result = await understandComplaint(parsed.data.text, parsed.data.languageHint);
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Complaint understanding failed.' });
  }
});

// POST /api/intelligence/duplicates
intelligenceRouter.post('/duplicates', authenticate, async (req, res) => {
  const parsed = duplicateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid duplicate detection request.' });
  try {
    const candidates = (await getDb().listGrievances({ limit: 250 })).filter(
      (g) => g.status !== 'Resolved' && g.status !== 'Rejected'
    );
    const result = await detectDuplicatesAI({ ...parsed.data, candidates });
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Duplicate detection failed.' });
  }
});

// GET /api/intelligence/duplicates/candidates (Officer+)
intelligenceRouter.get('/duplicates/candidates', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    return res.json(await getDb().listDuplicateCandidates(status));
  } catch {
    return res.status(500).json({ error: 'Unable to load duplicate candidates.' });
  }
});

// PATCH /api/intelligence/duplicates/candidates/:id (Officer+)
intelligenceRouter.patch('/duplicates/candidates/:id', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({ reviewStatus: z.enum(['confirmed_duplicate', 'dismissed']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid review status.' });
  try {
    const updated = await getDb().reviewDuplicateCandidate(req.params.id, parsed.data.reviewStatus, req.user!.uid);
    if (!updated) return res.status(404).json({ error: 'Duplicate candidate not found.' });
    await getDb().addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'REVIEW_DUPLICATE',
      entityType: 'duplicate_candidate',
      entityId: updated.id,
      details: `Marked duplicate candidate as ${parsed.data.reviewStatus}. Originals preserved.`,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Unable to review duplicate candidate.' });
  }
});

// GET /api/intelligence/hotspots (Officer+) — recomputes if ?refresh=true
intelligenceRouter.get('/hotspots', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const db = getDb();
    const district = typeof req.query.district === 'string' ? req.query.district : undefined;
    const refresh = req.query.refresh === 'true';
    if (refresh) {
      const grievances = await db.listGrievances({ district, limit: 1000 });
      const clustered = await clusterHotspotsAI(grievances, Number(req.query.epsKm) || 1.0, Number(req.query.minSamples) || 2);
      const saved = await db.replaceHotspots(clustered.hotspots);
      return res.json({ hotspots: saved, noiseCount: clustered.noiseCount, engine: clustered.engine });
    }
    const existing = await db.listHotspots(district);
    return res.json({ hotspots: existing, noiseCount: 0, engine: 'database-cache' });
  } catch {
    return res.status(500).json({ error: 'Unable to load hotspots.' });
  }
});

// POST /api/intelligence/predict (Officer+)
intelligenceRouter.post('/predict', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const parsed = predictSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid prediction parameters.' });
  try {
    const db = getDb();
    const grievances = await db.listGrievances({ limit: 1000 });
    const forecast = await forecastVolumeAI(
      grievances,
      parsed.data.horizonDays,
      parsed.data.scopeType,
      parsed.data.scopeValue
    );
    const saved = await db.savePredictions(
      forecast.predictions.map((p: any) => ({
        scopeType: p.scope_type || parsed.data.scopeType,
        scopeValue: p.scope_value || parsed.data.scopeValue,
        horizonDays: Number(p.horizon_days || parsed.data.horizonDays),
        forecastDate: String(p.forecast_date),
        predictedVolume: Number(p.predicted_volume || 0),
        baselineVolume: Number(p.baseline_volume || 0),
        lowerBound: p.lower_bound ?? null,
        upperBound: p.upper_bound ?? null,
        riskScore: Number(p.risk_score || 0),
        modelName: String(p.model_name || forecast.model_name),
        isExperimental: Boolean(p.is_experimental ?? forecast.is_experimental),
        caveat: String(p.caveat || forecast.caveat),
      }))
    );
    return res.json({
      predictions: saved,
      metrics: forecast.metrics,
      modelName: forecast.model_name,
      isExperimental: forecast.is_experimental,
      caveat: forecast.caveat,
    });
  } catch {
    return res.status(500).json({ error: 'Forecast generation failed.' });
  }
});

// POST /api/intelligence/evidence (Officer+ or owner via evidence router)
intelligenceRouter.post('/evidence', authenticate, async (req: AuthenticatedRequest, res) => {
  const parsed = evidenceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid evidence analysis request.' });
  try {
    const db = getDb();
    const g = await db.getGrievanceByTrackOrId(parsed.data.grievanceId);
    if (!g || !g.dbId) return res.status(404).json({ error: 'Grievance not found.' });
    const user = req.user!;
    if (user.role === 'CITIZEN' && g.citizenId !== user.uid) {
      return res.status(403).json({ error: 'Not authorized to analyze evidence for this grievance.' });
    }
    const analysis = await analyzeEvidenceAI({
      imageBase64: parsed.data.imageBase64,
      beforeImageBase64: parsed.data.beforeImageBase64,
      expectedCategory: parsed.data.expectedCategory || g.category,
    });
    const saved = await db.saveEvidenceResult({
      grievanceId: g.dbId,
      detectorEngine: String(analysis.detector_engine || 'vision-service'),
      imageValid: Boolean(analysis.image_valid),
      blurScore: analysis.blur_score ?? null,
      detections: Array.isArray(analysis.detections) ? analysis.detections : [],
      comparisonScore: analysis.comparison_score ?? null,
      mismatchAlert: Boolean(analysis.mismatch_alert),
      mismatchReason: analysis.mismatch_reason ?? null,
      requiresHumanReview: true,
      humanReviewStatus: 'pending',
      disclaimer:
        analysis.disclaimer ||
        'Automated object detection cannot verify authenticity or approve complaint resolution.',
    });
    return res.status(201).json(saved);
  } catch {
    return res.status(500).json({ error: 'Evidence analysis failed.' });
  }
});

// GET /api/intelligence/recommendations (Officer+)
intelligenceRouter.get('/recommendations', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    return res.json(await getDb().listRecommendations(status));
  } catch {
    return res.status(500).json({ error: 'Unable to load recommendations.' });
  }
});

// PATCH /api/intelligence/recommendations/:id/approve (Admin+ or Officer)
intelligenceRouter.patch('/recommendations/:id/approve', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const parsed = reviewRecSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid approval payload.' });
  try {
    const db = getDb();
    const updated = await db.reviewRecommendation({
      id: req.params.id,
      status: parsed.data.decision,
      reviewerUid: req.user!.uid,
      reviewerRole: req.user!.role,
      notes: parsed.data.notes,
    });
    if (!updated) return res.status(404).json({ error: 'Recommendation not found.' });
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: `RECOMMENDATION_${parsed.data.decision.toUpperCase()}`,
      entityType: 'ai_recommendation',
      entityId: updated.id,
      details: `${updated.title} -> ${parsed.data.decision}`,
      ipAddress: req.ip,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Unable to review recommendation.' });
  }
});

// GET /api/intelligence/model-metrics (Admin+)
intelligenceRouter.get('/model-metrics', authenticate, requireRole('ADMIN'), async (_req, res) => {
  try {
    const runs = await getDb().listModelRuns(50);
    return res.json({ runs, count: runs.length });
  } catch {
    return res.status(500).json({ error: 'Unable to load model metrics.' });
  }
});

// RAG Civic Knowledge Assistant (publicly usable reference guide)
intelligenceRouter.get('/rag/documents', (_req, res) => {
  return res.json({ documents: listKnowledgeDocuments() });
});

intelligenceRouter.post('/rag/ask', async (req, res) => {
  const parsed = ragAskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide a valid question.' });
  try {
    const result = await answerCivicQuestion(parsed.data.question, parsed.data.language);
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Knowledge assistant is temporarily unavailable.' });
  }
});

// Optional Whisper voice transcription proxy
intelligenceRouter.post('/voice/transcribe', authenticate, async (req, res) => {
  const parsed = voiceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid audio payload.' });
  const result = await transcribeVoiceAI(parsed.data);
  return res.json(result);
});
