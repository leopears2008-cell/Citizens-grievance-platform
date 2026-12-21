import { auth } from '../lib/firebase';
import type {
  AIAnalysisResponse,
  AIEvidenceResult,
  AIModelRun,
  AIPrediction,
  AIRecommendation,
  AuditLog,
  CivicHotspot,
  Department,
  DuplicateCandidateRecord,
  Grievance,
  IntelligenceOverview,
  Officer,
  RAGAnswer,
  SystemHealth,
  UserProfile,
  UserRole,
} from '../types';

async function getHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // Proceed unauthenticated for public endpoints
    }
  }
  return headers;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = { ...(await getHeaders()), ...(init.headers || {}) };
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const intelligenceApi = {
  getOverview: () => request<IntelligenceOverview>('/api/intelligence/overview'),

  understandComplaint: (text: string, languageHint?: string) =>
    request<AIAnalysisResponse>('/api/intelligence/understand', {
      method: 'POST',
      body: JSON.stringify({ text, languageHint }),
    }),

  getDuplicateCandidates: (status?: string) =>
    request<DuplicateCandidateRecord[]>(
      `/api/intelligence/duplicates/candidates${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  reviewDuplicate: (id: string, reviewStatus: 'confirmed_duplicate' | 'dismissed') =>
    request<DuplicateCandidateRecord>(`/api/intelligence/duplicates/candidates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus }),
    }),

  getHotspots: (refresh = false, district?: string) => {
    const params = new URLSearchParams();
    if (refresh) params.set('refresh', 'true');
    if (district) params.set('district', district);
    return request<{ hotspots: CivicHotspot[]; noiseCount: number; engine: string }>(
      `/api/intelligence/hotspots?${params.toString()}`
    );
  },

  computeHotspots: (epsKm = 1.0, minSamples = 2, district?: string) =>
    request<{ hotspots: CivicHotspot[]; noiseCount: number; engine: string }>('/api/hotspots/compute', {
      method: 'POST',
      body: JSON.stringify({ epsKm, minSamples, district }),
    }),

  predictVolume: (horizonDays = 7, scopeType: 'city' | 'district' | 'category' = 'city', scopeValue = 'All') =>
    request<{
      predictions: AIPrediction[];
      metrics: Record<string, unknown>;
      modelName: string;
      isExperimental: boolean;
      caveat: string;
    }>('/api/intelligence/predict', {
      method: 'POST',
      body: JSON.stringify({ horizonDays, scopeType, scopeValue }),
    }),

  analyzeEvidence: (payload: {
    grievanceId: string;
    imageBase64?: string;
    beforeImageBase64?: string;
    expectedCategory?: string;
  }) =>
    request<AIEvidenceResult>('/api/intelligence/evidence', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEvidenceResults: (grievanceId?: string) =>
    request<{ results: AIEvidenceResult[] }>(
      `/api/evidence/results${grievanceId ? `?grievanceId=${encodeURIComponent(grievanceId)}` : ''}`
    ),

  reviewEvidenceResult: (id: string, status: 'verified' | 'flagged' | 'rejected', notes?: string) =>
    request<AIEvidenceResult>(`/api/evidence/results/${encodeURIComponent(id)}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),

  getRecommendations: (status?: string) =>
    request<AIRecommendation[]>(
      `/api/intelligence/recommendations${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  generateRecommendations: () =>
    request<{ created: AIRecommendation[]; count: number }>('/api/recommendations/generate', {
      method: 'POST',
    }),

  approveRecommendation: (id: string, decision: 'approved' | 'rejected' | 'applied' = 'approved', notes?: string) =>
    request<AIRecommendation>(`/api/intelligence/recommendations/${encodeURIComponent(id)}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, notes }),
    }),

  draftResponse: (grievanceId: string, actionTaken?: string) =>
    request<{
      formalRemarksEn: string;
      formalRemarksTa: string;
      citizenSmsEn: string;
      citizenSmsTa: string;
      preventiveAction: string;
    }>('/api/recommendations/draft-response', {
      method: 'POST',
      body: JSON.stringify({ grievanceId, actionTaken }),
    }),

  getModelMetrics: () => request<{ runs: AIModelRun[]; count: number }>('/api/intelligence/model-metrics'),

  // RAG Civic Knowledge Assistant
  askKnowledgeAssistant: (question: string, language: 'en' | 'ta' = 'en') =>
    request<RAGAnswer>('/api/intelligence/rag/ask', {
      method: 'POST',
      body: JSON.stringify({ question, language }),
    }),

  getKnowledgeDocuments: () =>
    request<{ documents: Array<{ docId: string; title: string; titleTa: string; section: string }> }>(
      '/api/intelligence/rag/documents'
    ),

  // Core backend persistence helpers
  getGrievances: () => request<{ grievances: Grievance[]; total: number }>('/api/grievances'),
  getDepartments: () => request<Department[]>('/api/departments'),
  getOfficers: () => request<Officer[]>('/api/officers'),
  getAuditLogs: (limit = 100) => request<AuditLog[]>(`/api/audit-logs?limit=${limit}`),
  getSystemHealth: () => request<SystemHealth>('/api/system/health'),
  getUsers: () => request<UserProfile[]>('/api/users'),
  updateUserRole: (uid: string, role: UserRole, active: boolean, departmentId?: string) =>
    request<UserProfile>(`/api/users/${encodeURIComponent(uid)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role, active, departmentId }),
    }),
  getPlatformConfig: () => request<Record<string, unknown>>('/api/platform/config'),
  updatePlatformConfig: (key: string, value: Record<string, unknown>) =>
    request<{ key: string; value: Record<string, unknown> }>('/api/platform/config', {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    }),
};
