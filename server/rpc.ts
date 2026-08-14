// Transactional server operations (Phase 6).
//
// The only path that may create a trade_assignment is /rpc/assign. It:
//   1. authenticates (done by index.ts) + checks candidates.assign perm,
//   2. validates the demand file + trade exist,
//   3. serializes capacity: counts ACTIVE assignments for the trade and
//      rejects if the trade quantity is exhausted,
//   4. optionally creates the candidate (5-step wizard commits here),
//   5. creates the assignment,
//   6. writes candidate_status_history + audit,
// all inside a single D1 batch so a failure rolls the whole thing back.
import type { D1 } from "./rest";
import { json } from "./rest";
import { hasPermission, ROLE_PERMISSIONS, type Role } from "./policy";
import { audit, hashPassword, verifyPassword, validatePasswordPolicy, createResetToken, type AuthContext } from "./security";

const VALID_ROLES: Role[] = ["admin", "manager", "staff"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ACTIVE_ASSIGN = ["assigned", "pending", "selected", "active", "deployed", "processing"];

export async function handleRpc(
  db: D1, fn: string, body: any, ctx: AuthContext, ip: string | null,
): Promise<Response> {
  if (fn === "assign") return assignCandidate(db, body, ctx, ip);
  if (fn === "demand_file_next_number") return demandFileNextNumber(db, ctx);
  if (fn === "demand_file_create") return demandFileCreate(db, body, ctx, ip);
  if (fn === "profile_update") return profileUpdate(db, body, ctx, ip);
  if (fn === "password_change") return passwordChange(db, body, ctx, ip);
  if (fn === "dashboard") return dashboard(db, ctx);
  if (fn === "users_list") return usersList(db, ctx);
  if (fn === "user_create") return userCreate(db, body, ctx, ip);
  if (fn === "user_update") return userUpdate(db, body, ctx, ip);
  if (fn === "user_set_roles") return userSetRoles(db, body, ctx, ip);
  if (fn === "user_reset_password") return userResetPassword(db, body, ctx, ip);
  if (fn === "permission_catalogue") return permissionCatalogue(ctx);
  return json({ message: `rpc "${fn}" not found` }, 404);
}

// ---- demand-file creation -------------------------------------------------
// Generic REST writes deliberately cannot allocate a file number. This path is
// the sole writer for newly numbered demand files so pagination and concurrent
// staff actions can never derive a number from a stale client-side page.
async function demandFileNextNumber(db: D1, ctx: AuthContext): Promise<Response> {
  if (!hasPermission(ctx.roles, "demand.create")) {
    return json({ message: "forbidden", required: "demand.create" }, 403);
  }
  const sequence = await db.prepare(
    "SELECT next_number FROM tenant_file_sequences WHERE tenant_id = ?",
  ).bind(ctx.tenant.id).first<any>();
  if (!sequence) return json({ message: "tenant file sequence is not configured", code: "sequence_unavailable" }, 503);
  return json({ next_file_number: String(sequence.next_number) }, 200);
}

async function demandFileCreate(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "demand.create")) {
    return json({ message: "forbidden", required: "demand.create" }, 403);
  }
  const clientId = typeof body?.client_id === "string" ? body.client_id.trim() : "";
  const receivingDate = typeof body?.receiving_date === "string" ? body.receiving_date.trim() : "";
  const sponsorName = typeof body?.sponsor_name === "string" ? body.sponsor_name.trim() : "";
  const country = typeof body?.country === "string" ? body.country.trim() : "";
  const visaNumber = typeof body?.visa_number === "string" ? body.visa_number.trim() : "";
  const permissionNo = typeof body?.permission_no === "string" ? body.permission_no.trim() : "";
  const embassyInput = typeof body?.embassy === "string" ? body.embassy.trim() : "";
  const sponsorAddress = typeof body?.sponsor_address === "string" ? body.sponsor_address.trim() : "";
  const sponsorPhone = typeof body?.sponsor_phone === "string" ? body.sponsor_phone.trim() : "";

  const required: Array<[string, string]> = [
    [clientId, "client"], [receivingDate, "receiving date"], [sponsorName, "sponsor name"],
    [country, "country"], [visaNumber, "visa number"], [embassyInput, "embassy"],
  ];
  const absent = required.find(([value]) => !value);
  if (absent) return json({ message: `${absent[1]} is required`, code: "validation_error" }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivingDate)) {
    return json({ message: "receiving date must use YYYY-MM-DD", code: "validation_error" }, 400);
  }

  const client = await db.prepare("SELECT id FROM clients WHERE id = ? AND tenant_id = ?")
    .bind(clientId, ctx.tenant.id).first();
  if (!client) return json({ message: "client not found", code: "not_found" }, 404);
  const embassy = await db.prepare(
    "SELECT name FROM embassies WHERE tenant_id = ? AND (id = ? OR lower(name) = lower(?)) LIMIT 1",
  ).bind(ctx.tenant.id, embassyInput, embassyInput).first<any>();
  if (!embassy?.name) return json({ message: "embassy not found", code: "not_found" }, 404);

  const now = new Date().toISOString();
  // SQLite RETURNING obtains and increments the tenant sequence in one server
  // statement. No client-supplied file number is accepted.
  const sequence = await db.prepare(
    "UPDATE tenant_file_sequences SET next_number = next_number + 1, updated_at = ? WHERE tenant_id = ? RETURNING next_number - 1 AS allocated_number",
  ).bind(now, ctx.tenant.id).first<any>();
  if (!sequence?.allocated_number) return json({ message: "tenant file sequence is not configured", code: "sequence_unavailable" }, 503);

  const id = crypto.randomUUID();
  const fileNumber = String(sequence.allocated_number);
  try {
    await db.prepare(
      `INSERT INTO demand_files (
        id, tenant_id, file_number, client_id, receiving_date, sponsor_name,
        sponsor_address, sponsor_phone, country, visa_number, permission_no,
        embassy, status, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      id, ctx.tenant.id, fileNumber, clientId, receivingDate, sponsorName,
      sponsorAddress || null, sponsorPhone || null, country, visaNumber,
      permissionNo || null, embassy.name, "active", ctx.user?.id ?? null, now, now,
    ).run();
  } catch (error: any) {
    await audit(db, {
      tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email,
      action: "demand_file.create", entity: "demand_files", entityId: id,
      outcome: "failure", metadata: { fileNumber, error: String(error?.message ?? error) }, ip,
    });
    return json({ message: "demand file creation failed", code: "tx_failed" }, 500);
  }
  await audit(db, {
    tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email,
    action: "demand_file.create", entity: "demand_files", entityId: id,
    metadata: { fileNumber, clientId, embassy: embassy.name }, ip,
  });
  return json({ ok: true, id, file_number: fileNumber }, 201);
}

// ---- self-service profile and password -----------------------------------
async function profileUpdate(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  const id = ctx.user?.id;
  if (!id) return json({ message: "unauthorized" }, 401);
  const fullName = typeof body?.full_name === "string" ? body.full_name.trim() : undefined;
  const avatarUrl = typeof body?.avatar_url === "string" ? body.avatar_url.trim() : undefined;
  if (fullName === undefined && avatarUrl === undefined) return json({ message: "profile fields required", code: "validation_error" }, 400);
  const statements: D1PreparedStatement[] = [];
  if (fullName !== undefined) {
    if (fullName.length > 160) return json({ message: "full name is too long", code: "validation_error" }, 400);
    statements.push(db.prepare("UPDATE profiles SET full_name = ? WHERE id = ? AND tenant_id = ?").bind(fullName, id, ctx.tenant.id));
    statements.push(db.prepare("UPDATE auth_users SET full_name = ? WHERE id = ?").bind(fullName, id));
  }
  if (avatarUrl !== undefined) {
    if (avatarUrl.length > 2000) return json({ message: "avatar URL is too long", code: "validation_error" }, 400);
    statements.push(db.prepare("UPDATE profiles SET avatar_url = ? WHERE id = ? AND tenant_id = ?").bind(avatarUrl || null, id, ctx.tenant.id));
  }
  await db.batch(statements);
  await audit(db, { tenantId: ctx.tenant.id, actorId: id, actorEmail: ctx.user?.email, action: "profile.update", entity: "profiles", entityId: id, ip });
  const profile = await db.prepare("SELECT id, full_name, email, avatar_url, created_at FROM profiles WHERE id = ? AND tenant_id = ?").bind(id, ctx.tenant.id).first<any>();
  return json({ ok: true, profile }, 200);
}

async function passwordChange(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  const id = ctx.user?.id;
  if (!id) return json({ message: "unauthorized" }, 401);
  const current = typeof body?.current_password === "string" ? body.current_password : "";
  const next = typeof body?.new_password === "string" ? body.new_password : "";
  if (!current || !next) return json({ message: "current and new passwords are required", code: "validation_error" }, 400);
  const user = await db.prepare("SELECT id, email, password_hash FROM auth_users WHERE id = ?").bind(id).first<any>();
  if (!user) return json({ message: "user not found", code: "not_found" }, 404);
  const verified = await verifyPassword(current, user.password_hash);
  if (!verified.ok) return json({ message: "current password is incorrect", code: "invalid_password" }, 400);
  const policyError = validatePasswordPolicy(next);
  if (policyError) return json({ message: policyError, code: "weak_password" }, 400);
  const passwordHash = await hashPassword(next);
  await db.batch([
    db.prepare("UPDATE auth_users SET password_hash = ?, must_change_password = 0 WHERE id = ?").bind(passwordHash, id),
    db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(id),
  ]);
  await audit(db, { tenantId: ctx.tenant.id, actorId: id, actorEmail: user.email, action: "auth.password_change", entity: "auth_users", entityId: id, ip });
  return json({ ok: true, sessions_revoked: true }, 200);
}

// ---- users module (Phase 8) ---------------------------------------------
async function usersList(db: D1, ctx: AuthContext): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.read")) return json({ message: "forbidden", required: "users.read" }, 403);
  // profiles + roles + active flag; NEVER expose password_hash.
  const profs = await db.prepare(
    `SELECT p.id, p.full_name, p.email, p.avatar_url, p.created_at,
            u.is_active, u.must_change_password
     FROM profiles p LEFT JOIN auth_users u ON u.id = p.id
     WHERE p.tenant_id = ? ORDER BY p.created_at ASC`,
  ).bind(ctx.tenant.id).all();
  const rolesRes = await db.prepare("SELECT user_id, role FROM user_roles WHERE tenant_id = ?").bind(ctx.tenant.id).all();
  const rolesByUser = new Map<string, string[]>();
  for (const r of (rolesRes.results as any[])) {
    const arr = rolesByUser.get(r.user_id) ?? [];
    arr.push(r.role); rolesByUser.set(r.user_id, arr);
  }
  // last login per user
  const loginRes = await db.prepare(
    `SELECT user_id, MAX(created_at) AS last_login FROM login_history WHERE tenant_id = ? AND success = 1 GROUP BY user_id`,
  ).bind(ctx.tenant.id).all();
  const lastLogin = new Map<string, string>();
  for (const r of (loginRes.results as any[])) lastLogin.set(r.user_id, r.last_login);

  const users = (profs.results as any[]).map((p) => ({
    id: p.id, full_name: p.full_name, email: p.email, avatar_url: p.avatar_url,
    created_at: p.created_at, is_active: p.is_active ?? 1,
    must_change_password: p.must_change_password ?? 0,
    roles: rolesByUser.get(p.id) ?? [],
    last_login: lastLogin.get(p.id) ?? null,
  }));
  return json({ users }, 200);
}

async function userCreate(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.create")) return json({ message: "forbidden", required: "users.create" }, 403);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const fullName = String(body?.full_name ?? "").trim();
  const role = body?.role as Role | undefined;
  const password = body?.password as string | undefined;
  if (!email || !EMAIL_RE.test(email)) return json({ message: "valid email required", code: "validation_error" }, 400);
  if (role && !VALID_ROLES.includes(role)) return json({ message: "invalid role", code: "validation_error" }, 400);
  const existing = await db.prepare("SELECT id FROM auth_users WHERE email = ?").bind(email).first();
  if (existing) return json({ message: "email already registered", code: "duplicate" }, 409);

  // If no password given, generate a temp one and require change on first login.
  const tempPw = password && !validatePasswordPolicy(password) ? password : ("Dogar-" + crypto.randomUUID().slice(0, 8) + "1");
  const id = crypto.randomUUID();
  const ph = await hashPassword(tempPw);
  const mustChange = password ? 0 : 1;
  await db.batch([
    db.prepare("INSERT INTO auth_users (id,email,password_hash,full_name,is_active,must_change_password) VALUES (?,?,?,?,1,?)")
      .bind(id, email, ph, fullName, mustChange),
    db.prepare("INSERT INTO profiles (id, tenant_id, full_name, email) VALUES (?,?,?,?)").bind(id, ctx.tenant.id, fullName, email),
    ...(role ? [
      db.prepare("INSERT INTO user_roles (id,tenant_id,user_id,role) VALUES (?,?,?,?)").bind(crypto.randomUUID(), ctx.tenant.id, id, role),
      db.prepare("INSERT INTO tenant_memberships (id,tenant_id,user_id,role,is_active) VALUES (?,?,?,?,1)").bind(crypto.randomUUID(), ctx.tenant.id, id, role),
    ] : []),
  ]);
  await audit(db, { tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "user.create", entity: "auth_users", entityId: id, metadata: { email, role }, ip });
  return json({ ok: true, id, temp_password: password ? undefined : tempPw }, 201);
}

async function userUpdate(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.update")) return json({ message: "forbidden", required: "users.update" }, 403);
  const id = body?.id as string;
  if (!id) return json({ message: "id required", code: "validation_error" }, 400);
  const target = await db.prepare("SELECT 1 FROM tenant_memberships WHERE tenant_id = ? AND user_id = ? AND is_active = 1").bind(ctx.tenant.id, id).first();
  if (!target) return json({ message: "user not found", code: "not_found" }, 404);
  // prevent an admin from deactivating themselves (lock-out guard)
  if (id === ctx.user?.id && body?.is_active === false) {
    return json({ message: "you cannot deactivate your own account", code: "self_lockout" }, 400);
  }
  const sets: string[] = []; const args: any[] = [];
  if (typeof body.full_name === "string") { sets.push("full_name = ?"); args.push(body.full_name.trim()); }
  if (typeof body.is_active === "boolean") { sets.push("is_active = ?"); args.push(body.is_active ? 1 : 0); }
  if (sets.length) {
    args.push(id);
    await db.prepare(`UPDATE auth_users SET ${sets.join(", ")} WHERE id = ?`).bind(...args).run();
  }
  if (typeof body.full_name === "string") {
    await db.prepare("UPDATE profiles SET full_name = ? WHERE id = ? AND tenant_id = ?").bind(body.full_name.trim(), id, ctx.tenant.id).run();
  }
  // if deactivated, revoke all their sessions
  if (body?.is_active === false) await db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(id).run();
  await audit(db, { tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "user.update", entity: "auth_users", entityId: id, metadata: { full_name: body.full_name, is_active: body.is_active }, ip });
  return json({ ok: true }, 200);
}

async function userSetRoles(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.roles")) return json({ message: "forbidden", required: "users.roles" }, 403);
  const id = body?.id as string;
  const roles = (body?.roles as string[]) ?? [];
  if (!id) return json({ message: "id required", code: "validation_error" }, 400);
  for (const r of roles) if (!VALID_ROLES.includes(r as Role)) return json({ message: `invalid role: ${r}`, code: "validation_error" }, 400);
  // Guard: an admin cannot remove their own admin role (prevents self-lockout).
  if (id === ctx.user?.id && ctx.roles.includes("admin") && !roles.includes("admin")) {
    return json({ message: "you cannot remove your own admin role", code: "self_role_change" }, 400);
  }
  const target = await db.prepare("SELECT 1 FROM tenant_memberships WHERE tenant_id = ? AND user_id = ?").bind(ctx.tenant.id, id).first();
  if (!target) return json({ message: "user not found", code: "not_found" }, 404);
  const stmts = [
    db.prepare("DELETE FROM user_roles WHERE tenant_id = ? AND user_id = ?").bind(ctx.tenant.id, id),
    db.prepare("DELETE FROM tenant_memberships WHERE tenant_id = ? AND user_id = ?").bind(ctx.tenant.id, id),
  ];
  for (const r of roles) {
    stmts.push(db.prepare("INSERT INTO user_roles (id,tenant_id,user_id,role) VALUES (?,?,?,?)").bind(crypto.randomUUID(), ctx.tenant.id, id, r));
    stmts.push(db.prepare("INSERT INTO tenant_memberships (id,tenant_id,user_id,role,is_active) VALUES (?,?,?,?,1)").bind(crypto.randomUUID(), ctx.tenant.id, id, r));
  }
  await db.batch(stmts);
  await audit(db, { tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "user.set_roles", entity: "user_roles", entityId: id, metadata: { roles }, ip });
  return json({ ok: true, roles }, 200);
}

async function userResetPassword(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.update")) return json({ message: "forbidden", required: "users.update" }, 403);
  const id = body?.id as string;
  if (!id) return json({ message: "id required", code: "validation_error" }, 400);
  const u = await db.prepare("SELECT u.id FROM auth_users u JOIN tenant_memberships m ON m.user_id = u.id WHERE u.id = ? AND m.tenant_id = ? AND m.is_active = 1").bind(id, ctx.tenant.id).first();
  if (!u) return json({ message: "user not found", code: "not_found" }, 404);
  const rt = await createResetToken(db, id, ctx.tenant.id);
  await audit(db, { tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "user.reset_password", entity: "auth_users", entityId: id, ip });
  // Return the token so an admin can hand it to the user (no email transport in sandbox).
  return json({ ok: true, reset_token: rt }, 200);
}

async function permissionCatalogue(ctx: AuthContext): Promise<Response> {
  if (!hasPermission(ctx.roles, "users.read")) return json({ message: "forbidden", required: "users.read" }, 403);
  return json({ roles: ROLE_PERMISSIONS }, 200);
}

// ---- dashboard analytics (Phase 7) --------------------------------------
async function dashboard(db: D1, ctx: AuthContext): Promise<Response> {
  if (!hasPermission(ctx.roles, "candidates.read")) {
    return json({ message: "forbidden", required: "candidates.read" }, 403);
  }
  const one = async (sql: string, ...args: any[]): Promise<number> => {
    const r = await db.prepare(sql).bind(...args).first<any>();
    return Number(r?.n) || 0;
  };

  const [users, clients, files, trades, candidates] = await Promise.all([
    one("SELECT COUNT(DISTINCT user_id) AS n FROM user_roles WHERE tenant_id = ?", ctx.tenant.id),
    one("SELECT COUNT(*) AS n FROM clients WHERE tenant_id = ?", ctx.tenant.id),
    one("SELECT COUNT(*) AS n FROM demand_files WHERE tenant_id = ?", ctx.tenant.id),
    one("SELECT COUNT(*) AS n FROM demand_trades WHERE tenant_id = ?", ctx.tenant.id),
    one("SELECT COUNT(*) AS n FROM candidates WHERE tenant_id = ?", ctx.tenant.id),
  ]);

  // Monthly recruitment for the current year: demand files created + candidates
  // created, bucketed by month. created_at is an ISO/`YYYY-MM-DD ...` string.
  const year = new Date().getFullYear();
  const monthRows = async (table: string): Promise<Record<string, number>> => {
    const res = await db.prepare(
      `SELECT substr(created_at, 6, 2) AS mm, COUNT(*) AS n
       FROM "${table}" WHERE tenant_id = ? AND substr(created_at, 1, 4) = ? GROUP BY mm`,
    ).bind(ctx.tenant.id, String(year)).all();
    const out: Record<string, number> = {};
    for (const r of (res.results as any[])) if (r.mm) out[r.mm] = Number(r.n) || 0;
    return out;
  };
  const [fileMonths, candMonths] = await Promise.all([monthRows("demand_files"), monthRows("candidates")]);
  const MM = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const LBL = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthly = MM.map((mm, i) => ({ month: LBL[i], files: fileMonths[mm] ?? 0, candidates: candMonths[mm] ?? 0 }));

  // Top job categories by assigned candidates (via trade_assignments -> demand_trades.visa_category_name)
  const topRes = await db.prepare(
    `SELECT t.visa_category_name AS name, COUNT(*) AS n
     FROM trade_assignments a JOIN demand_trades t ON t.id = a.trade_id
     WHERE a.tenant_id = ? AND t.tenant_id = ? AND t.visa_category_name IS NOT NULL AND t.visa_category_name != ''
     GROUP BY t.visa_category_name ORDER BY n DESC LIMIT 5`,
  ).bind(ctx.tenant.id, ctx.tenant.id).all();
  const topCategories = (topRes.results as any[]).map((r) => ({ name: r.name, value: Number(r.n) || 0 }));

  // Candidate status breakdown
  const statusRes = await db.prepare(
    `SELECT status AS name, COUNT(*) AS n FROM candidates WHERE tenant_id = ? GROUP BY status ORDER BY n DESC`,
  ).bind(ctx.tenant.id).all();
  const statusBreakdown = (statusRes.results as any[]).map((r) => ({ name: r.name || "unknown", value: Number(r.n) || 0 }));

  return json({
    counts: { users, clients, files, trades, candidates },
    monthly, topCategories, statusBreakdown, year,
  }, 200);
}

async function assignCandidate(db: D1, body: any, ctx: AuthContext, ip: string | null): Promise<Response> {
  if (!hasPermission(ctx.roles, "candidates.assign")) {
    return json({ message: "forbidden", required: "candidates.assign" }, 403);
  }
  const tradeId: string | undefined = body?.trade_id;
  let candidateId: string | undefined = body?.candidate_id;
  const candidateData = body?.candidate; // optional inline candidate creation

  if (!tradeId) return json({ message: "trade_id is required", code: "validation_error" }, 400);
  if (!candidateId && !candidateData) {
    return json({ message: "candidate_id or candidate is required", code: "validation_error" }, 400);
  }

  // 1. validate trade + demand file
  const trade = await db.prepare(
    `SELECT t.id, t.quantity, t.demand_file_id, d.status AS demand_status, d.embassy AS demand_embassy
     FROM demand_trades t JOIN demand_files d ON d.id = t.demand_file_id
     WHERE t.id = ? AND t.tenant_id = ? AND d.tenant_id = ?`,
  ).bind(tradeId, ctx.tenant.id, ctx.tenant.id).first<any>();
  if (!trade) return json({ message: "trade not found", code: "not_found" }, 404);

  const capacity = Number(trade.quantity) || 0;

  // 2. serialize capacity: count active assignments for this trade
  const cnt = await db.prepare(
    `SELECT COUNT(*) AS n FROM trade_assignments
     WHERE trade_id = ? AND tenant_id = ? AND status IN (${ACTIVE_ASSIGN.map(() => "?").join(",")})`,
  ).bind(tradeId, ctx.tenant.id, ...ACTIVE_ASSIGN).first<any>();
  const activeCount = Number(cnt?.n) || 0;
  if (capacity > 0 && activeCount >= capacity) {
    await audit(db, {
      tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "rpc.assign",
      entity: "trade_assignments", outcome: "rejected_capacity",
      metadata: { tradeId, capacity, activeCount }, ip,
    });
    return json({ message: "Trade capacity exhausted", code: "capacity_exhausted", capacity, active: activeCount }, 409);
  }

  // 3. build the atomic batch
  const stmts: D1PreparedStatement[] = [];
  const now = new Date().toISOString();

  if (!candidateId) {
    candidateId = crypto.randomUUID();
    // whitelist candidate columns (mirror policy.candidates.write)
    const allowed = new Set([
      "name", "name_arabic", "father_name", "father_name_arabic", "mother_name",
      "gender", "marital_status", "religion", "date_of_birth", "place_of_birth",
      "place_of_birth_arabic", "nationality", "address", "phone", "tehsil", "district",
      "province", "qualification", "passport_no", "passport_issue_date",
      "passport_expiry_date", "passport_issue_place", "nicop", "cnic",
      "next_of_kin_name", "next_of_kin_relation", "next_of_kin_phone", "next_of_kin_nic",
      "photo_url", "visa_category_id",
    ]);
    const row: Record<string, any> = {
      id: candidateId,
      tenant_id: ctx.tenant.id,
      demand_file_id: trade.demand_file_id,
      embassy: trade.demand_embassy ?? null,
      visa_form: visaFormForEmbassy(trade.demand_embassy),
      bataq_no: `DGR-${candidateId.replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      status: "selected",
      created_at: now,
      updated_at: now,
    };
    for (const [k, v] of Object.entries(candidateData ?? {})) if (allowed.has(k)) row[k] = v;
    if (!row.name) return json({ message: "candidate.name is required", code: "validation_error" }, 400);
    const cols = Object.keys(row);
    stmts.push(
      db.prepare(`INSERT INTO candidates (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
        .bind(...cols.map((c) => norm(row[c]))),
    );
  } else {
    // ensure candidate exists
    const c = await db.prepare("SELECT id FROM candidates WHERE id = ? AND tenant_id = ?").bind(candidateId, ctx.tenant.id).first();
    if (!c) return json({ message: "candidate not found", code: "not_found" }, 404);
  }

  // 4. duplicate-assignment guard (UNIQUE(trade_id, candidate_id) also enforces)
  const dup = await db.prepare("SELECT id FROM trade_assignments WHERE tenant_id = ? AND trade_id = ? AND candidate_id = ?")
    .bind(ctx.tenant.id, tradeId, candidateId).first();
  if (dup) return json({ message: "candidate already assigned to this trade", code: "duplicate" }, 409);

  const assignId = crypto.randomUUID();
  stmts.push(
    db.prepare("INSERT INTO trade_assignments (id, tenant_id, trade_id, candidate_id, status, created_at) VALUES (?,?,?,?,?,?)")
      .bind(assignId, ctx.tenant.id, tradeId, candidateId, "selected", now),
  );
  stmts.push(
    db.prepare("INSERT INTO candidate_status_history (id, tenant_id, candidate_id, from_status, to_status, note, changed_by, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), ctx.tenant.id, candidateId, null, "selected", `Assigned to trade ${tradeId}`, ctx.user?.id ?? null, now),
  );

  // 5. atomic commit — D1 batch is transactional; any failure rolls back all.
  try {
    await db.batch(stmts);
  } catch (e: any) {
    await audit(db, {
      tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "rpc.assign",
      entity: "trade_assignments", outcome: "failure", metadata: { error: String(e), tradeId, candidateId }, ip,
    });
    return json({ message: "assignment failed", code: "tx_failed", detail: String(e?.message ?? e) }, 500);
  }

  await audit(db, {
    tenantId: ctx.tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "rpc.assign",
    entity: "trade_assignments", entityId: assignId, outcome: "success",
    metadata: { tradeId, candidateId, capacity, activeCountBefore: activeCount }, ip,
  });
  return json({ ok: true, assignment_id: assignId, candidate_id: candidateId, trade_id: tradeId }, 201);
}

function norm(v: any): any {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "object") return JSON.stringify(v);
  return v;
}

function visaFormForEmbassy(embassy: unknown): string | null {
  const value = String(embassy ?? "").toUpperCase();
  if (!value) return null;
  if (value.includes("KARACHI") || value.includes("KHI")) return "Visa Application - Karachi";
  if (value.includes("ISLAMABAD") || value.includes("ISB")) return "Visa Application - Islamabad";
  return "Visa Application";
}
