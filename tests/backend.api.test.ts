import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Configure isolated temp SQLite database + non-production dev auth BEFORE importing server modules
const tempDbPath = path.join(os.tmpdir(), `theervu-test-${Date.now()}.db`);
process.env.NODE_ENV = 'test';
process.env.ALLOW_DEV_AUTH = 'true';
process.env.SQLITE_DB_PATH = tempDbPath;
process.env.DATABASE_URL = '';

let server: http.Server;
let baseUrl: string;
let closeDatabaseFn: () => Promise<void>;

async function apiFetch(pathname: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, options);
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, body, headers: res.headers };
}

function devHeaders(uid: string, role: 'CITIZEN' | 'OFFICER' | 'ADMIN' | 'SUPER_ADMIN', extra: Record<string, string> = {}) {
  return {
    'Content-Type': 'application/json',
    'X-Dev-User-Id': uid,
    'X-Dev-User-Role': role,
    'X-Dev-User-Name': `Test ${role}`,
    'X-Dev-User-Email': `${uid}@example.test`,
    ...extra,
  };
}

describe('THEERVU AI 2.0 — Backend API, RBAC, Persistence & Intelligence Tests', () => {
  before(async () => {
    const { createApp } = await import('../server');
    const dbMod = await import('../server/db');
    closeDatabaseFn = dbMod.closeDatabase;
    await dbMod.initDatabase();
    const app = createApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDatabaseFn();
    try {
      fs.unlinkSync(tempDbPath);
      fs.unlinkSync(`${tempDbPath}-wal`);
      fs.unlinkSync(`${tempDbPath}-shm`);
    } catch {
      // ignore cleanup errors
    }
  });

  it('GET /healthz reports connected sqlite database', async () => {
    const res = await apiFetch('/healthz');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database.driver, 'sqlite');
    assert.equal(res.body.database.status, 'connected');
  });

  it('GET /api/departments returns seeded reference departments', async () => {
    const res = await apiFetch('/api/departments');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.ok(res.body.length >= 8);
    assert.ok(res.body.some((d: any) => d.id === 'dept-water'));
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await apiFetch('/api/grievances');
    assert.ok(res.status === 401 || res.status === 503);
    const overview = await apiFetch('/api/intelligence/overview');
    assert.ok(overview.status === 401 || overview.status === 503);
  });

  it('understands Tanglish water pipe leak complaint without inventing location', async () => {
    const res = await apiFetch('/api/intelligence/understand', {
      method: 'POST',
      headers: devHeaders('citizen-1', 'CITIZEN'),
      body: JSON.stringify({ text: 'Enga street la 3 days ah water pipe leak aaguthu.' }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.language, 'Tanglish');
    assert.equal(res.body.category, 'Water Supply');
    assert.equal(res.body.departmentId, 'dept-water');
    assert.equal(res.body.location, '');
    assert.ok(String(res.body.entities?.duration || '').includes('3'));
  });

  let createdTrackId = '';
  let secondTrackId = '';

  it('creates real persisted grievance, flags duplicate without deleting original, and isolates citizen access', async () => {
    const first = await apiFetch('/api/grievances', {
      method: 'POST',
      headers: devHeaders('citizen-a', 'CITIZEN'),
      body: JSON.stringify({
        citizenName: 'Citizen A',
        language: 'Tanglish',
        originalTranscript: 'Water pipe leaking heavily on Anna Nagar 4th street for 3 days',
        category: 'Water Supply',
        priority: 'High',
        location: {
          address: 'Anna Nagar 4th Street',
          district: 'Chennai',
          wardNumber: 'W102',
          lat: 13.085,
          lng: 80.21,
        },
        locationConsent: true,
      }),
    });
    assert.equal(first.status, 201);
    assert.match(first.body.trackId, /^GRV-\d{4}-[A-F0-9]{8}$/);
    createdTrackId = first.body.trackId;

    // Second similar complaint near same spot
    const second = await apiFetch('/api/grievances', {
      method: 'POST',
      headers: devHeaders('citizen-b', 'CITIZEN'),
      body: JSON.stringify({
        citizenName: 'Citizen B',
        language: 'English',
        originalTranscript: 'Water pipe leak on Anna Nagar 4th street still ongoing',
        category: 'Water Supply',
        priority: 'High',
        location: {
          address: 'Anna Nagar 4th Street',
          district: 'Chennai',
          wardNumber: 'W102',
          lat: 13.0853,
          lng: 80.2102,
        },
        locationConsent: true,
      }),
    });
    assert.equal(second.status, 201);
    secondTrackId = second.body.trackId;

    // Citizen B must NOT read Citizen A's complaint
    const crossRead = await apiFetch(`/api/grievances/${createdTrackId}`, {
      headers: devHeaders('citizen-b', 'CITIZEN'),
    });
    assert.equal(crossRead.status, 403);

    // Citizen CANNOT escalate or update status
    const citizenStatusAttempt = await apiFetch(`/api/grievances/${createdTrackId}/status`, {
      method: 'PATCH',
      headers: devHeaders('citizen-a', 'CITIZEN'),
      body: JSON.stringify({ status: 'Resolved', remarks: 'Trying to self-resolve' }),
    });
    assert.equal(citizenStatusAttempt.status, 403);

    // Both originals preserved & duplicate candidate stored for Admin review
    const dups = await apiFetch('/api/intelligence/duplicates/candidates', {
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(dups.status, 200);
    assert.ok(dups.body.length >= 1);
  });

  it('supports officer workflow, status lifecycle enforcement, escalation, and citizen feedback reopen', async () => {
    // Officer creates department officer record (Admin)
    const officerRes = await apiFetch('/api/officers', {
      method: 'POST',
      headers: devHeaders('admin-1', 'ADMIN'),
      body: JSON.stringify({
        employeeCode: 'EMP-001',
        name: 'Field Engineer One',
        departmentId: 'dept-water',
        designation: 'Assistant Engineer',
        zone: 'Zone 5',
      }),
    });
    assert.equal(officerRes.status, 201);

    // Assign officer (Admin)
    const assign = await apiFetch(`/api/grievances/${createdTrackId}/assign`, {
      method: 'PATCH',
      headers: devHeaders('admin-1', 'ADMIN'),
      body: JSON.stringify({ officerId: officerRes.body.id }),
    });
    assert.equal(assign.status, 200);
    assert.equal(assign.body.status, 'Assigned');

    // Officer progresses status -> In Progress -> Resolved
    const prog = await apiFetch(`/api/grievances/${createdTrackId}/status`, {
      method: 'PATCH',
      headers: devHeaders('officer-1', 'OFFICER', { 'X-Dev-Department-Id': 'dept-water' }),
      body: JSON.stringify({ status: 'In Progress', remarks: 'Repair crew dispatched.' }),
    });
    assert.equal(prog.status, 200);
    assert.equal(prog.body.status, 'In Progress');

    // Wrong-department officer is blocked (403)
    const wrongDept = await apiFetch(`/api/grievances/${createdTrackId}/status`, {
      method: 'PATCH',
      headers: devHeaders('officer-2', 'OFFICER', { 'X-Dev-Department-Id': 'dept-roads' }),
      body: JSON.stringify({ status: 'Resolved', remarks: 'Cross-department attempt' }),
    });
    assert.equal(wrongDept.status, 403);

    const resolved = await apiFetch(`/api/grievances/${createdTrackId}/status`, {
      method: 'PATCH',
      headers: devHeaders('officer-1', 'OFFICER', { 'X-Dev-Department-Id': 'dept-water' }),
      body: JSON.stringify({ status: 'Resolved', remarks: 'Pipe joint replaced and tested.' }),
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.status, 'Resolved');

    // Citizen unsatisfied feedback automatically reopens grievance
    const fb = await apiFetch(`/api/grievances/${createdTrackId}/feedback`, {
      method: 'POST',
      headers: devHeaders('citizen-a', 'CITIZEN'),
      body: JSON.stringify({ rating: 2, comment: 'Minor drip still visible', isResolvedSatisfied: false }),
    });
    assert.equal(fb.status, 200);
    assert.equal(fb.body.status, 'Reopened');

    // Admin cannot access SUPER_ADMIN user role list
    const adminUsersAttempt = await apiFetch('/api/users', {
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(adminUsersAttempt.status, 403);

    // Super Admin can access user list & system health
    const superUsers = await apiFetch('/api/users', {
      headers: devHeaders('super-1', 'SUPER_ADMIN'),
    });
    assert.equal(superUsers.status, 200);
    assert.ok(superUsers.body.length >= 1);
  });

  it('computes hotspots, experimental forecast, AI recommendations, overview, and CSV export', async () => {
    const hotspots = await apiFetch('/api/intelligence/hotspots?refresh=true', {
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(hotspots.status, 200);
    assert.ok(hotspots.body.hotspots.length >= 1);

    const forecast = await apiFetch('/api/intelligence/predict', {
      method: 'POST',
      headers: devHeaders('admin-1', 'ADMIN'),
      body: JSON.stringify({ horizonDays: 7, scopeType: 'city', scopeValue: 'All' }),
    });
    assert.equal(forecast.status, 200);
    assert.equal(forecast.body.isExperimental, true);
    assert.equal(forecast.body.predictions.length, 7);

    const recs = await apiFetch('/api/recommendations/generate', {
      method: 'POST',
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(recs.status, 201);
    if (recs.body.created.length > 0) {
      const approve = await apiFetch(`/api/intelligence/recommendations/${recs.body.created[0].id}/approve`, {
        method: 'PATCH',
        headers: devHeaders('admin-1', 'ADMIN'),
        body: JSON.stringify({ decision: 'approved', notes: 'Verified by supervisor' }),
      });
      assert.equal(approve.status, 200);
      assert.equal(approve.body.status, 'approved');
    }

    const overview = await apiFetch('/api/intelligence/overview', {
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(overview.status, 200);
    assert.equal(overview.body.totals.total, 2);

    const csv = await apiFetch('/api/grievances/export/csv', {
      headers: devHeaders('admin-1', 'ADMIN'),
    });
    assert.equal(csv.status, 200);
    assert.ok(String(csv.body).includes(createdTrackId));
    assert.ok(String(csv.body).includes(secondTrackId));
  });

  it('RAG assistant gives grounded citations for valid queries and abstains on unsupported topics', async () => {
    const grounded = await apiFetch('/api/intelligence/rag/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'How can I report road damage?', language: 'en' }),
    });
    assert.equal(grounded.status, 200);
    assert.equal(grounded.body.grounded, true);
    assert.ok(grounded.body.citations.length >= 1);

    const abstain = await apiFetch('/api/intelligence/rag/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who won the cricket world cup in 1983?', language: 'en' }),
    });
    assert.equal(abstain.status, 200);
    assert.equal(abstain.body.grounded, false);
    assert.equal(abstain.body.citations.length, 0);
  });

  it('rejects invalid grievance payloads via Zod validation', async () => {
    const bad = await apiFetch('/api/grievances', {
      method: 'POST',
      headers: devHeaders('citizen-a', 'CITIZEN'),
      body: JSON.stringify({ citizenName: '', category: 'NotReal' }),
    });
    assert.equal(bad.status, 400);
  });
});
