// GoTrue-lite: password auth + sessions backed by D1.
//
// Phase 3 hardening:
//   - PBKDF2-SHA256 KDF (security.ts), transparent upgrade of legacy hashes
//   - password policy enforced on signup / password change
//   - distinct access (8h) + refresh (30d) tokens, server-validated + rotated
//   - login throttling + login history
//   - one-time, expiring password reset tokens
//   - NO "first signup becomes admin" — new users get NO role until an admin
//     grants one (self-service signup is effectively disabled for privilege).
import type { D1 } from "./rest";
import { json } from "./rest";
import {
  hashPassword, verifyPassword, validatePasswordPolicy,
  createSession, resolveSession, rotateRefresh, revokeSession,
  isThrottled, recordFailedAttempt, clearAttempts, recordLogin,
  createResetToken, consumeResetToken, audit,
} from "./security";
import type { Tenant } from "./tenant";

type ReqMeta = { ip: string | null; ua: string | null };

function userObj(u: any) {
  return {
    id: u.id,
    email: u.email,
    user_metadata: { full_name: u.full_name },
    app_metadata: {},
    aud: "authenticated",
    role: "authenticated",
    created_at: u.created_at,
  };
}

function sessionObj(tokens: { access_token: string; refresh_token: string }, u: any) {
  return {
    access_token: tokens.access_token,
    token_type: "bearer",
    expires_in: 60 * 60 * 8, // 8h access window
    refresh_token: tokens.refresh_token,
    user: userObj(u),
  };
}

async function userForAccessToken(db: D1, token: string | null, tenantId: string): Promise<any | null> {
  const r = await resolveSession(db, token, tenantId);
  return r?.user ?? null;
}

export async function handleAuth(
  db: D1, path: string, method: string, body: any, url: URL, token: string | null, tenant: Tenant, meta: ReqMeta,
): Promise<Response> {
  // POST /auth/v1/signup
  if (path === "/signup" && method === "POST") {
    const { email, password, data } = body ?? {};
    if (!email || !password) return json({ error: "invalid", msg: "Email and password required" }, 400);
    const policyErr = validatePasswordPolicy(password);
    if (policyErr) return json({ error: "weak_password", msg: policyErr }, 400);
    const existing = await db.prepare("SELECT id FROM auth_users WHERE email = ?").bind(email).first();
    if (existing) return json({ code: 422, msg: "User already registered", error_description: "already registered" }, 400);
    const id = crypto.randomUUID();
    const ph = await hashPassword(password);
    const fullName = data?.full_name ?? "";
    await db.prepare("INSERT INTO auth_users (id,email,password_hash,full_name,is_active) VALUES (?,?,?,?,1)")
      .bind(id, email, ph, fullName).run();
    await db.prepare("INSERT INTO profiles (id, tenant_id, full_name, email) VALUES (?,?,?,?)").bind(id, tenant.id, fullName, email).run();
    // NO automatic role assignment. New users are inert until an admin grants
    // a role via the Users module. (Removes the first-signup-becomes-admin hole.)
    const u = await db.prepare("SELECT * FROM auth_users WHERE id = ?").bind(id).first<any>();
    const tokens = await createSession(db, id, tenant.id, meta.ip, meta.ua);
    await audit(db, { tenantId: tenant.id, actorId: id, actorEmail: email, action: "auth.signup", entity: "auth_users", entityId: id, ip: meta.ip });
    return json(sessionObj(tokens, u), 200);
  }

  // POST /auth/v1/token?grant_type=password | refresh_token
  if (path === "/token" && method === "POST") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const { email, password } = body ?? {};
      if (!email || !password) return json({ error: "invalid_grant", error_description: "Missing credentials" }, 400);
      if (await isThrottled(db, tenant.id, email, meta.ip)) {
        await audit(db, { tenantId: tenant.id, actorEmail: email, action: "auth.login", outcome: "throttled", ip: meta.ip });
        return json({ error: "too_many_requests", error_description: "Too many attempts. Try again later." }, 429);
      }
      const u = await db.prepare(
        `SELECT u.* FROM auth_users u JOIN tenant_memberships m ON m.user_id = u.id
         WHERE u.email = ? AND m.tenant_id = ? AND m.is_active = 1`,
      ).bind(email, tenant.id).first<any>();
      const vr = u ? await verifyPassword(password, u.password_hash) : { ok: false, legacy: false };
      if (!u || !vr.ok || u.is_active === 0) {
        await recordFailedAttempt(db, tenant.id, email, meta.ip);
        await recordLogin(db, tenant.id, u?.id ?? null, email, false, meta.ip, meta.ua);
        await audit(db, { tenantId: tenant.id, actorId: u?.id, actorEmail: email, action: "auth.login", outcome: "failure", ip: meta.ip });
        return json({ error: "invalid_grant", error_description: "Invalid login credentials" }, 400);
      }
      // Transparent hash upgrade for legacy accounts.
      if (vr.legacy) {
        const nph = await hashPassword(password);
        await db.prepare("UPDATE auth_users SET password_hash = ? WHERE id = ?").bind(nph, u.id).run();
      }
      await clearAttempts(db, tenant.id, email, meta.ip);
      await recordLogin(db, tenant.id, u.id, email, true, meta.ip, meta.ua);
      const tokens = await createSession(db, u.id, tenant.id, meta.ip, meta.ua);
      await audit(db, { tenantId: tenant.id, actorId: u.id, actorEmail: email, action: "auth.login", outcome: "success", ip: meta.ip });
      return json(sessionObj(tokens, u), 200);
    }
    if (grant === "refresh_token") {
      const refresh = body?.refresh_token;
      if (!refresh) return json({ error: "invalid_grant" }, 400);
      const rot = await rotateRefresh(db, refresh, tenant.id, meta.ip, meta.ua);
      if (!rot) return json({ error: "invalid_grant", error_description: "Invalid refresh token" }, 400);
      return json(sessionObj(rot.tokens, rot.user), 200);
    }
    return json({ error: "unsupported_grant_type" }, 400);
  }

  // GET /auth/v1/user
  if (path === "/user" && method === "GET") {
    const u = await userForAccessToken(db, token, tenant.id);
    if (!u) return json({ message: "Unauthorized" }, 401);
    return json(userObj(u), 200);
  }

  // PUT /auth/v1/user  (updateUser — password / metadata for the caller only)
  if (path === "/user" && method === "PUT") {
    const u = await userForAccessToken(db, token, tenant.id);
    if (!u) return json({ message: "Unauthorized" }, 401);
    if (body?.password) {
      const policyErr = validatePasswordPolicy(body.password);
      if (policyErr) return json({ error: "weak_password", msg: policyErr }, 400);
      const ph = await hashPassword(body.password);
      await db.prepare("UPDATE auth_users SET password_hash = ?, must_change_password = 0 WHERE id = ?").bind(ph, u.id).run();
      await audit(db, { actorId: u.id, actorEmail: u.email, action: "auth.password_change", entity: "auth_users", entityId: u.id });
    }
    if (body?.data?.full_name != null) {
      await db.prepare("UPDATE auth_users SET full_name = ? WHERE id = ?").bind(body.data.full_name, u.id).run();
      await db.prepare("UPDATE profiles SET full_name = ? WHERE id = ? AND tenant_id = ?").bind(body.data.full_name, u.id, tenant.id).run();
    }
    const nu = await db.prepare("SELECT * FROM auth_users WHERE id = ?").bind(u.id).first<any>();
    return json(userObj(nu), 200);
  }

  // POST /auth/v1/logout  (revoke current session)
  if (path === "/logout" && method === "POST") {
    if (token) {
      const u = await userForAccessToken(db, token, tenant.id);
      await revokeSession(db, token);
      if (u) await audit(db, { tenantId: tenant.id, actorId: u.id, actorEmail: u.email, action: "auth.logout", ip: meta.ip });
    }
    return new Response(null, { status: 204 });
  }

  // POST /auth/v1/recover  (request a one-time reset token)
  // In the sandbox there is no email transport; we mint a token and, for the
  // admin's convenience, return it ONLY when the caller is already an admin
  // (used by the Users module "reset password" action). Anonymous callers get
  // a generic 200 with no token (no user enumeration).
  if (path === "/recover" && method === "POST") {
    const email = body?.email;
    if (!email) return json({}, 200);
    const target = await db.prepare(
      `SELECT u.id FROM auth_users u JOIN tenant_memberships m ON m.user_id = u.id
       WHERE u.email = ? AND m.tenant_id = ? AND m.is_active = 1`,
    ).bind(email, tenant.id).first<any>();
    if (!target) return json({}, 200); // do not reveal existence
    // Only an authenticated admin receives the actual token back.
    const caller = await resolveSession(db, token, tenant.id);
    const callerIsAdmin = caller?.roles?.includes("admin");
    const rt = await createResetToken(db, target.id, tenant.id);
    await audit(db, { tenantId: tenant.id, actorId: caller?.user?.id ?? null, action: "auth.reset_requested", entity: "auth_users", entityId: target.id, ip: meta.ip });
    return json(callerIsAdmin ? { reset_token: rt } : {}, 200);
  }

  // POST /auth/v1/reset  (consume a one-time token + set new password)
  if (path === "/reset" && method === "POST") {
    const { token: rt, password } = body ?? {};
    if (!rt || !password) return json({ error: "invalid", msg: "token and password required" }, 400);
    const policyErr = validatePasswordPolicy(password);
    if (policyErr) return json({ error: "weak_password", msg: policyErr }, 400);
    const userId = await consumeResetToken(db, rt, tenant.id);
    if (!userId) return json({ error: "invalid_token", msg: "Reset token invalid or expired" }, 400);
    const ph = await hashPassword(password);
    await db.prepare("UPDATE auth_users SET password_hash = ?, must_change_password = 0 WHERE id = ?").bind(ph, userId).run();
    // revoke all sessions for safety
    await db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(userId).run();
    await audit(db, { tenantId: tenant.id, actorId: userId, action: "auth.password_reset", entity: "auth_users", entityId: userId, ip: meta.ip });
    return json({ ok: true }, 200);
  }

  return json({ message: "not found" }, 404);
}
