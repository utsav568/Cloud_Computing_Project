// CampusDrive Automated Test Suite (Node.js built-in test runner)
// Exercises the REAL Express application, middleware, validation, quota math,
// per-tenant concurrency mutex, SHA-256 deduplication, 3-version eviction,
// 10-minute share link expiry, tenant isolation, RBAC, activity logging,
// and /health endpoint against a faithful in-memory Supabase adapter.
//
// NOTE: These are automated integration tests using an in-memory DB/Storage
// double so they run reliably even without live Supabase credentials.
// Live cloud persistence tests require configured Supabase credentials.

process.env.NODE_ENV = 'test';
process.env.ROLL_NUMBER = '2300320100001';
process.env.SUPABASE_URL = 'https://mock-test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
process.env.SUPABASE_STORAGE_BUCKET = 'campusdrive';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

// Build faithful in-memory Supabase fake supporting the query builder methods used by CampusDrive
function createMockSupabase() {
  const tables = {
    profiles: [],
    tenants: [],
    tenant_members: [],
    invitations: [],
    files: [],
    file_versions: [],
    share_links: [],
    activity_logs: [],
  };
  const authUsers = new Map(); // id -> { id, email, password }
  const tokens = new Map(); // token -> userId
  const storageObjects = new Map(); // path -> Buffer

  function deepClone(v) {
    return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }

  function hydrateJoin(table, row, selectSpec) {
    const out = deepClone(row);
    if (!selectSpec) return out;
    if (table === 'tenant_members' && selectSpec.includes('tenants (')) {
      out.tenants = deepClone(tables.tenants.find((t) => t.id === row.tenant_id)) || null;
    }
    if (table === 'tenant_members' && selectSpec.includes('profiles (')) {
      out.profiles = deepClone(tables.profiles.find((p) => p.id === row.user_id)) || null;
    }
    if (table === 'files' && selectSpec.includes('profiles:uploaded_by')) {
      out.profiles = deepClone(tables.profiles.find((p) => p.id === row.uploaded_by)) || null;
    }
    if (table === 'file_versions' && selectSpec.includes('profiles:uploaded_by')) {
      out.profiles = deepClone(tables.profiles.find((p) => p.id === row.uploaded_by)) || null;
    }
    if (table === 'activity_logs' && selectSpec.includes('profiles (')) {
      out.profiles = deepClone(tables.profiles.find((p) => p.id === row.user_id)) || null;
    }
    if (table === 'share_links' && selectSpec.includes('files (')) {
      out.files = deepClone(tables.files.find((f) => f.id === row.file_id)) || null;
    }
    if (table === 'share_links' && selectSpec.includes('profiles:created_by')) {
      out.profiles = deepClone(tables.profiles.find((p) => p.id === row.created_by)) || null;
    }
    return out;
  }

  function cascadeDeleteFile(fileId) {
    tables.file_versions = tables.file_versions.filter((v) => v.file_id !== fileId);
    tables.share_links = tables.share_links.filter((s) => s.file_id !== fileId);
  }

  function makeQuery(table) {
    let op = 'select';
    let selectSpec = '*';
    let insertPayload = null;
    let updatePayload = null;
    const filters = [];
    let orderSpec = null;
    let limitNum = null;

    const api = {
      select(spec = '*') {
        if (op === 'select') selectSpec = spec;
        else selectSpec = spec;
        return api;
      },
      insert(payload) {
        op = 'insert';
        insertPayload = payload;
        return api;
      },
      update(payload) {
        op = 'update';
        updatePayload = payload;
        return api;
      },
      delete() {
        op = 'delete';
        return api;
      },
      eq(col, val) {
        filters.push((r) => r[col] === val);
        return api;
      },
      ilike(col, val) {
        filters.push((r) => String(r[col] || '').toLowerCase() === String(val || '').toLowerCase());
        return api;
      },
      in(col, arr) {
        filters.push((r) => arr.includes(r[col]));
        return api;
      },
      order(col, { ascending = true } = {}) {
        orderSpec = { col, ascending };
        return api;
      },
      limit(n) {
        limitNum = n;
        return api;
      },
      maybeSingle() {
        const res = execute();
        if (res.error) return Promise.resolve(res);
        const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
        return Promise.resolve({ data: row, error: null });
      },
      single() {
        const res = execute();
        if (res.error) return Promise.resolve(res);
        const row = Array.isArray(res.data) ? res.data[0] : res.data;
        if (!row) return Promise.resolve({ data: null, error: { message: 'Row not found' } });
        return Promise.resolve({ data: row, error: null });
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };

    function execute() {
      const store = tables[table];
      if (!store) return { data: null, error: { message: `Unknown table: ${table}` } };

      if (op === 'insert') {
        const rows = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
        const inserted = rows.map((item) => {
          const rec = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at || new Date().toISOString(),
            ...deepClone(item),
          };
          if (table === 'tenants') {
            rec.storage_quota_bytes = rec.storage_quota_bytes ?? 15728640;
          }
          if (table === 'invitations') {
            rec.is_active = rec.is_active ?? true;
            rec.uses_count = rec.uses_count ?? 0;
          }
          if (table === 'share_links') {
            rec.downloads_count = rec.downloads_count ?? 0;
            rec.revoked_at = rec.revoked_at ?? null;
          }
          if (table === 'files') {
            rec.download_count = rec.download_count ?? 0;
          }
          store.push(rec);
          return hydrateJoin(table, rec, selectSpec);
        });
        return { data: Array.isArray(insertPayload) ? inserted : inserted[0], error: null };
      }

      const matched = store.filter((row) => filters.every((fn) => fn(row)));

      if (op === 'update') {
        const updated = matched.map((row) => {
          Object.assign(row, deepClone(updatePayload));
          return hydrateJoin(table, row, selectSpec);
        });
        return { data: updated, error: null };
      }

      if (op === 'delete') {
        const toRemove = new Set(matched.map((r) => r.id));
        if (table === 'files') {
          for (const id of toRemove) cascadeDeleteFile(id);
        }
        tables[table] = store.filter((r) => !toRemove.has(r.id));
        return { data: matched, error: null };
      }

      let rows = matched.map((r) => hydrateJoin(table, r, selectSpec));
      if (orderSpec) {
        const { col, ascending } = orderSpec;
        rows.sort((a, b) => {
          if (a[col] < b[col]) return ascending ? -1 : 1;
          if (a[col] > b[col]) return ascending ? 1 : -1;
          return 0;
        });
      }
      if (limitNum !== null) rows = rows.slice(0, limitNum);
      return { data: rows, error: null };
    }

    return api;
  }

  const client = {
    _tables: tables,
    _storageObjects: storageObjects,
    from: (table) => makeQuery(table),
    auth: {
      admin: {
        async createUser({ email, password, user_metadata }) {
          for (const u of authUsers.values()) {
            if (u.email === email) return { data: null, error: { message: 'User already registered' } };
          }
          const id = crypto.randomUUID();
          const user = { id, email, password, user_metadata };
          authUsers.set(id, user);
          return { data: { user: { id, email, user_metadata } }, error: null };
        },
        async deleteUser(id) {
          authUsers.delete(id);
          return { data: {}, error: null };
        },
        async getUser(token) {
          const userId = tokens.get(token);
          if (!userId || !authUsers.has(userId)) {
            return { data: null, error: { message: 'Invalid token' } };
          }
          const u = authUsers.get(userId);
          return { data: { user: { id: u.id, email: u.email, user_metadata: u.user_metadata } }, error: null };
        },
        async signOut(token) {
          tokens.delete(token);
          return { error: null };
        },
      },
      async getUser(token) {
        const userId = tokens.get(token);
        if (!userId || !authUsers.has(userId)) {
          return { data: null, error: { message: 'Invalid token' } };
        }
        const u = authUsers.get(userId);
        return { data: { user: { id: u.id, email: u.email, user_metadata: u.user_metadata } }, error: null };
      },
      async signInWithPassword({ email, password }) {
        for (const u of authUsers.values()) {
          if (u.email === email && u.password === password) {
            const access_token = `tok_${crypto.randomBytes(12).toString('hex')}`;
            tokens.set(access_token, u.id);
            return {
              data: { user: { id: u.id, email: u.email, user_metadata: u.user_metadata }, session: { access_token } },
              error: null,
            };
          }
        }
        return { data: null, error: { message: 'Invalid login credentials' } };
      },
    },
    storage: {
      async getBucket(name) {
        return { data: { id: name, name, public: false }, error: null };
      },
      from() {
        return {
          async upload(path, buffer) {
            storageObjects.set(path, Buffer.from(buffer));
            return { data: { path }, error: null };
          },
          async download(path) {
            const buf = storageObjects.get(path);
            if (!buf) return { data: null, error: { message: 'Object not found' } };
            return {
              data: { arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) },
              error: null,
            };
          },
          async remove(paths) {
            for (const p of paths) storageObjects.delete(p);
            return { data: paths, error: null };
          },
        };
      },
    },
  };

  return client;
}

// Inject mock Supabase before loading Express app
const mockSupabase = createMockSupabase();
const supabaseModulePath = require.resolve('../src/config/supabase');
require.cache[supabaseModulePath] = {
  id: supabaseModulePath,
  filename: supabaseModulePath,
  loaded: true,
  exports: { supabaseAdmin: mockSupabase, supabaseAuth: mockSupabase },
};

const { createApp } = require('../src/app');
const { TENANT_QUOTA_BYTES, SHARE_LINK_TTL_MS, MAX_FILE_VERSIONS } = require('../src/config/systemConfig');

async function uploadMultipart(baseUrl, { token, tenantId, filename, mimeType, buffer, fileId }) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  form.append('file', blob, filename);
  if (fileId) form.append('fileId', fileId);

  const res = await fetch(`${baseUrl}/api/files`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'x-tenant-id': tenantId,
    },
    body: form,
  });
  return { status: res.status, headers: res.headers, body: await res.json() };
}

describe('CampusDrive Full System Test Suite', () => {
  let server;
  let baseUrl;
  let ownerToken, memberToken, outsiderToken;
  let tenantA, tenantB;
  let uploadedFileId, versionIds = [];
  let shareToken;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('1. GET /health returns status ok, roll_no, problem=3, commit', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.roll_no, '2300320100001');
    assert.equal(body.problem, 3);
    assert.ok(body.commit);
    assert.equal(body.database, 'connected');
    assert.equal(body.storage, 'connected');
  });

  it('2. GET /api/config exposes exact central system parameters', async () => {
    const res = await fetch(`${baseUrl}/api/config`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.tenantQuotaBytes, 15728640);
    assert.equal(body.shareLinkTTLMinutes, 10);
    assert.equal(body.maxFileVersions, 3);
    assert.deepEqual(body.allowedExtensions, ['pdf', 'png', 'jpg', 'docx']);
  });

  it('3. Signup and login work for Owner, Member, and Outsider', async () => {
    const s1 = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Aarav Owner', email: 'owner@abes.ac.in', password: 'password123' }),
    });
    assert.equal(s1.status, 201);
    const d1 = await s1.json();
    assert.ok(d1.token);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@abes.ac.in', password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);
    ownerToken = (await loginRes.json()).token;

    const s2 = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Diya Member', email: 'member@abes.ac.in', password: 'password123' }),
    });
    memberToken = (await s2.json()).token;

    const s3 = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Rohan Outsider', email: 'outsider@abes.ac.in', password: 'password123' }),
    });
    outsiderToken = (await s3.json()).token;

    assert.ok(ownerToken && memberToken && outsiderToken);
  });

  it('4. Unauthorized access without token is rejected with 401', async () => {
    const res = await fetch(`${baseUrl}/api/tenants`);
    assert.equal(res.status, 401);
  });

  it('5. Tenant creation assigns creator as owner with unique invite code', async () => {
    const rA = await fetch(`${baseUrl}/api/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ name: 'CSE Cloud Club' }),
    });
    assert.equal(rA.status, 201);
    tenantA = (await rA.json()).tenant;
    assert.equal(tenantA.role, 'owner');
    assert.equal(tenantA.storageQuotaBytes, TENANT_QUOTA_BYTES);
    assert.match(tenantA.inviteCode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const rB = await fetch(`${baseUrl}/api/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${outsiderToken}` },
      body: JSON.stringify({ name: 'ECE Robotics Club' }),
    });
    tenantB = (await rB.json()).tenant;
    assert.notEqual(tenantA.id, tenantB.id);
  });

  it('6. Joining workspace using invitation code assigns MEMBER role', async () => {
    const res = await fetch(`${baseUrl}/api/tenants/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
      body: JSON.stringify({ inviteCode: tenantA.inviteCode }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.tenant.id, tenantA.id);
    assert.equal(body.tenant.role, 'member');
  });

  it('7. Valid PDF upload succeeds and stores object in cloud storage (not disk)', async () => {
    const pdfBuf = Buffer.from('%PDF-1.4\n(ABES Cloud Computing Hackathon CampusDrive Notes) Tj\n');
    const up = await uploadMultipart(baseUrl, {
      token: ownerToken,
      tenantId: tenantA.id,
      filename: 'notes.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf,
    });
    assert.equal(up.status, 201);
    uploadedFileId = up.body.file.id;
    assert.equal(up.body.file.currentVersionNumber, 1);
    assert.equal(mockSupabase._storageObjects.size, 1);
  });

  it('8. Invalid file type (.exe / .txt) is rejected with HTTP 400', async () => {
    const up = await uploadMultipart(baseUrl, {
      token: ownerToken,
      tenantId: tenantA.id,
      filename: 'malware.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZfake'),
    });
    assert.equal(up.status, 400);
  });

  it('9. Version creation keeps strictly latest 3 versions & auto-deletes oldest', async () => {
    for (let v = 2; v <= 4; v += 1) {
      const up = await uploadMultipart(baseUrl, {
        token: ownerToken,
        tenantId: tenantA.id,
        filename: 'notes.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(`%PDF-1.4 version ${v} content ${'X'.repeat(50 * v)}`),
      });
      assert.equal(up.status, 200);
      assert.equal(up.body.file.currentVersionNumber, v);
      if (v === 4) {
        assert.deepEqual(up.body.removedOldVersions, [1]);
      }
    }

    const vRes = await fetch(`${baseUrl}/api/files/${uploadedFileId}/versions`, {
      headers: { Authorization: `Bearer ${ownerToken}`, 'x-tenant-id': tenantA.id },
    });
    const vBody = await vRes.json();
    assert.equal(vBody.versions.length, MAX_FILE_VERSIONS);
    assert.deepEqual(
      vBody.versions.map((v) => v.versionNumber),
      [4, 3, 2]
    );
    versionIds = vBody.versions.map((v) => v.id);
    // Ensure old v1 object was actually removed from cloud storage
    assert.equal(mockSupabase._storageObjects.size, 3);
  });

  it('10. RBAC: Member cannot restore version (403) or delete file (403), Owner can restore', async () => {
    const mRestore = await fetch(`${baseUrl}/api/files/${uploadedFileId}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
        'x-tenant-id': tenantA.id,
      },
      body: JSON.stringify({ versionId: versionIds[2] }),
    });
    assert.equal(mRestore.status, 403);

    const mDelete = await fetch(`${baseUrl}/api/files/${uploadedFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${memberToken}`, 'x-tenant-id': tenantA.id },
    });
    assert.equal(mDelete.status, 403);

    const oRestore = await fetch(`${baseUrl}/api/files/${uploadedFileId}/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantA.id,
      },
      body: JSON.stringify({ versionId: versionIds[2] }),
    });
    assert.equal(oRestore.status, 200);
    assert.equal((await oRestore.json()).currentVersionNumber, 2);
  });

  it('11. Bonus: SHA-256 deduplication avoids duplicate storage inside same tenant', async () => {
    const duplicateBuf = Buffer.from(`%PDF-1.4 dedup payload ${'A'.repeat(2048)}`);
    const beforeUsage = await (
      await fetch(`${baseUrl}/api/tenants/${tenantA.id}/usage`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    ).json();

    const first = await uploadMultipart(baseUrl, {
      token: ownerToken,
      tenantId: tenantA.id,
      filename: 'original.pdf',
      mimeType: 'application/pdf',
      buffer: duplicateBuf,
    });
    assert.equal(first.body.deduplicated, false);

    const second = await uploadMultipart(baseUrl, {
      token: ownerToken,
      tenantId: tenantA.id,
      filename: 'copy.pdf',
      mimeType: 'application/pdf',
      buffer: duplicateBuf,
    });
    assert.equal(second.body.deduplicated, true);
    assert.equal(second.headers.get('x-deduplicated'), 'true');
    // Physical storage grew by exactly 1x duplicateBuf, NOT 2x!
    assert.equal(second.body.usage.usedBytes, beforeUsage.usedBytes + duplicateBuf.length);
    assert.equal(second.body.usage.deduplicatedSavedBytes, duplicateBuf.length);
  });

  it('12. Strict tenant isolation: Outsider cannot access Tenant A files, usage, or logs', async () => {
    const usageRes = await fetch(`${baseUrl}/api/tenants/${tenantA.id}/usage`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    assert.equal(usageRes.status, 403);

    const filesRes = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${outsiderToken}`, 'x-tenant-id': tenantA.id },
    });
    assert.equal(filesRes.status, 403);

    // Outsider passing their own tenantB ID cannot fetch tenantA's fileId
    const crossFile = await fetch(`${baseUrl}/api/files/${uploadedFileId}`, {
      headers: { Authorization: `Bearer ${outsiderToken}`, 'x-tenant-id': tenantB.id },
    });
    assert.equal(crossFile.status, 404);

    const logsRes = await fetch(`${baseUrl}/api/tenants/${tenantA.id}/activities`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    assert.equal(logsRes.status, 403);
  });

  it('13. 10-minute share link downloads valid, returns 404 invalid, 410 expired', async () => {
    const shareRes = await fetch(`${baseUrl}/api/files/${uploadedFileId}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'x-tenant-id': tenantA.id },
    });
    assert.equal(shareRes.status, 201);
    const shareBody = await shareRes.json();
    shareToken = shareBody.token;
    const ttlDiff = new Date(shareBody.expiresAt).getTime() - new Date(shareBody.createdAt).getTime();
    assert.ok(Math.abs(ttlDiff - SHARE_LINK_TTL_MS) < 2000);

    // Valid download
    const dl = await fetch(`${baseUrl}/s/${shareToken}`);
    assert.equal(dl.status, 200);

    // Invalid token -> 404
    const bad = await fetch(`${baseUrl}/s/nonexistent-invalid-token-123456`);
    assert.equal(bad.status, 404);

    // Expire token directly in DB -> must return HTTP 410
    const row = mockSupabase._tables.share_links.find((l) => l.token === shareToken);
    row.expires_at = new Date(Date.now() - 1000).toISOString();
    const expired = await fetch(`${baseUrl}/s/${shareToken}`);
    assert.equal(expired.status, 410);
  });

  it('14. 15 MB quota enforced with exact byte numbers on overflow & concurrent uploads', async () => {
    // Upload 10 MB to tenantB
    const tenMB = Buffer.alloc(10 * 1024 * 1024, 1);
    const r1 = await uploadMultipart(baseUrl, {
      token: outsiderToken,
      tenantId: tenantB.id,
      filename: 'big1.png',
      mimeType: 'image/png',
      buffer: tenMB,
    });
    assert.equal(r1.status, 201);

    // Attempt 6 MB -> exceeds 15 MB quota, must return exact 413 payload
    const sixMB = Buffer.alloc(6 * 1024 * 1024, 2);
    const r2 = await uploadMultipart(baseUrl, {
      token: outsiderToken,
      tenantId: tenantB.id,
      filename: 'big2.png',
      mimeType: 'image/png',
      buffer: sixMB,
    });
    assert.equal(r2.status, 413);
    assert.equal(r2.body.error, 'Storage quota exceeded');
    assert.equal(r2.body.quota, 15728640);
    assert.equal(r2.body.used, 10 * 1024 * 1024);
    assert.equal(r2.body.remaining, 5 * 1024 * 1024);
    assert.equal(r2.body.requested, 6 * 1024 * 1024);

    // Concurrent race test: two simultaneous 4 MB uploads into 5 MB remaining space
    // ONLY ONE may succeed; the second MUST fail with 413 thanks to per-tenant mutex!
    const fourMB_A = Buffer.alloc(4 * 1024 * 1024, 3);
    const fourMB_B = Buffer.alloc(4 * 1024 * 1024, 4);
    const [c1, c2] = await Promise.all([
      uploadMultipart(baseUrl, {
        token: outsiderToken,
        tenantId: tenantB.id,
        filename: 'raceA.jpg',
        mimeType: 'image/jpeg',
        buffer: fourMB_A,
      }),
      uploadMultipart(baseUrl, {
        token: outsiderToken,
        tenantId: tenantB.id,
        filename: 'raceB.jpg',
        mimeType: 'image/jpeg',
        buffer: fourMB_B,
      }),
    ]);
    const statuses = [c1.status, c2.status].sort();
    assert.deepEqual(statuses, [201, 413]);
  });

  it('15. Deleting a file frees storage quota immediately', async () => {
    const listRes = await fetch(`${baseUrl}/api/files`, {
      headers: { Authorization: `Bearer ${outsiderToken}`, 'x-tenant-id': tenantB.id },
    });
    const list = (await listRes.json()).files;
    const big1 = list.find((f) => f.originalName === 'big1.png');
    assert.ok(big1);

    const delRes = await fetch(`${baseUrl}/api/files/${big1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${outsiderToken}`, 'x-tenant-id': tenantB.id },
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.usage.usedBytes, 4 * 1024 * 1024);
  });

  it('16. Optional AI PDF analysis works with graceful local fallback', async () => {
    const aiRes = await fetch(`${baseUrl}/api/files/${uploadedFileId}/ai-analyze`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}`, 'x-tenant-id': tenantA.id },
    });
    assert.equal(aiRes.status, 200);
    const ai = await aiRes.json();
    assert.ok(ai.summary);
    assert.ok(Array.isArray(ai.tags) && ai.tags.length > 0);
    assert.ok(Array.isArray(ai.keywords));
  });

  it('17. Activity logs & Storage analytics return real tenant-scoped records', async () => {
    const actRes = await fetch(`${baseUrl}/api/tenants/${tenantA.id}/activities`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(actRes.status, 200);
    const actions = new Set((await actRes.json()).logs.map((l) => l.action));
    assert.ok(actions.has('Tenant Created'));
    assert.ok(actions.has('Member Joined'));
    assert.ok(actions.has('Upload'));
    assert.ok(actions.has('Download'));
    assert.ok(actions.has('Share'));
    assert.ok(actions.has('Restore'));

    const anRes = await fetch(`${baseUrl}/api/tenants/${tenantA.id}/analytics`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(anRes.status, 200);
    const an = await anRes.json();
    assert.equal(an.storageTimeline.length, 14);
    assert.ok(an.summary.totalFiles >= 3);
    assert.ok(an.summary.deduplicatedSavedBytes > 0);
  });
});
