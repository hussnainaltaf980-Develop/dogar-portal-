// Storage-lite (Phase 4 hardened): stores uploaded objects (candidate photos,
// signatures) as base64 in D1 and serves them back through signed, expiring
// URLs.
//
// Security:
//   - upload/delete require an authenticated caller with documents.print
//     (staff+) — anonymous writes are rejected,
//   - MIME + size + path validation on upload,
//   - "public" objects are NOT served unauthenticated; instead callers request
//     a signed URL (HMAC over bucket/path/expiry) which the GET route verifies,
//   - all mutations are audited.
import type { D1 } from "./rest";
import { json } from "./rest";
import { audit, resolveSession, type AuthContext } from "./security";
import type { Tenant } from "./tenant";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME = new Set([
  "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif",
  "application/pdf",
]);
const SIGN_TTL_MS = 10 * 60 * 1000; // signed URL valid 10 min
// Development-only fallback. Production deployments must provide the binding.
let devSignSecret: string | undefined;
function developmentSignSecret(): string {
  devSignSecret ??= crypto.randomUUID();
  return devSignSecret;
}

async function bufToBase64(buf: ArrayBuffer): Promise<string> {
  let binary = "";
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function safePath(p: string): boolean {
  // no traversal, no leading slash, reasonable charset + length
  if (!p || p.length > 512) return false;
  if (p.includes("..") || p.startsWith("/")) return false;
  return /^[A-Za-z0-9._\-/]+$/.test(p);
}

async function hmac(data: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function physicalPath(tenant: Tenant, path: string): string {
  // Preserve existing Dogar object URLs exactly. Future tenant object keys are
  // physically separated even before their dedicated production storage exists.
  return tenant.id === "dogar" ? path : `${tenant.id}/${path}`;
}

export async function handleStorage(
  db: D1, subpath: string, method: string, req: Request, url: URL, ctx: AuthContext | null, tenant: Tenant, ip: string | null,
  configuredSecret?: string, requireConfiguredSecret = false,
): Promise<Response> {
  const canWrite = !!ctx && (ctx.perms.has("documents.print") || ctx.perms.has("documents.design") || ctx.perms.has("candidates.update"));
  const signSecret = configuredSecret?.trim() || (requireConfiguredSecret ? "" : developmentSignSecret());

  // Create signed URL: POST /storage/v1/object/sign/<bucket>/<path>
  const signMatch = subpath.match(/^\/object\/sign\/([^/]+)\/(.+)$/);
  if (signMatch && method === "POST") {
    if (!ctx) return json({ message: "Unauthorized" }, 401);
    if (!signSecret) return json({ message: "Storage signing is not configured", code: "storage_not_configured" }, 503);
    const [, bucket, rawPath] = signMatch;
    const path = decodeURIComponent(rawPath);
    if (!safePath(path)) return json({ message: "invalid path" }, 400);
    const expires = Date.now() + SIGN_TTL_MS;
    const sig = await hmac(`${tenant.id}|${bucket}/${path}|${expires}`, signSecret);
    const signedURL = `/storage/v1/object/signed/${bucket}/${encodeURIComponent(path)}?exp=${expires}&sig=${sig}`;
    return json({ signedURL, signedUrl: signedURL }, 200);
  }

  // Signed fetch: GET /storage/v1/object/signed/<bucket>/<path>?exp&sig
  const signedGet = subpath.match(/^\/object\/signed\/([^/]+)\/(.+)$/);
  if (signedGet && method === "GET") {
    const [, bucket, rawPath] = signedGet;
    const path = decodeURIComponent(rawPath);
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig") ?? "";
    if (!exp || Date.now() > exp) return json({ message: "signed URL expired" }, 403);
    if (!signSecret) return json({ message: "Storage signing is not configured", code: "storage_not_configured" }, 503);
    const expect = await hmac(`${tenant.id}|${bucket}/${path}|${exp}`, signSecret);
    if (expect !== sig) return json({ message: "invalid signature" }, 403);
    return serveObject(db, tenant, bucket, path);
  }

  // Authenticated fetch. Must present a session either as a Bearer header
  // (ctx already resolved by index.ts) OR as a ?token= query param so the URL
  // can be used directly in an <img src> (which cannot set headers). Objects
  // are never served fully anonymously.
  const getMatch = subpath.match(/^\/object\/(?:public\/|authenticated\/)?([^/]+)\/(.+)$/);
  if (getMatch && method === "GET") {
    let ok = !!ctx;
    if (!ok) {
      const qToken = url.searchParams.get("token");
      if (qToken && qToken.startsWith("sess_")) {
        const r = await resolveSession(db, qToken, tenant.id);
        ok = !!r;
      }
    }
    if (!ok) return json({ message: "Unauthorized" }, 401);
    const [, bucket, rawPath] = getMatch;
    return serveObject(db, tenant, bucket, decodeURIComponent(rawPath));
  }

  // Upload: POST/PUT /storage/v1/object/<bucket>/<path...>
  const objMatch = subpath.match(/^\/object\/([^/]+)\/(.+)$/);
  if (objMatch && (method === "POST" || method === "PUT")) {
    if (!ctx) return json({ message: "Unauthorized" }, 401);
    if (!canWrite) return json({ message: "forbidden", required: "documents.print" }, 403);
    const [, bucket, rawPath] = objMatch;
    const path = decodeURIComponent(rawPath);
    if (!safePath(path)) return json({ message: "invalid path" }, 400);
    const contentType = (req.headers.get("content-type") || "application/octet-stream").split(";")[0].trim();
    if (!ALLOWED_MIME.has(contentType)) return json({ message: `unsupported content-type: ${contentType}` }, 415);
    const buf = await req.arrayBuffer();
    if (buf.byteLength === 0) return json({ message: "empty upload" }, 400);
    if (buf.byteLength > MAX_BYTES) return json({ message: "file too large (max 5MB)" }, 413);
    const b64 = await bufToBase64(buf);
    const storedPath = physicalPath(tenant, path);
    await db.prepare(
      `INSERT INTO storage_objects (tenant_id, bucket, path, content_type, data) VALUES (?,?,?,?,?)
       ON CONFLICT(bucket, path) DO UPDATE SET data = excluded.data, content_type = excluded.content_type, tenant_id = excluded.tenant_id`,
    ).bind(tenant.id, bucket, storedPath, contentType, b64).run();
    await audit(db, { tenantId: tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "storage.upload", entity: "storage_objects", entityId: `${bucket}/${path}`, metadata: { contentType, bytes: buf.byteLength }, ip });
    return json({ Key: `${bucket}/${path}`, path }, 200);
  }

  if (objMatch && method === "DELETE") {
    if (!ctx) return json({ message: "Unauthorized" }, 401);
    if (!canWrite) return json({ message: "forbidden", required: "documents.print" }, 403);
    const [, bucket, rawPath] = objMatch;
    const path = decodeURIComponent(rawPath);
    await db.prepare("DELETE FROM storage_objects WHERE tenant_id = ? AND bucket = ? AND path = ?").bind(tenant.id, bucket, physicalPath(tenant, path)).run();
    await audit(db, { tenantId: tenant.id, actorId: ctx.user?.id, actorEmail: ctx.user?.email, action: "storage.delete", entity: "storage_objects", entityId: `${bucket}/${path}`, ip });
    return json({}, 200);
  }

  return json({ message: "not found" }, 404);
}

async function serveObject(db: D1, tenant: Tenant, bucket: string, path: string): Promise<Response> {
  const row = await db.prepare("SELECT data, content_type FROM storage_objects WHERE tenant_id = ? AND bucket = ? AND path = ?")
    .bind(tenant.id, bucket, physicalPath(tenant, path)).first<any>();
  if (!row) return json({ message: "Object not found" }, 404);
  const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
  return new Response(bytes, {
    status: 200,
    headers: { "content-type": row.content_type || "application/octet-stream", "cache-control": "private, max-age=600" },
  });
}
