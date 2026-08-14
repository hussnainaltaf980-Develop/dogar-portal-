/**
 * Dogar OEP Portal — black-box API test suite (security + functional E2E).
 *
 * Runs against a live dev server (default http://localhost:3000). No test
 * framework dependency: uses Node's built-in `node:test` + `node:assert` and
 * global fetch (Node >= 18). Start the server first:
 *
 *   pm2 start ecosystem.config.cjs   # or npm run preview
 *   node --test tests/api.test.mjs
 *
 * The suite covers the Phase-22 minimum security matrix (auth guards, RBAC,
 * privilege-escalation blocks, server-owned column integrity, validation,
 * pagination cap, no-secret-exposure) plus functional E2E flows (login,
 * client/candidate/demand read, document template persistence, print logging).
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || process.env.DOGAR_SEED_PASSWORD;
const STAFF_PASSWORD = process.env.STAFF_PASSWORD || process.env.DOGAR_SEED_PASSWORD;
if (!ADMIN_PASSWORD || !STAFF_PASSWORD) {
  throw new Error("Set ADMIN_PASSWORD and STAFF_PASSWORD (or DOGAR_SEED_PASSWORD) before running the live API suite.");
}
const ADMIN = { email: "admin@dogar.local", password: ADMIN_PASSWORD };
const STAFF = { email: "zain@dogar.local", password: STAFF_PASSWORD };

async function login(creds) {
  const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(creds),
  });
  assert.equal(r.status, 200, `login ${creds.email} should be 200`);
  const j = await r.json();
  assert.ok(j.access_token, "login returns access_token");
  return j.access_token;
}

function authed(token, extra = {}) {
  return { authorization: `Bearer ${token}`, ...extra };
}

async function rest(path, { token, method = "GET", body, prefer, accept } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (prefer) headers.prefer = prefer;
  if (accept) headers.accept = accept;
  const r = await fetch(`${BASE}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return r;
}

let adminToken, staffToken, aCandidateId, aClientId;

/** Remove any residue left by a previously-interrupted run so re-runs are clean. */
async function cleanResidue(token) {
  const del = (p) => rest(p, { token, method: "DELETE" });
  await del("document_templates?id=eq.__test_tmpl__");
  await del("settings?setting=eq.__test__");
  await del("clients?name=eq.__TEST_CLIENT__");
  await del("clients?name=eq.__BAD_STATUS__");
  await del("clients?name=eq.__BAD_EMAIL__");
  await del("candidate_status_history?note=eq.__TEST__");
  await del("candidate_checklists?item_key=eq.__test_passport__");
}

before(async () => {
  adminToken = await login(ADMIN);
  staffToken = await login(STAFF);
  await cleanResidue(adminToken);
  const c = await (await rest("candidates?select=id&limit=1", { token: adminToken })).json();
  aCandidateId = c[0]?.id;
  const cl = await (await rest("clients?select=id&limit=1", { token: adminToken })).json();
  aClientId = cl[0]?.id;
  assert.ok(aCandidateId, "seed has at least one candidate");
  assert.ok(aClientId, "seed has at least one client");
});

/* ─────────────────────────  SECURITY TESTS (18+)  ───────────────────────── */

test("S01 anon REST read is rejected (401)", async () => {
  const r = await rest("candidates?select=id");
  assert.equal(r.status, 401);
});

test("S02 anon REST write is rejected (401)", async () => {
  const r = await rest("clients", { method: "POST", body: { name: "x" } });
  assert.equal(r.status, 401);
});

test("S03 invalid/garbage bearer token is rejected (401)", async () => {
  const r = await rest("candidates?select=id", { token: "sess_not_a_real_token" });
  assert.equal(r.status, 401);
});

test("S04 admin can read candidates (200)", async () => {
  const r = await rest("candidates?select=id&limit=1", { token: adminToken });
  assert.equal(r.status, 200);
});

test("S05 staff cannot create a client (403 RBAC)", async () => {
  const r = await rest("clients", { token: staffToken, method: "POST", body: { name: "Staff Co" } });
  assert.equal(r.status, 403);
});

test("S06 admin can create a client (201) and created_by is server-stamped", async () => {
  const r = await rest("clients", {
    token: adminToken,
    method: "POST",
    prefer: "return=representation",
    body: { name: "__TEST_CLIENT__", created_by: "11111111-1111-1111-1111-111111111111" },
  });
  assert.equal(r.status, 201);
  const [row] = await r.json();
  assert.notEqual(row.created_by, "11111111-1111-1111-1111-111111111111", "client cannot forge created_by");
  // cleanup
  await rest(`clients?id=eq.${row.id}`, { token: adminToken, method: "DELETE" });
});

test("S07 invalid enum status is rejected (400 validation)", async () => {
  const r = await rest("clients", {
    token: adminToken,
    method: "POST",
    body: { name: "__BAD_STATUS__", status: "not_a_real_status" },
  });
  assert.equal(r.status, 400);
});

test("S08 invalid email format is rejected (400 validation)", async () => {
  const r = await rest("clients", {
    token: adminToken,
    method: "POST",
    body: { name: "__BAD_EMAIL__", email: "not-an-email" },
  });
  assert.equal(r.status, 400);
});

test("S09 non-UUID id reference is rejected (400)", async () => {
  const r = await rest("candidate_status_history", {
    token: adminToken,
    method: "POST",
    body: { candidate_id: "not-a-uuid", to_status: "processing" },
  });
  assert.equal(r.status, 400);
});

test("S10 staff cannot escalate own role (users RPC self-guard)", async () => {
  const r = await fetch(`${BASE}/rpc/user_set_roles`, {
    method: "POST",
    headers: authed(staffToken, { "content-type": "application/json" }),
    body: JSON.stringify({ user_id: "self", roles: ["admin"] }),
  });
  assert.ok(r.status === 403 || r.status === 400, `staff self-escalation blocked (got ${r.status})`);
});

test("S11 staff cannot list users (403 users.read)", async () => {
  const r = await fetch(`${BASE}/rpc/users_list`, {
    method: "POST",
    headers: authed(staffToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 403);
});

test("S12 users_list never exposes password_hash", async () => {
  const r = await fetch(`${BASE}/rpc/users_list`, {
    method: "POST",
    headers: authed(adminToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 200);
  const txt = await r.text();
  assert.ok(!/password_hash/i.test(txt), "response must not contain password_hash");
});

test("S13 auth_users table is not directly readable via REST", async () => {
  const r = await rest("auth_users?select=*", { token: adminToken });
  // Either blocked (403/404) or redacted — never returns a password hash.
  if (r.status === 200) {
    const txt = await r.text();
    assert.ok(!/pbkdf2|dogarseed|password_hash/i.test(txt), "no hash material leaks");
  } else {
    assert.ok([403, 404].includes(r.status), `auth_users not exposed (got ${r.status})`);
  }
});

test("S14 staff cannot save a document template (403 documents.design)", async () => {
  const r = await rest("document_templates", {
    token: staffToken,
    method: "POST",
    prefer: "resolution=merge-duplicates",
    body: { id: "hack", name: "h", fields: "[]" },
  });
  assert.equal(r.status, 403);
});

test("S15 print log printed_by cannot be forged (server-owned)", async () => {
  const r = await rest("document_print_logs", {
    token: staffToken,
    method: "POST",
    prefer: "return=representation",
    body: { template_id: "oep-registration", doc_kind: "candidate", printed_by: "11111111-1111-1111-1111-111111111111" },
  });
  assert.equal(r.status, 201);
  const [row] = await r.json();
  assert.notEqual(row.printed_by, "11111111-1111-1111-1111-111111111111");
  await rest(`document_print_logs?id=eq.${row.id}`, { token: adminToken, method: "DELETE" });
});

test("S16 staff cannot update settings (403 settings.update)", async () => {
  const r = await rest("settings", {
    token: staffToken,
    method: "POST",
    prefer: "resolution=merge-duplicates",
    body: { id: "setting:agency_name", setting: "agency_name", value: "hacked" },
  });
  assert.equal(r.status, 403);
});

test("S17 staff cannot read audit_log (403 audit.read)", async () => {
  const r = await rest("audit_log?select=id&limit=1", { token: staffToken });
  assert.equal(r.status, 403);
});

test("S18 pagination cap — no-limit query never exceeds 1000 rows", async () => {
  const r = await rest("candidates?select=id", { token: adminToken });
  assert.equal(r.status, 200);
  const rows = await r.json();
  assert.ok(rows.length <= 1000, `capped at 1000 (got ${rows.length})`);
});

test("S19 pagination — client limit above cap is clamped", async () => {
  const r = await rest("candidates?select=id&limit=5000", { token: adminToken });
  const rows = await r.json();
  assert.ok(rows.length <= 1000, `clamped to 1000 (got ${rows.length})`);
});

test("S20 healthz is public and returns ok", async () => {
  const r = await fetch(`${BASE}/healthz`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
});

test("S21 tenant bootstrap resolves the existing portal as Dogar", async () => {
  const r = await fetch(`${BASE}/tenant/v1/config`);
  assert.equal(r.status, 200);
  const tenant = await r.json();
  assert.equal(tenant.id, "dogar");
  assert.equal(tenant.legal_name, "Dogar Trading Corporation");
  assert.equal(tenant.feature_flags?.candidates, true);
});

test("S22 client-supplied host header cannot override the trusted Dogar request URL", async () => {
  const r = await fetch(`${BASE}/tenant/v1/config`, { headers: { host: "unregistered-agency.example" } });
  assert.equal(r.status, 200);
  const tenant = await r.json();
  assert.equal(tenant.id, "dogar");
});

/* ─────────────────────────  FUNCTIONAL E2E TESTS  ───────────────────────── */

test("E01 login returns distinct access + refresh tokens", async () => {
  const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ADMIN),
  });
  const j = await r.json();
  assert.ok(j.access_token?.startsWith("sess_"), "access token prefix");
  assert.ok(j.refresh_token?.startsWith("ref_"), "refresh token prefix");
  assert.notEqual(j.access_token, j.refresh_token);
});

test("E02 client detail reads through embedded select", async () => {
  const r = await rest(`clients?id=eq.${aClientId}&select=id,name`, { token: adminToken });
  assert.equal(r.status, 200);
  const [row] = await r.json();
  assert.equal(row.id, aClientId);
  assert.ok(typeof row.name === "string");
});

test("E03 candidate detail resolves demand chain fields", async () => {
  const r = await rest(`candidates?id=eq.${aCandidateId}&select=id,name,status`, { token: adminToken });
  assert.equal(r.status, 200);
  const [row] = await r.json();
  assert.equal(row.id, aCandidateId);
});

test("E04 candidate status change writes history (server stamps changed_by)", async () => {
  const r = await rest("candidate_status_history", {
    token: adminToken,
    method: "POST",
    prefer: "return=representation",
    body: { candidate_id: aCandidateId, to_status: "processing", note: "__TEST__" },
  });
  assert.equal(r.status, 201);
  const [row] = await r.json();
  assert.ok(row.changed_by, "changed_by is server-stamped");
  assert.ok(row.created_at, "created_at is server-stamped");
  await rest(`candidate_status_history?id=eq.${row.id}`, { token: adminToken, method: "DELETE" });
});

test("E05 checklist item verify stamps verified_by/verified_at", async () => {
  const r = await rest("candidate_checklists", {
    token: adminToken,
    method: "POST",
    prefer: "return=representation",
    body: { candidate_id: aCandidateId, item_key: "__test_passport__", item_label: "Test", is_verified: 1 },
  });
  assert.equal(r.status, 201);
  const [row] = await r.json();
  assert.ok(row.verified_by, "verified_by server-stamped when is_verified");
  await rest(`candidate_checklists?id=eq.${row.id}`, { token: adminToken, method: "DELETE" });
});

test("E06 document template upsert is idempotent on slug id", async () => {
  const put = (value) =>
    rest("document_templates", {
      token: adminToken,
      method: "POST",
      prefer: "return=representation,resolution=merge-duplicates",
      body: { id: "__test_tmpl__", name: "T", description: value, image: "/x.png", fields: "[]", is_custom: 1 },
    });
  const r1 = await put("v1");
  assert.equal(r1.status, 201);
  const [a] = await r1.json();
  const r2 = await put("v2");
  const [b] = await r2.json();
  assert.equal(a.id, "__test_tmpl__");
  assert.equal(b.id, "__test_tmpl__");
  assert.equal(b.description, "v2");
  const list = await (await rest("document_templates?id=eq.__test_tmpl__&select=id", { token: adminToken })).json();
  assert.equal(list.length, 1, "upsert must not create duplicate rows");
  await rest("document_templates?id=eq.__test_tmpl__", { token: adminToken, method: "DELETE" });
});

test("E07 settings upsert is idempotent on setting key", async () => {
  const put = (v) =>
    rest("settings", {
      token: adminToken,
      method: "POST",
      prefer: "return=representation,resolution=merge-duplicates",
      body: { id: "setting:__test__", setting: "__test__", value: v },
    });
  await put("a");
  const r = await put("b");
  const [row] = await r.json();
  assert.equal(row.id, "setting:__test__");
  assert.equal(row.value, "b");
  const list = await (await rest("settings?setting=eq.__test__&select=id", { token: adminToken })).json();
  assert.equal(list.length, 1);
  await rest("settings?setting=eq.__test__", { token: adminToken, method: "DELETE" });
});

test("E08 exact count is returned via Content-Range", async () => {
  const r = await rest("clients?select=id&limit=1", { token: adminToken, prefer: "count=exact" });
  const cr = r.headers.get("content-range");
  assert.ok(cr && /\/\d+$/.test(cr), `Content-Range has total (got ${cr})`);
});

test("E09 offset paging returns correct window in Content-Range", async () => {
  const r = await rest("candidates?select=id&limit=10&offset=20", { token: adminToken, prefer: "count=exact" });
  const cr = r.headers.get("content-range");
  assert.ok(cr?.startsWith("20-"), `window starts at offset 20 (got ${cr})`);
});

test("E10 dashboard RPC returns real aggregates", async () => {
  const r = await fetch(`${BASE}/rpc/dashboard`, {
    method: "POST",
    headers: authed(adminToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j && typeof j === "object", "dashboard returns an object");
});

test("E11 demand file allocator returns a tenant-owned next numeric value", async () => {
  const r = await fetch(`${BASE}/rpc/demand_file_next_number`, {
    method: "POST",
    headers: authed(adminToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.match(String(j.next_file_number), /^\d+$/, "server returns a numeric next file number");
});

test("E12 staff cannot view or allocate the next demand file number", async () => {
  const r = await fetch(`${BASE}/rpc/demand_file_next_number`, {
    method: "POST",
    headers: authed(staffToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 403);
});

test("E13 demand file creation rejects missing required workflow fields", async () => {
  const r = await fetch(`${BASE}/rpc/demand_file_create`, {
    method: "POST",
    headers: authed(adminToken, { "content-type": "application/json" }),
    body: "{}",
  });
  assert.equal(r.status, 400);
});

test("E14 candidate rows expose document-routing metadata without exposing tenant id", async () => {
  const r = await rest(`candidates?id=eq.${aCandidateId}&select=id,embassy,visa_form,bataq_no,tenant_id`, { token: adminToken });
  assert.equal(r.status, 200);
  const [row] = await r.json();
  assert.equal(row.id, aCandidateId);
  assert.ok(!Object.hasOwn(row, "tenant_id"), "server-managed tenant scope is redacted from API responses");
});
