import { Router } from 'express';
import { z } from 'zod';
import { draftResolutionBilingual } from '../aiClient';
import { isOverdue } from '../civicFeatures';
import { getDb } from '../db';
import { authenticate, requireRole, type AuthenticatedRequest } from '../middleware/auth';

export const recommendationsRouter = Router();

const draftSchema = z.object({
  grievanceId: z.string().trim().min(1).max(120),
  actionTaken: z.string().trim().max(5000).optional(),
});

// List recommendations
recommendationsRouter.get('/', authenticate, requireRole('OFFICER'), async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    return res.json({ recommendations: await getDb().listRecommendations(status) });
  } catch {
    return res.status(500).json({ error: 'Unable to load AI recommendations.' });
  }
});

// Generate fresh human-in-the-loop SLA escalation, workload, and routing recommendations from live DB data
recommendationsRouter.post('/generate', authenticate, requireRole('ADMIN'), async (req: AuthenticatedRequest, res) => {
  try {
    const db = getDb();
    const [grievances, officers, existingRecs] = await Promise.all([
      db.listGrievances({ limit: 500 }),
      db.listOfficers(),
      db.listRecommendations('pending'),
    ]);
    const existingKeys = new Set(
      existingRecs.map((r) => `${r.recommendationType}:${r.grievanceId || 'global'}`)
    );
    const created = [];
    const nowMs = Date.now();

    for (const g of grievances) {
      if (g.status === 'Resolved' || g.status === 'Rejected') continue;

      // 1. Overdue SLA escalation recommendation
      if (isOverdue(g.status, g.targetResolutionDate, nowMs) && !g.escalated) {
        const key = `sla_escalation:${g.dbId}`;
        if (!existingKeys.has(key)) {
          const rec = await db.createRecommendation({
            grievanceDbId: g.dbId,
            recommendationType: 'sla_escalation',
            title: `Escalate overdue grievance ${g.trackId}`,
            rationale: `${g.category} in ${g.location.district} passed its target date (${g.targetResolutionDate.slice(0, 10)}) while still in "${g.status}" status.`,
            suggestedPayload: { trackId: g.trackId, suggestedPriority: 'Critical' },
            confidence: 0.92,
          });
          created.push(rec);
          existingKeys.add(key);
        }
      }

      // 2. Unassigned officer workload-balanced suggestion
      if (!g.assignedOfficerId && g.dbId) {
        const key = `officer_assignment:${g.dbId}`;
        if (!existingKeys.has(key)) {
          const deptOfficers = officers
            .filter((o) => o.active !== false && o.departmentId === g.departmentId)
            .sort((a, b) => a.activeCount - b.activeCount);
          const candidate = deptOfficers[0];
          const rec = await db.createRecommendation({
            grievanceDbId: g.dbId,
            recommendationType: candidate ? 'officer_assignment' : 'department_routing',
            title: candidate
              ? `Assign ${g.trackId} to ${candidate.name}`
              : `Route ${g.trackId} to ${g.departmentName}`,
            rationale: candidate
              ? `${candidate.name} has the lowest active workload (${candidate.activeCount}/${candidate.maxActiveLoad || 25}) in ${g.departmentName}. Requires human approval.`
              : `No active officer record is registered yet for ${g.departmentName}. Provision an officer to assign this ${g.priority} priority complaint.`,
            suggestedPayload: {
              trackId: g.trackId,
              departmentId: g.departmentId,
              officerId: candidate?.id || null,
            },
            confidence: candidate ? 0.84 : 0.72,
          });
          created.push(rec);
          existingKeys.add(key);
        }
      }
    }

    await db.addAuditLog({
      userUid: req.user!.uid,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'GENERATE_RECOMMENDATIONS',
      entityType: 'ai_recommendation',
      details: `Generated ${created.length} new AI recommendations for human review.`,
    });

    return res.status(201).json({ created, count: created.length });
  } catch {
    return res.status(500).json({ error: 'Unable to generate recommendations.' });
  }
});

// Bilingual response draft helper (never auto-sends or auto-resolves!)
recommendationsRouter.post('/draft-response', authenticate, requireRole('OFFICER'), async (req: AuthenticatedRequest, res) => {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid draft request.' });
  try {
    const g = await getDb().getGrievanceByTrackOrId(parsed.data.grievanceId);
    if (!g) return res.status(404).json({ error: 'Grievance not found.' });
    const draft = await draftResolutionBilingual(g, parsed.data.actionTaken);
    return res.json(draft);
  } catch {
    return res.status(500).json({ error: 'Failed to draft response.' });
  }
});
