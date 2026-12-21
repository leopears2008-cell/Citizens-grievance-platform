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
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  UserRole,
} from '../../src/types';

export interface GrievanceFilters {
  search?: string;
  category?: string;
  status?: string;
  priority?: string;
  departmentId?: string;
  district?: string;
  citizenUid?: string;
  assignedOfficerId?: string;
  limit?: number;
  offset?: number;
}

export interface CreateGrievanceInput {
  trackId: string;
  citizenUid: string;
  verificationMethod: 'phone' | 'email' | 'dev';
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
  location: Grievance['location'];
  locationConsent?: boolean;
  attachments?: Grievance['attachments'];
  entities?: Grievance['entities'];
  estimatedDays: number;
  targetResolutionDate: string;
}

export interface EvidenceRecord {
  id: string;
  grievanceId: string;
  evidenceStage: 'initial' | 'inspection' | 'resolution' | 'document';
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageBucket: string;
  storagePath: string;
  sha256Hash?: string;
  uploadedByUid: string;
  uploadedByRole: UserRole;
  createdAt: string;
}

export interface DatabaseRepository {
  readonly driver: 'sqlite' | 'postgres';
  readonly locationLabel: string;
  init(): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;

  // Profiles
  upsertProfile(input: {
    externalUid: string;
    role?: UserRole;
    fullName: string;
    email?: string;
    phone?: string;
    emailVerified?: boolean;
    phoneVerified?: boolean;
    preferredLanguage?: 'en' | 'ta';
    departmentId?: string;
    district?: string;
    wardNumber?: string;
  }): Promise<UserProfile>;
  getProfileByUid(externalUid: string): Promise<UserProfile | null>;
  listProfiles(role?: UserRole): Promise<UserProfile[]>;
  updateProfileRole(externalUid: string, role: UserRole, active: boolean, departmentId?: string): Promise<UserProfile | null>;

  // Departments
  listDepartments(): Promise<Department[]>;
  upsertDepartment(input: {
    id: string;
    code: string;
    name: string;
    nameTamil?: string;
    description?: string;
    headName?: string;
    contactNumber?: string;
    email?: string;
    slaDays?: number;
    iconName?: string;
    active?: boolean;
  }): Promise<Department>;

  // Officers
  listOfficers(departmentId?: string): Promise<Officer[]>;
  getOfficerById(id: string): Promise<Officer | null>;
  createOfficer(input: {
    externalUid?: string;
    employeeCode: string;
    name: string;
    nameTamil?: string;
    departmentId: string;
    designation: string;
    zone?: string;
    district?: string;
    phone?: string;
    email?: string;
    maxActiveLoad?: number;
  }): Promise<Officer>;

  // Grievances
  createGrievance(input: CreateGrievanceInput): Promise<Grievance>;
  getGrievanceByTrackOrId(idOrTrackId: string): Promise<Grievance | null>;
  listGrievances(filters?: GrievanceFilters): Promise<Grievance[]>;
  updateGrievanceStatus(input: {
    idOrTrackId: string;
    status: GrievanceStatus;
    updatedByUid: string;
    updatedByName: string;
    role: UserRole;
    remarks: string;
    remarksTa?: string;
    evidenceUrl?: string;
  }): Promise<Grievance | null>;
  assignOfficer(input: {
    idOrTrackId: string;
    officerId: string;
    updatedByUid: string;
    updatedByName: string;
    role: UserRole;
  }): Promise<Grievance | null>;
  escalateGrievance(input: {
    idOrTrackId: string;
    reason: string;
    updatedByUid: string;
    updatedByName: string;
    role: UserRole;
  }): Promise<Grievance | null>;
  submitFeedback(input: {
    idOrTrackId: string;
    citizenUid: string;
    rating: number;
    comment: string;
    isResolvedSatisfied: boolean;
  }): Promise<Grievance | null>;

  // Evidence
  createEvidenceRecord(input: Omit<EvidenceRecord, 'id' | 'createdAt'>): Promise<EvidenceRecord>;
  listEvidenceByGrievance(grievanceDbId: string): Promise<EvidenceRecord[]>;

  // Notifications
  createNotification(input: {
    recipientUid: string;
    grievanceDbId?: string;
    trackId?: string;
    title: string;
    titleTa?: string;
    message: string;
    messageTa?: string;
    type: NotificationItem['type'];
  }): Promise<NotificationItem>;
  listNotifications(recipientUid: string, limit?: number): Promise<NotificationItem[]>;
  markNotificationRead(id: string, recipientUid: string): Promise<boolean>;

  // Duplicate candidates
  saveDuplicateCandidate(input: Omit<DuplicateCandidateRecord, 'id' | 'createdAt' | 'reviewedAt'>): Promise<DuplicateCandidateRecord>;
  listDuplicateCandidates(status?: string): Promise<DuplicateCandidateRecord[]>;
  reviewDuplicateCandidate(id: string, status: 'confirmed_duplicate' | 'dismissed', reviewerUid: string): Promise<DuplicateCandidateRecord | null>;

  // Hotspots
  replaceHotspots(hotspots: Array<Omit<CivicHotspot, 'id' | 'computedAt'>>): Promise<CivicHotspot[]>;
  listHotspots(district?: string): Promise<CivicHotspot[]>;

  // Predictions
  savePredictions(predictions: Array<Omit<AIPrediction, 'id' | 'createdAt'>>): Promise<AIPrediction[]>;
  listPredictions(scopeType?: string, scopeValue?: string): Promise<AIPrediction[]>;

  // Recommendations
  createRecommendation(input: {
    grievanceDbId?: string | null;
    recommendationType: AIRecommendation['recommendationType'];
    title: string;
    rationale: string;
    suggestedPayload: Record<string, unknown>;
    confidence: number;
  }): Promise<AIRecommendation>;
  listRecommendations(status?: string): Promise<AIRecommendation[]>;
  reviewRecommendation(input: {
    id: string;
    status: 'approved' | 'rejected' | 'applied';
    reviewerUid: string;
    reviewerRole: UserRole;
    notes?: string;
  }): Promise<AIRecommendation | null>;

  // AI Evidence Results
  saveEvidenceResult(input: Omit<AIEvidenceResult, 'id' | 'createdAt' | 'reviewedAt'>): Promise<AIEvidenceResult>;
  listEvidenceResults(grievanceDbId?: string): Promise<AIEvidenceResult[]>;
  reviewEvidenceResult(input: {
    id: string;
    status: 'verified' | 'flagged' | 'rejected';
    reviewerUid: string;
    notes?: string;
  }): Promise<AIEvidenceResult | null>;

  // Model Runs
  saveModelRun(input: Omit<AIModelRun, 'id' | 'createdAt'>): Promise<AIModelRun>;
  listModelRuns(limit?: number): Promise<AIModelRun[]>;

  // Audit Logs
  addAuditLog(input: {
    userUid: string;
    userName: string;
    userRole: UserRole | 'SYSTEM';
    action: string;
    entityType?: string;
    entityId?: string;
    grievanceDbId?: string;
    details: string;
    metadata?: Record<string, unknown>;
    ipAddress?: string;
  }): Promise<AuditLog>;
  listAuditLogs(limit?: number): Promise<AuditLog[]>;

  // Platform Config
  getConfig(key: string): Promise<Record<string, unknown> | null>;
  listConfig(): Promise<Record<string, unknown>>;
  setConfig(key: string, value: Record<string, unknown>, updatedByUid: string): Promise<void>;
}
