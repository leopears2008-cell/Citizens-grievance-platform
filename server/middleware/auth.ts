import type express from 'express';
import { getApps, initializeApp, cert, getApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserRole } from '../../src/types';
import { config } from '../config';
import { getDb } from '../db';

let firebaseAdminAuth: ReturnType<typeof getAdminAuth> | null = null;
let firebaseAdminApp: ReturnType<typeof initializeApp> | null = null;

export function initializeFirebaseAdmin() {
  if (firebaseAdminApp) return;
  const raw = config.firebaseServiceAccountJson;
  if (!raw) {
    console.warn(
      '[auth] FIREBASE_SERVICE_ACCOUNT_JSON not configured. Firebase-protected API routes require ALLOW_DEV_AUTH=true (non-prod only) or valid Firebase credentials.'
    );
    return;
  }
  try {
    const serviceAccount = JSON.parse(raw);
    firebaseAdminApp = getApps().length ? getApp() : initializeApp({ credential: cert(serviceAccount) });
    firebaseAdminAuth = getAdminAuth(firebaseAdminApp);
  } catch {
    console.error('[auth] Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration.');
  }
}

export function isFirebaseAdminConfigured(): boolean {
  return Boolean(firebaseAdminAuth);
}

export function getAdminFirestoreDb() {
  const databaseId = config.firestoreDatabaseId || firebaseConfig.firestoreDatabaseId || '(default)';
  return firebaseAdminApp ? getAdminFirestore(firebaseAdminApp, databaseId) : null;
}

export interface AuthUser {
  uid: string;
  name: string;
  email?: string;
  phone?: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  role: UserRole;
  departmentId?: string;
  authSource: 'firebase' | 'dev';
}

export type AuthenticatedRequest = express.Request & {
  user?: AuthUser;
};

const ROLE_RANK: Record<UserRole, number> = {
  CITIZEN: 1,
  OFFICER: 2,
  ADMIN: 3,
  SUPER_ADMIN: 4,
};

async function resolveRole(uid: string, email: string | undefined, emailVerified: boolean): Promise<{ role: UserRole; departmentId?: string }> {
  const lower = (email || '').toLowerCase();

  // Check SQL profile first for assigned role
  try {
    const profile = await getDb().getProfileByUid(uid);
    if (profile && profile.active && profile.role) {
      if (lower && emailVerified && config.superAdminEmails.includes(lower)) {
        return { role: 'SUPER_ADMIN', departmentId: profile.departmentId };
      }
      if (lower && emailVerified && config.adminEmails.includes(lower) && ROLE_RANK[profile.role] < ROLE_RANK.ADMIN) {
        return { role: 'ADMIN', departmentId: profile.departmentId };
      }
      return { role: profile.role, departmentId: profile.departmentId };
    }
  } catch {
    // Database may not be initialized in unit tests using direct middleware
  }

  // Env allowlists (requires verified email!)
  if (lower && emailVerified) {
    if (config.superAdminEmails.includes(lower)) return { role: 'SUPER_ADMIN' };
    if (config.adminEmails.includes(lower)) return { role: 'ADMIN' };
    if (config.officerEmails.includes(lower)) return { role: 'OFFICER' };
  }

  // Legacy Firestore active admins registry check
  const fsDb = getAdminFirestoreDb();
  if (fsDb && emailVerified) {
    try {
      const adminSnap = await fsDb.collection('admins').doc(uid).get();
      if (adminSnap.exists && adminSnap.data()?.active === true) {
        return { role: 'ADMIN' };
      }
    } catch {
      // ignore Firestore lookup failure when SQL is primary
    }
  }

  return { role: 'CITIZEN' };
}

export async function authenticate(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
  // Explicit non-production dev auth header (for local automated testing ONLY when ALLOW_DEV_AUTH=true)
  if (config.allowDevAuth) {
    const devUid = req.get('x-dev-user-id');
    if (devUid) {
      const rawRole = (req.get('x-dev-user-role') || 'CITIZEN').toUpperCase() as UserRole;
      const role: UserRole = ['CITIZEN', 'OFFICER', 'ADMIN', 'SUPER_ADMIN'].includes(rawRole)
        ? rawRole
        : 'CITIZEN';
      req.user = {
        uid: devUid.slice(0, 128),
        name: (req.get('x-dev-user-name') || 'Local Test User').slice(0, 120),
        email: req.get('x-dev-user-email') || undefined,
        phone: req.get('x-dev-user-phone') || undefined,
        emailVerified: true,
        phoneVerified: Boolean(req.get('x-dev-user-phone')),
        role,
        departmentId: req.get('x-dev-department-id') || undefined,
        authSource: 'dev',
      };
      return next();
    }
  }

  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!firebaseAdminAuth) {
    return res.status(503).json({
      error: 'Authentication service is not configured. Configure FIREBASE_SERVICE_ACCOUNT_JSON on the server.',
    });
  }
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is required.' });
  }
  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    const emailVerified = Boolean(decoded.email_verified);
    const phoneVerified = Boolean(decoded.phone_number);
    const resolved = await resolveRole(decoded.uid, decoded.email, emailVerified);
    req.user = {
      uid: decoded.uid,
      name: (decoded.name as string) || decoded.email?.split('@')[0] || 'Citizen',
      email: decoded.email,
      phone: decoded.phone_number,
      emailVerified,
      phoneVerified,
      role: resolved.role,
      departmentId: resolved.departmentId,
      authSource: 'firebase',
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRole(minimumRole: UserRole) {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (ROLE_RANK[req.user.role] < ROLE_RANK[minimumRole]) {
      return res.status(403).json({ error: `Insufficient permissions. Requires ${minimumRole} access.` });
    }
    return next();
  };
}

export function requireAuthenticatedRole(minimumRole: UserRole) {
  const roleGuard = requireRole(minimumRole);
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) =>
    authenticate(req, res, () => roleGuard(req, res, next));
}
