// Dogar OEP Portal — Cloudflare Pages Functions entry (Hono).
// Implements a Supabase-compatible API (/rest, /auth, /storage) over D1 and
// serves the built SPA for everything else.
//
// SECURITY (Phases 1/2/19): /rest/v1/* is guarded server-side — every request
// must present a valid session (resolved against D1). Unauthenticated access
// is rejected with 401 before any query runs. Security headers are applied to
// every response.
import { Hono, type Context, type Next } from "hono";
import { cors } from "hono/cors";
import { handleRest, json } from "./rest";
import { handleAuth } from "./auth";
import { handleStorage } from "./storage";
import { handleRpc } from "./rpc";
import { resolveSession, contextFrom, audit } from "./security";
import { publicTenantConfig, resolveTenant } from "./tenant";

type Bindings = {
  DB: D1Database;
  APP_ORIGIN?: string;
  STORAGE_SIGN_SECRET?: string;
  DEFAULT_TENANT_ID?: string;
  TENANT_RESOLUTION_MODE?: string;
};
type AppContext = Context<{ Bindings: Bindings }>;

const MAX_JSON_BODY_BYTES = 1_048_576;

function oversizedJson(c: AppContext): Response | null {
  const rawLength = c.req.header("content-length");
  const length = rawLength ? Number(rawLength) : 0;
  return Number.isFinite(length) && length > MAX_JSON_BODY_BYTES
    ? json({ message: "Request body too large", code: "request_too_large" }, 413)
    : null;
}

function internalError(scope: string, error: unknown): Response {
  console.error(`[${scope}]`, error);
  return json({ message: "Internal server error", code: "internal_error" }, 500);
}

const app = new Hono<{ Bindings: Bindings }>();

const corsMiddleware = (c: AppContext, next: Next) => {
  const allowedOrigins = new Set((c.env.APP_ORIGIN ?? "").split(",").map((origin) => origin.trim()).filter(Boolean));
  return cors({
    origin: (origin) => (origin && allowedOrigins.has(origin) ? origin : ""),
    allowHeaders: ["Authorization", "Content-Type", "apikey", "x-client-info"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    maxAge: 600,
  })(c, next);
};

app.use("/rest/*", corsMiddleware);
app.use("/auth/*", corsMiddleware);
app.use("/storage/*", corsMiddleware);
app.use("/rpc/*", corsMiddleware);

// ---- security headers (Phase 19) ----------------------------------------
app.use("*", async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  h.set("Permissions-Policy", "geolocation=(), microphone=(), camera=(), payment=()");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("X-XSS-Protection", "0");
  // CSP: keep the SPA self-contained; no wildcard scripts, external scripts,
  // or eval allowances are enabled by the runtime policy.
  if (!h.has("Content-Security-Policy")) {
    h.set(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join("; "),
    );
  }
});

function tokenFromHeaders(headers: Headers): string | null {
  const auth = headers.get("authorization");
  if (auth && auth.startsWith("Bearer ")) {
    const t = auth.slice(7);
    // The apikey (anon) is also sent as Bearer for unauthenticated calls; ignore it.
    if (t.startsWith("sess_")) return t;
  }
  return null;
}

function clientIp(headers: Headers): string | null {
  return headers.get("cf-connecting-ip") || headers.get("x-forwarded-for") || null;
}

async function requestTenant(c: AppContext) {
  return resolveTenant(c.env.DB, c.req.url, c.env);
}

// Tenant branding is a public, non-sensitive bootstrap payload. It is resolved
// from the host only, never from a client-selected tenant value.
app.get("/tenant/v1/config", async (c) => {
  const tenant = await requestTenant(c);
  if (!tenant) return json({ message: "Tenant not found", code: "tenant_not_found" }, 404);
  return json(publicTenantConfig(tenant), 200);
});

// ---- REST (PostgREST-compatible) — AUTHENTICATED ------------------------
app.all("/rest/v1/:table", async (c) => {
  const table = c.req.param("table");
  const url = new URL(c.req.url);
  const headers = c.req.raw.headers;
  const tenant = await requestTenant(c);
  if (!tenant) return json({ message: "Tenant not found", code: "tenant_not_found" }, 404);

  // Phase 1: hard auth guard. No valid session -> 401, before any query.
  const token = tokenFromHeaders(headers);
  const resolved = await resolveSession(c.env.DB, token, tenant.id);
  if (!resolved) {
    return json({ message: "Unauthorized", code: "not_authenticated" }, 401);
  }
  const ctx = contextFrom(resolved.user, resolved.roles, tenant);

  const sizeError = oversizedJson(c);
  if (sizeError) return sizeError;
  let body: any = undefined;
  if (["POST", "PATCH", "PUT"].includes(c.req.method)) {
    try { body = await c.req.json(); } catch { body = undefined; }
  }
  try {
    const res = await handleRest(c.env.DB, c.req.method, table, url, body, headers, ctx);
    // Phase 21: audit all mutations (best-effort).
    if (["POST", "PATCH", "PUT", "DELETE"].includes(c.req.method) && res.status < 400) {
      // Resolve the affected entity id so the audit trail is queryable per record.
      // Priority: an `id=eq.X` filter, else a candidate_id/*_id in the body,
      // else the body's own id.
      const idFilter = url.searchParams.get("id");
      let entityId: string | undefined;
      if (idFilter && idFilter.startsWith("eq.")) entityId = idFilter.slice(3);
      const b = Array.isArray(body) ? body[0] : body;
      if (!entityId && b && typeof b === "object") {
        entityId = b.candidate_id || b.demand_file_id || b.client_id || b.id || undefined;
      }
      await audit(c.env.DB, {
        tenantId: tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email,
        action: `${c.req.method} ${table}`, entity: table, entityId,
        outcome: "success", ip: clientIp(headers),
        metadata: { query: url.search },
      });
    }
    return res;
  } catch (e: any) {
    return internalError("rest", e);
  }
});

// ---- RPC (transactional operations, Phase 6) — AUTHENTICATED ------------
app.all("/rpc/:fn", async (c) => {
  const fn = c.req.param("fn");
  const headers = c.req.raw.headers;
  const tenant = await requestTenant(c);
  if (!tenant) return json({ message: "Tenant not found", code: "tenant_not_found" }, 404);
  const token = tokenFromHeaders(headers);
  const resolved = await resolveSession(c.env.DB, token, tenant.id);
  if (!resolved) return json({ message: "Unauthorized", code: "not_authenticated" }, 401);
  const ctx = contextFrom(resolved.user, resolved.roles, tenant);
  const sizeError = oversizedJson(c);
  if (sizeError) return sizeError;
  let body: any = undefined;
  if (["POST", "PUT"].includes(c.req.method)) {
    try { body = await c.req.json(); } catch { body = undefined; }
  }
  try {
    return await handleRpc(c.env.DB, fn, body, ctx, clientIp(headers));
  } catch (e: any) {
    return internalError("rpc", e);
  }
});

// ---- Auth (GoTrue-lite) — PUBLIC endpoints ------------------------------
app.all("/auth/v1/*", async (c) => {
  const url = new URL(c.req.url);
  const path = url.pathname.replace(/^\/auth\/v1/, "");
  const tenant = await requestTenant(c);
  if (!tenant) return json({ message: "Tenant not found", code: "tenant_not_found" }, 404);
  const sizeError = oversizedJson(c);
  if (sizeError) return sizeError;
  let body: any = undefined;
  if (["POST", "PUT"].includes(c.req.method)) {
    try { body = await c.req.json(); } catch { body = undefined; }
  }
  const token = tokenFromHeaders(c.req.raw.headers);
  try {
    return await handleAuth(c.env.DB, path, c.req.method, body, url, token, tenant, {
      ip: clientIp(c.req.raw.headers),
      ua: c.req.raw.headers.get("user-agent"),
    });
  } catch (e: any) {
    return internalError("auth", e);
  }
});

// ---- Storage — AUTHENTICATED (guarded inside handleStorage) -------------
app.all("/storage/v1/*", async (c) => {
  const url = new URL(c.req.url);
  const sub = url.pathname.replace(/^\/storage\/v1/, "");
  const headers = c.req.raw.headers;
  const tenant = await requestTenant(c);
  if (!tenant) return json({ message: "Tenant not found", code: "tenant_not_found" }, 404);
  const token = tokenFromHeaders(headers);
  const resolved = await resolveSession(c.env.DB, token, tenant.id);
  const ctx = resolved ? contextFrom(resolved.user, resolved.roles, tenant) : null;
  try {
    return await handleStorage(c.env.DB, sub, c.req.method, c.req.raw, url, ctx, tenant, clientIp(headers), c.env.STORAGE_SIGN_SECRET, Boolean(c.env.APP_ORIGIN));
  } catch (e: any) {
    return internalError("storage", e);
  }
});

// ---- Health / readiness --------------------------------------------------
const REQUIRED_READY_TABLES = [
  "auth_users", "auth_sessions", "profiles", "user_roles", "clients",
  "demand_files", "demand_trades", "candidates", "trade_assignments",
  "document_templates", "document_print_logs", "audit_log",
];

async function databaseReadiness(db: D1Database) {
  const placeholders = REQUIRED_READY_TABLES.map(() => "?").join(",");
  const rows = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${placeholders})`)
    .bind(...REQUIRED_READY_TABLES)
    .all<{ name: string }>();
  const present = new Set((rows.results ?? []).map((row) => row.name));
  const missing = REQUIRED_READY_TABLES.filter((name) => !present.has(name));
  if (missing.length > 0) return { ready: false, missing_tables: missing, counts: null };
  const counts = await db
    .prepare("SELECT (SELECT COUNT(*) FROM auth_users) AS users, (SELECT COUNT(*) FROM clients) AS clients, (SELECT COUNT(*) FROM demand_files) AS demand_files, (SELECT COUNT(*) FROM candidates) AS candidates")
    .first<{ users: number; clients: number; demand_files: number; candidates: number }>();
  const ready = Boolean(counts && counts.users > 0);
  return { ready, missing_tables: [], counts: counts ?? { users: 0, clients: 0, demand_files: 0, candidates: 0 } };
}

app.get("/healthz", async (c) => {
  try {
    const readiness = await databaseReadiness(c.env.DB);
    return c.json({ ok: readiness.ready, service: "dogar-oep", readiness }, readiness.ready ? 200 : 503);
  } catch {
    return c.json({ ok: false, service: "dogar-oep", readiness: { ready: false, reason: "database_unavailable" } }, 503);
  }
});

app.get("/readyz", async (c) => {
  try {
    const readiness = await databaseReadiness(c.env.DB);
    return c.json({ ok: readiness.ready, service: "dogar-oep", readiness }, readiness.ready ? 200 : 503);
  } catch {
    return c.json({ ok: false, service: "dogar-oep", readiness: { ready: false, reason: "database_unavailable" } }, 503);
  }
});

export default app;
