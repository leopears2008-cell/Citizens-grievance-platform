export type UserRole = 'CITIZEN' | 'OFFICER' | 'ADMIN' | 'SUPER_ADMIN';

export type GrievanceCategory =
  | 'Street Light'
  | 'Water Supply'
  | 'Roads & Potholes'
  | 'Sanitation & Drainage'
  | 'Electricity & Power'
  | 'Public Health & Fogging'
  | 'Transport & Traffic'
  | 'Encroachment & Parks'
  | 'Other';

export type GrievancePriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type GrievanceStatus =
  | 'Submitted'
  | 'AI Classified'
  | 'Assigned'
  | 'Under Review'
  | 'In Progress'
  | 'Resolved'
  | 'Reopened'
  | 'Rejected';

export interface StatusHistoryItem {
  status: GrievanceStatus;
  timestamp: string;
  updatedBy: string;
  role: UserRole;
  remarks: string;
  evidenceUrl?: string;
}

export interface Officer {
  id: string;
  profileId?: string;
  externalUid?: string;
  employeeCode?: string;
  name: string;
  nameTamil?: string;
  departmentId: string;
  departmentName: string;
  designation: string;
  phone: string;
  email: string;
  activeCount: number;
  resolvedCount: number;
  maxActiveLoad?: number;
  avatar: string;
  zone: string;
  district?: string;
  active?: boolean;
}

export interface Department {
  id: string;
  name: string;
  nameTamil: string;
  code: string;
  description?: string;
  headName: string;
  contactNumber: string;
  email: string;
  totalGrievances: number;
  pendingCount: number;
  resolvedCount: number;
  slaDays: number;
  iconName: string;
  active?: boolean;
}

export interface UserProfile {
  id: string;
  externalUid: string;
  role: UserRole;
  fullName: string;
  email?: string;
  phone?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  preferredLanguage: 'en' | 'ta';
  departmentId?: string;
  district?: string;
  wardNumber?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Grievance {
  id: string;
  dbId?: string;
  trackId: string;
  citizenId?: string;
  verificationMethod?: 'phone' | 'email' | 'dev';
  citizenName: string;
  citizenPhone: string;
  citizenEmail?: string;
  language: 'Tamil' | 'English' | 'Tanglish' | 'Other';
  originalTranscript: string;
  summaryEn: string;
  summaryTa: string;
  category: GrievanceCategory;
  departmentId: string;
  departmentName: string;
  priority: GrievancePriority;
  priorityReason: string;
  confidenceScore: number;
  location: {
    address: string;
    landmark?: string;
    district: string;
    constituency?: string;
    wardNumber?: string;
    pincode?: string;
    lat?: number;
    lng?: number;
  };
  locationConsent?: boolean;
  attachments: Array<{
    id: string;
    url: string;
    name: string;
    type: 'image' | 'audio' | 'document';
    uploadedAt: string;
  }>;
  status: GrievanceStatus;
  assignedOfficerId?: string;
  assignedOfficerName?: string;
  assignedOfficerPhone?: string;
  assignedAt?: string;
  targetResolutionDate: string;
  estimatedDays?: number;
  escalated?: boolean;
  escalatedAt?: string;
  escalationReason?: string;
  resolvedAt?: string;
  resolutionRemarks?: string;
  resolutionRemarksTa?: string;
  resolutionEvidenceUrl?: string;
  resolutionVerifiedByCitizen?: boolean;
  feedback?: {
    rating: number;
    comment: string;
    isResolvedSatisfied: boolean;
    submittedAt: string;
  };
  statusHistory: StatusHistoryItem[];
  entities: {
    duration?: string;
    affectedCount?: string;
    equipment?: string;
    urgencyMarkers?: string[];
  };
  createdAt: string;
  updatedAt: string;
  isDuplicateOf?: string;
}

export interface AIAnalysisResponse {
  language: 'Tamil' | 'English' | 'Tanglish' | 'Other';
  category: GrievanceCategory;
  department: string;
  departmentId: string;
  priority: GrievancePriority;
  priorityReason: string;
  location: string;
  summary: string;
  summaryTamil: string;
  confidence: number;
  entities: {
    duration?: string;
    affectedCount?: string;
    equipment?: string;
    urgencyMarkers?: string[];
  };
  suggestedOfficerRole?: string;
  estimatedDays: number;
  isLowConfidence?: boolean;
  clarificationQuestions?: string[];
  engine?: string;
}

export interface DuplicateMatch {
  id: string;
  trackId?: string;
  summary: string;
  category: string;
  location: string;
  status: GrievanceStatus;
  similarityScore: number;
  textSimilarity?: number;
  geoDistanceKm?: number | null;
  categoryMatch?: boolean;
  explanation?: string;
  createdAt: string;
}

export interface DuplicateCandidateRecord {
  id: string;
  sourceGrievanceId: string;
  matchedGrievanceId: string;
  sourceTrackId?: string;
  matchedTrackId?: string;
  textSimilarity: number;
  geoDistanceKm?: number | null;
  categoryMatch: boolean;
  combinedScore: number;
  explanation: string;
  reviewStatus: 'pending' | 'confirmed_duplicate' | 'dismissed';
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface CivicHotspot {
  id: string;
  clusterLabel: string;
  district: string;
  wardNumber: string;
  category: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  complaintCount: number;
  criticalCount: number;
  riskScore: number;
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical';
  explanation: string;
  preventiveRecommendation: string;
  grievanceIds: string[];
  computedAt: string;
}

export interface AIPrediction {
  id: string;
  scopeType: 'city' | 'district' | 'ward' | 'category';
  scopeValue: string;
  horizonDays: number;
  forecastDate: string;
  predictedVolume: number;
  baselineVolume: number;
  lowerBound?: number | null;
  upperBound?: number | null;
  riskScore: number;
  modelName: string;
  isExperimental: boolean;
  caveat: string;
  createdAt: string;
}

export interface AIRecommendation {
  id: string;
  grievanceId?: string | null;
  recommendationType:
    | 'department_routing'
    | 'officer_assignment'
    | 'sla_escalation'
    | 'preventive_maintenance'
    | 'duplicate_merge_review'
    | 'response_draft'
    | 'evidence_review';
  title: string;
  rationale: string;
  suggestedPayload: Record<string, unknown>;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected' | 'applied';
  reviewedByUid?: string | null;
  reviewedByRole?: string | null;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceDetection {
  label: string;
  confidence: number;
  bbox: [number, number, number, number]; // [x, y, width, height] normalized 0..1 or pixels
}

export interface AIEvidenceResult {
  id: string;
  evidenceId?: string | null;
  grievanceId: string;
  detectorEngine: string;
  imageValid: boolean;
  blurScore?: number | null;
  detections: EvidenceDetection[];
  comparisonScore?: number | null;
  mismatchAlert: boolean;
  mismatchReason?: string | null;
  requiresHumanReview: boolean;
  humanReviewStatus: 'pending' | 'verified' | 'flagged' | 'rejected';
  reviewedByUid?: string | null;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  disclaimer: string;
  createdAt: string;
}

export interface AIModelRun {
  id: string;
  modelName: string;
  modelVersion: string;
  taskType:
    | 'nlp_classifier'
    | 'priority_classifier'
    | 'duplicate_detector'
    | 'hotspot_clustering'
    | 'volume_forecast'
    | 'vision_detector';
  datasetVersion: string;
  trainSize: number;
  testSize: number;
  metrics: Record<string, number | string | boolean | null | Record<string, unknown> | unknown[]>;
  baselineMetrics: Record<string, number | string | boolean | null>;
  isExperimental: boolean;
  notes: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientUid?: string;
  grievanceId: string;
  trackId?: string;
  title: string;
  titleTa: string;
  message: string;
  messageTa: string;
  type: 'status_update' | 'assignment' | 'resolution' | 'info_requested' | 'escalation' | 'ai_alert';
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole | 'SYSTEM';
  action: string;
  entityType?: string;
  entityId?: string;
  details: string;
  grievanceId?: string;
  metadata?: Record<string, unknown>;
}

export interface IntelligenceOverview {
  totals: {
    total: number;
    newToday: number;
    pending: number;
    inProgress: number;
    resolved: number;
    overdue: number;
    escalated: number;
    critical: number;
    avgResolutionHours: number | null;
    slaComplianceRate: number;
    citizenSatisfactionScore: number | null;
    duplicateCandidatesPending: number;
    hotspotsActive: number;
    pendingRecommendations: number;
    evidenceAlerts: number;
  };
  categoryBreakdown: Array<{ category: string; count: number; resolved: number }>;
  departmentPerformance: Array<{
    departmentId: string;
    name: string;
    nameTamil: string;
    total: number;
    pending: number;
    resolved: number;
    overdue: number;
    slaComplianceRate: number;
    avgResolutionHours: number | null;
  }>;
  monthlyTrends: Array<{ month: string; submitted: number; resolved: number }>;
  wardTrends: Array<{ district: string; ward: string; total: number; critical: number; riskLevel: string }>;
  riskDistribution: Array<{ level: string; count: number }>;
  dataSource: string;
  generatedAt: string;
}

export interface RAGCitation {
  docId: string;
  title: string;
  section: string;
  snippet: string;
  score: number;
}

export interface RAGAnswer {
  answer: string;
  language: 'en' | 'ta';
  grounded: boolean;
  citations: RAGCitation[];
  disclaimer: string;
  engine: string;
}

export interface SystemHealth {
  status: 'ok' | 'degraded';
  app: string;
  version: string;
  database: {
    driver: 'sqlite' | 'postgres';
    status: 'connected' | 'error';
    pathOrHost: string;
  };
  auth: {
    firebaseAdminConfigured: boolean;
    devAuthEnabled: boolean;
  };
  ai: {
    geminiConfigured: boolean;
    fastApiUrl: string;
    fastApiReachable: boolean;
  };
  uptimeSeconds: number;
  timestamp: string;
}
