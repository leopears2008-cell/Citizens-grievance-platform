import { Router } from 'express';
import { z } from 'zod';
import { clusterHotspotsAI } from '../aiClient';
import { getDb } from '../db';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth';

export const hotspotsRouter = Router();

const computeSchema = z.object({
  district: z.string().trim().max(100).optional(),
  epsKm: z.number().min(0.1).max(25).optional().default(1.0),
  minSamples: z.number().int().min(2).max(20).optional().default(2),
});

hotspotsRouter.get('/', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const district = typeof req.query.district === 'string' ? req.query.district : undefined;
    const hotspots = await getDb().listHotspots(district);
    return res.json({ hotspots });
  } catch {
    return res.status(500).json({ error: 'Unable to fetch civic hotspots.' });
  }
});

hotspotsRouter.post('/compute', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  const parsed = computeSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'Invalid hotspot clustering parameters.' });
  try {
    const db = getDb();
    const grievances = await db.listGrievances({ district: parsed.data.district, limit: 1000 });
    const clustered = await clusterHotspotsAI(grievances, parsed.data.epsKm, parsed.data.minSamples);
    const saved = await db.replaceHotspots(clustered.hotspots);
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'COMPUTE_HOTSPOTS',
      entityType: 'civic_hotspot',
      details: `Computed ${saved.length} hotspot clusters (${clustered.engine}) from ${grievances.length} grievances.`,
    });
    return res.json({ hotspots: saved, noiseCount: clustered.noiseCount, engine: clustered.engine });
  } catch {
    return res.status(500).json({ error: 'Failed to compute civic hotspots.' });
  }
});
