import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth';

export const evidenceRouter = Router();

const reviewSchema = z.object({
  status: z.enum(['verified', 'flagged', 'rejected']),
  notes: z.string().trim().max(1000).optional(),
});

evidenceRouter.get('/results', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const grievanceId = typeof req.query.grievanceId === 'string' ? req.query.grievanceId : undefined;
    let dbId = grievanceId;
    if (grievanceId) {
      const g = await getDb().getGrievanceByTrackOrId(grievanceId);
      dbId = g?.dbId;
    }
    return res.json({ results: await getDb().listEvidenceResults(dbId) });
  } catch {
    return res.status(500).json({ error: 'Unable to fetch evidence analysis results.' });
  }
});

evidenceRouter.patch('/results/:id/review', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid review payload.' });
  try {
    const db = getDb();
    const updated = await db.reviewEvidenceResult({
      id: req.params.id,
      status: parsed.data.status,
      reviewerUid: req.user!.uid,
      notes: parsed.data.notes,
    });
    if (!updated) return res.status(404).json({ error: 'Evidence result not found.' });
    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'EVIDENCE_HUMAN_REVIEW',
      entityType: 'ai_evidence_result',
      entityId: updated.id,
      details: `Evidence review set to ${parsed.data.status}.`,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: 'Unable to record human evidence review.' });
  }
});
