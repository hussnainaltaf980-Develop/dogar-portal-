// Auth/crypto/session/audit primitives for the Dogar OEP backend.
//
// Runtime is Cloudflare Workers (Web Crypto only, no Node). We use:
//   - PBKDF2-SHA256 (210k iterations) as the password KDF. Argon2id would need
//     a WASM build not available in this runtime; PBKDF2 with a high iteration
//     count via SubtleCrypto is the appropriate production-grade choice here.
//   - Opaque, high-entropy session + refresh tokens (distinct values), stored
//     server-side in auth_sessions and validated on every request.
//   - One-time, expiring password-reset tokens.
//   - Login throttling + login history + a general audit log.

import type { D1 } from "./rest";
import type { Permission } from "./policy";
import { permissionsForRoles } from "./policy";
import type { Tenant } from "./tenant";

const PBKDF2_ITER = 210_000;
const ACCESS_TTL_MS = 8 * 60 * 60 * 1000;        // 8h access session
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30d refresh window
const RESET_TTL_MS = 60 * 60 * 1000;             // 1h reset token
const THROTTLE_WINDOW_MS = 15 * 60 * 1000;       // 15 min
const THROTTLE_MAX = 8;                           // max failed logins / window

// -------------------- password KDF --------------------
function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomHex(bytes = 16): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function pbkdf2(password: string, salt: string, iterations: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(bits);
}

/** Produce a modern password hash: `pbkdf2$<iter>$<salt>$<hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const hash = await pbkdf2(password, salt, PBKDF2_ITER);
  return `pbkdf2$${PBKDF2_ITER}$${salt}$${hash}`;
}

/**
 * Verify a password. Supports the new PBKDF2 format AND the legacy
 * `salt$sha256hex` format so migrated accounts keep working; callers should
 * transparently upgrade the stored hash on a successful legacy verify.
 */
export async function verifyPassword(password: string, stored: string): Promise<{ ok: boolean; legacy: boolean }> {
  if (!stored) return { ok: false, legacy: false };
  if (stored.startsWith("pbkdf2$")) {
    const [, iterStr, salt, hash] = stored.split("$");
    const iter = parseInt(iterStr, 10) || PBKDF2_ITER;
    const check = await pbkdf2(password, salt, iter);
    return { ok: timingSafeEqual(check, hash), legacy: false };
  }
  // legacy salt$sha256(salt+password)
  const [salt, hash] = stored.split("$");
  if (!salt || !hash) return { ok: false, legacy: false };
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(salt + password));
  return { ok: timingSafeEqual(toHex(buf), hash), legacy: true };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// -------------------- password policy --------------------
export function validatePasswordPolicy(pw: string): string | null {
  if (typeof pw !== "string" || pw.length < 8) return "Password must be at least 8 characters";
  if (pw.length > 200) return "Password too long";
  if (!/[a-zA-Z]/.test(pw)) return "Password must contain a letter";
  if (!/[0-9]/.test(pw)) return "Password must contain a number";
  return null;
}

// -------------------- sessions --------------------
export type SessionTokens = { access_token: string; refresh_token: string; access_expires: string; refresh_expires: string };

export function newAccessToken(): string { return "sess_" + randomHex(24); }
export function newRefreshToken(): string { return "ref_" + randomHex(24); }

export async function createSession(
  db: D1, userId: string, tenantId: string, ip: string | null, ua: string | null,
): Promise<SessionTokens> {
  const access = newAccessToken();
  const refresh = newRefreshToken();
  const now = Date.now();
  const access_expires = new Date(now + ACCESS_TTL_MS).toISOString();
  const refresh_expires = new Date(now + REFRESH_TTL_MS).toISOString();
  await db.prepare(
    `INSERT INTO auth_sessions (token, user_id, tenant_id, refresh_token, expires_at, user_agent, ip, last_seen_at)
     VALUES (?,?,?,?,?,?,?,datetime('now'))`,
  ).bind(access, userId, tenantId, refresh, access_expires, ua ?? null, ip ?? null).run();
  return { access_token: access, refresh_token: refresh, access_expires, refresh_expires };
}

/** Validate an access token; returns the user row + roles or null. */
export async function resolveSession(db: D1, token: string | null, tenantId?: string): Promise<{ user: any; roles: string[] } | null> {
  if (!token) return null;
  const tenantClause = tenantId ? " AND s.tenant_id = ?" : "";
  const row = await db.prepare(
    `SELECT u.* FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > datetime('now')${tenantClause}`,
  ).bind(token, ...(tenantId ? [tenantId] : [])).first<any>();
  if (!row) return null;
  if (row.is_active === 0) return null;
  const rolesRes = tenantId
    ? await db.prepare("SELECT role FROM user_roles WHERE user_id = ? AND tenant_id = ?").bind(row.id, tenantId).all()
    : await db.prepare("SELECT role FROM user_roles WHERE user_id = ?").bind(row.id).all();
  const roles = (rolesRes.results as any[]).map((r) => r.role);
  // best-effort last-seen touch (non-blocking correctness)
  await db.prepare("UPDATE auth_sessions SET last_seen_at = datetime('now') WHERE token = ?").bind(token).run();
  return { user: row, roles };
}

/** Rotate a refresh token into a fresh session; invalidates the old one. */
export async function rotateRefresh(
  db: D1, refreshToken: string, tenantId: string, ip: string | null, ua: string | null,
): Promise<{ tokens: SessionTokens; user: any } | null> {
  const s = await db.prepare(
    `SELECT s.token AS old, u.* FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id
     WHERE s.refresh_token = ? AND s.tenant_id = ? AND datetime(s.created_at, '+30 days') > datetime('now')`,
  ).bind(refreshToken, tenantId).first<any>();
  if (!s) return null;
  if (s.is_active === 0) return null;
  await db.prepare("DELETE FROM auth_sessions WHERE refresh_token = ?").bind(refreshToken).run();
  const tokens = await createSession(db, s.id, tenantId, ip, ua);
  return { tokens, user: s };
}

export async function revokeSession(db: D1, token: string): Promise<void> {
  await db.prepare("DELETE FROM auth_sessions WHERE token = ?").bind(token).run();
}
export async function revokeAllForUser(db: D1, userId: string): Promise<void> {
  await db.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(userId).run();
}

// -------------------- login throttle + history --------------------
export async function isThrottled(db: D1, tenantId: string, email: string, ip: string | null): Promise<boolean> {
  const key = `${(email || "").toLowerCase()}|${ip ?? ""}`;
  const res = await db.prepare(
    `SELECT COUNT(*) AS n FROM login_attempts
     WHERE tenant_id = ? AND key = ? AND datetime(created_at, '+15 minutes') > datetime('now')`,
  ).bind(tenantId, key).first<any>();
  return (res?.n ?? 0) >= THROTTLE_MAX;
}
export async function recordFailedAttempt(db: D1, tenantId: string, email: string, ip: string | null): Promise<void> {
  const key = `${(email || "").toLowerCase()}|${ip ?? ""}`;
  await db.prepare("INSERT INTO login_attempts (id, tenant_id, key) VALUES (?,?,?)").bind(crypto.randomUUID(), tenantId, key).run();
}
export async function clearAttempts(db: D1, tenantId: string, email: string, ip: string | null): Promise<void> {
  const key = `${(email || "").toLowerCase()}|${ip ?? ""}`;
  await db.prepare("DELETE FROM login_attempts WHERE tenant_id = ? AND key = ?").bind(tenantId, key).run();
}
export async function recordLogin(
  db: D1, tenantId: string, userId: string | null, email: string, success: boolean, ip: string | null, ua: string | null,
): Promise<void> {
  await db.prepare(
    "INSERT INTO login_history (id, tenant_id, user_id, email, success, ip, user_agent) VALUES (?,?,?,?,?,?,?)",
  ).bind(crypto.randomUUID(), tenantId, userId, email, success ? 1 : 0, ip ?? null, ua ?? null).run();
}

// -------------------- password reset (one-time, expiring) --------------------
export async function createResetToken(db: D1, userId: string, tenantId: string): Promise<string> {
  const token = "rst_" + randomHex(24);
  const expires = new Date(Date.now() + RESET_TTL_MS).toISOString();
  await db.prepare("INSERT INTO password_resets (token, user_id, tenant_id, expires_at) VALUES (?,?,?,?)")
    .bind(token, userId, tenantId, expires).run();
  return token;
}
export async function consumeResetToken(db: D1, token: string, tenantId: string): Promise<string | null> {
  const row = await db.prepare(
    "SELECT user_id, used_at, expires_at FROM password_resets WHERE token = ? AND tenant_id = ?",
  ).bind(token, tenantId).first<any>();
  if (!row) return null;
  if (row.used_at) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  await db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE token = ?").bind(token).run();
  return row.user_id;
}

// -------------------- audit log --------------------
export async function audit(
  db: D1,
  opts: {
    tenantId?: string | null; actorId?: string | null; actorEmail?: string | null; action: string;
    entity?: string | null; entityId?: string | null; outcome?: string;
    metadata?: any; requestId?: string | null; ip?: string | null;
  },
): Promise<void> {
  try {
    await db.prepare(
      `INSERT INTO audit_log (id, tenant_id, actor_id, actor_email, action, entity, entity_id, outcome, metadata, request_id, ip)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      crypto.randomUUID(), opts.tenantId ?? "dogar", opts.actorId ?? null, opts.actorEmail ?? null, opts.action,
      opts.entity ?? null, opts.entityId ?? null, opts.outcome ?? "success",
      opts.metadata != null ? JSON.stringify(opts.metadata) : null,
      opts.requestId ?? null, opts.ip ?? null,
    ).run();
  } catch { /* audit must never break the request */ }
}

export type AuthContext = { user: any; roles: string[]; perms: Set<Permission>; tenant: Tenant };

export function contextFrom(user: any, roles: string[], tenant: Tenant): AuthContext {
  return { user, roles, perms: permissionsForRoles(roles), tenant };
}
