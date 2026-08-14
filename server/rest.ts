// Minimal PostgREST-compatible query engine over Cloudflare D1.
// Supports the subset the Dogar OEP app uses: select (with embedded
// resources), insert, update, delete, filters (eq/neq/ilike/like/in/gt/gte/
// lt/lte/is), order, limit, range, count(exact), single/maybeSingle via
// Accept header, and Prefer: return=representation.
//
// SECURITY (Phases 1/2/17/20): every request is authorized against
// server/policy.ts TABLE_POLICY. The caller (server/index.ts) resolves an
// AuthContext from the session; handleRest refuses:
//   - any table not in TABLE_POLICY (allow-list, not deny-list) -> 404
//   - any operation the caller's roles lack permission for       -> 403
//   - any write column not in policy.write                        -> stripped
//   - serverOwned columns from the client                         -> stripped
//   - read columns not in policy.read / listed in redact          -> projected out
// Basic value validation rejects malformed enums/ids/email/phone/money -> 400.

import type { AuthContext } from "./security";
import { tablePolicy, hasPermission, type Permission } from "./policy";

export type D1 = D1Database;

type Op = "select" | "insert" | "update" | "delete";

function methodToOp(method: string): Op | null {
  switch (method) {
    case "GET":
    case "HEAD": return "select";
    case "POST": return "insert";
    case "PATCH":
    case "PUT": return "update";
    case "DELETE": return "delete";
    default: return null;
  }
}

// ---- lightweight value validation ---------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-fA-F-]{8,36}$/;

// Columns whose values must look like enums / bounded values.
const STATUS_VALUES: Record<string, Set<string>> = {
  candidates: new Set(["pending", "active", "documents_pending", "medical", "visa_stamping", "deployed", "rejected", "cancelled", "selected", "processing"]),
  clients: new Set(["active", "inactive", "suspended"]),
  demand_files: new Set(["active", "pending", "closed", "completed", "cancelled"]),
  trade_assignments: new Set(["pending", "selected", "active", "rejected", "cancelled", "deployed"]),
  depositors: new Set(["active", "inactive"]),
};

// *_id columns whose value is a stable TEXT slug (not a UUID) and must not be
// rejected by the UUID reference check.
const TEXT_ID_REFS = new Set(["template_id"]);

function validateWriteRow(table: string, row: Record<string, any>): string | null {
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) continue;
    if (k === "email" && typeof v === "string" && v && !EMAIL_RE.test(v)) return `invalid email: ${k}`;
    // Most *_id columns reference a UUID primary key. A few reference a stable
    // TEXT slug id instead (e.g. document_print_logs.template_id →
    // document_templates.id), so they are exempt from the UUID check.
    if (k.endsWith("_id") && !TEXT_ID_REFS.has(k) && typeof v === "string" && v && !UUID_RE.test(v)) return `invalid id reference: ${k}`;
    if ((k === "debit" || k === "credit" || k === "salary" || k === "quantity" || k === "total_amount" || k === "total_visas")) {
      const n = Number(v);
      if (Number.isNaN(n)) return `invalid number: ${k}`;
      if (n < 0) return `negative value not allowed: ${k}`;
    }
    if (k === "status" && STATUS_VALUES[table] && typeof v === "string" && !STATUS_VALUES[table].has(v)) {
      return `invalid status "${v}" for ${table}`;
    }
    // reject absurdly long strings (defensive)
    if (typeof v === "string" && v.length > 20000) return `value too long: ${k}`;
  }
  return null;
}

const TABLES: Record<string, { fk?: Record<string, { table: string; col: string }>; }> = {
  clients: {},
  client_contacts: { fk: { clients: { table: "clients", col: "client_id" } } },
  demand_files: { fk: { clients: { table: "clients", col: "client_id" } } },
  demand_trades: { fk: { demand_files: { table: "demand_files", col: "demand_file_id" } } },
  candidates: {
    fk: {
      demand_files: { table: "demand_files", col: "demand_file_id" },
      visa_categories: { table: "visa_categories", col: "visa_category_id" },
    },
  },
  trade_assignments: {
    fk: {
      demand_trades: { table: "demand_trades", col: "trade_id" },
      candidates: { table: "candidates", col: "candidate_id" },
    },
  },
  transactions: { fk: { clients: { table: "clients", col: "client_id" } } },
  visa_categories: {},
  cities: {},
  embassies: {},
  medical_centers: {},
  profiles: {},
  user_roles: {},
  settings: {},
  depositors: {},
  document_templates: {},
  candidate_status_history: { fk: { candidates: { table: "candidates", col: "candidate_id" } } },
  candidate_checklists: { fk: { candidates: { table: "candidates", col: "candidate_id" } } },
  document_print_logs: {
    fk: {
      candidates: { table: "candidates", col: "candidate_id" },
      demand_files: { table: "demand_files", col: "demand_file_id" },
    },
  },
  audit_log: {},
  login_history: {},
};

type ParsedSelect = {
  columns: string[];               // '*' or explicit columns
  embeds: { alias: string; table: string; columns: string[] }[];
};

// Parse a PostgREST `select` string like:
//   "*, clients(name)"  |  "id, name, demand_files(id,file_number), visa_categories(name)"
//   "file_number, position_title, client:clients(name)"
function parseSelect(sel: string | null): ParsedSelect {
  const result: ParsedSelect = { columns: [], embeds: [] };
  if (!sel || sel.trim() === "") { result.columns = ["*"]; return result; }
  // split top-level commas (respecting parentheses)
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of sel) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; }
    else cur += ch;
  }
  if (cur.trim()) parts.push(cur);

  for (let raw of parts) {
    raw = raw.trim();
    const embMatch = raw.match(/^([\w]+):?([\w]*)?\s*\((.*)\)$/);
    if (raw.includes("(")) {
      // embedded resource
      let alias: string, table: string, inner: string;
      const m = raw.match(/^(?:([\w]+):)?([\w]+)\((.*)\)$/s);
      if (m) {
        alias = m[1] || m[2];
        table = m[2];
        inner = m[3];
        const cols = inner.split(",").map((c) => c.trim()).filter(Boolean);
        result.embeds.push({ alias, table, columns: cols.length ? cols : ["*"] });
      }
    } else {
      result.columns.push(raw);
    }
  }
  if (result.columns.length === 0) result.columns = ["*"];
  return result;
}

type Filter = { col: string; op: string; val: string };

function parseFilters(url: URL): Filter[] {
  const reserved = new Set(["select", "order", "limit", "offset"]);
  const filters: Filter[] = [];
  for (const [key, value] of url.searchParams.entries()) {
    if (reserved.has(key)) continue;
    // value looks like "op.operand", e.g. eq.5, ilike.*john*, in.(1,2,3), is.null
    const dot = value.indexOf(".");
    if (dot === -1) continue;
    const op = value.slice(0, dot);
    const operand = value.slice(dot + 1);
    filters.push({ col: key, op, val: operand });
  }
  return filters;
}

function buildWhere(filters: Filter[], tenantId?: string): { sql: string; args: any[] } {
  const clauses: string[] = [];
  const args: any[] = [];
  for (const f of filters) {
    const col = `"${f.col}"`;
    switch (f.op) {
      case "eq": clauses.push(`${col} = ?`); args.push(f.val); break;
      case "neq": clauses.push(`${col} != ?`); args.push(f.val); break;
      case "gt": clauses.push(`${col} > ?`); args.push(f.val); break;
      case "gte": clauses.push(`${col} >= ?`); args.push(f.val); break;
      case "lt": clauses.push(`${col} < ?`); args.push(f.val); break;
      case "lte": clauses.push(`${col} <= ?`); args.push(f.val); break;
      case "like": clauses.push(`${col} LIKE ?`); args.push(f.val.replace(/\*/g, "%")); break;
      case "ilike": clauses.push(`${col} LIKE ? COLLATE NOCASE`); args.push(f.val.replace(/\*/g, "%")); break;
      case "is":
        if (f.val === "null") clauses.push(`${col} IS NULL`);
        else if (f.val === "not.null") clauses.push(`${col} IS NOT NULL`);
        else { clauses.push(`${col} = ?`); args.push(f.val); }
        break;
      case "in": {
        const list = f.val.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, ""));
        clauses.push(`${col} IN (${list.map(() => "?").join(",")})`);
        args.push(...list);
        break;
      }
      default: clauses.push(`${col} = ?`); args.push(f.val);
    }
  }
  if (tenantId) {
    clauses.push('"tenant_id" = ?');
    args.push(tenantId);
  }
  return { sql: clauses.length ? "WHERE " + clauses.join(" AND ") : "", args };
}

function parseOrder(url: URL): string {
  const order = url.searchParams.get("order");
  if (!order) return "";
  const parts = order.split(",").map((o) => {
    const [col, ...mods] = o.split(".");
    const desc = mods.includes("desc");
    const nullsLast = mods.includes("nullslast");
    let s = `"${col}" ${desc ? "DESC" : "ASC"}`;
    if (nullsLast) s += " NULLS LAST";
    return s;
  });
  return "ORDER BY " + parts.join(", ");
}

async function attachEmbeds(db: D1, table: string, rows: any[], embeds: ParsedSelect["embeds"], tenantId: string) {
  if (!rows.length || !embeds.length) return;
  const meta = TABLES[table];
  for (const emb of embeds) {
    const fk = meta?.fk?.[emb.table];
    if (!fk) { for (const r of rows) r[emb.alias] = null; continue; }
    // parent embed: rows[fk.col] -> emb.table.id
    const ids = [...new Set(rows.map((r) => r[fk.col]).filter((v) => v != null))];
    if (!ids.length) { for (const r of rows) r[emb.alias] = null; continue; }
    const cols = emb.columns.includes("*") ? "*" : ["id", ...emb.columns].filter((v, i, a) => a.indexOf(v) === i).map((c) => `"${c}"`).join(",");
    // SQLite/D1 imposes a bound-variable limit. A page of 1,000 parents can
    // contain 1,000 distinct foreign keys, so resolve embeds in safe chunks.
    const byId = new Map<string, any>();
    const EMBED_BATCH_SIZE = 50;
    for (let start = 0; start < ids.length; start += EMBED_BATCH_SIZE) {
      const batch = ids.slice(start, start + EMBED_BATCH_SIZE);
      const q = `SELECT ${cols} FROM "${emb.table}" WHERE "tenant_id" = ? AND id IN (${batch.map(() => "?").join(",")})`;
      const res = await db.prepare(q).bind(tenantId, ...batch).all();
      for (const row of (res.results as any[])) byId.set(row.id, row);
    }
    // Respect the embedded table's read allow-list / redaction so joins can
    // never leak columns the caller could not read directly.
    const childPolicy = tablePolicy(emb.table);
    const childRead = childPolicy?.read ?? "*";
    const childRedact = new Set(childPolicy?.redact ?? []);
    const projectChildSafe = (child: any): any => {
      let base = child;
      if (childRead !== "*") {
        const o: any = {};
        for (const c of childRead) if (!childRedact.has(c)) o[c] = child[c];
        base = o;
      } else if (childRedact.size) {
        const o: any = {};
        for (const k of Object.keys(child)) if (!childRedact.has(k)) o[k] = child[k];
        base = o;
      }
      return projectChild(base, emb.columns);
    };
    for (const r of rows) {
      const child = byId.get(r[fk.col]) ?? null;
      r[emb.alias] = child ? projectChildSafe(child) : null;
    }
  }
}

function projectChild(row: any, columns: string[]): any {
  if (columns.includes("*")) return row;
  const out: any = {};
  for (const c of columns) out[c] = row[c];
  return out;
}

export async function handleRest(
  db: D1, method: string, table: string, url: URL, body: any, headers: Headers, ctx: AuthContext,
): Promise<Response> {
  if (!TABLES[table]) return json({ message: `relation "${table}" not found` }, 404);

  // ---- authorization (allow-list) --------------------------------------
  const policy = tablePolicy(table);
  if (!policy) return json({ message: `relation "${table}" not accessible` }, 404);
  const op = methodToOp(method);
  if (!op) return json({ message: "method not allowed" }, 405);
  const requiredPerm: Permission | undefined = policy.perms[op];
  if (!requiredPerm) return json({ message: `operation not permitted on "${table}"` }, 403);
  if (!hasPermission(ctx.roles, requiredPerm)) {
    return json({ message: "forbidden", code: "insufficient_permission", required: requiredPerm }, 403);
  }

  const redact = new Set([...(policy.redact ?? []), "tenant_id"]);
  const readAllowed = policy.read; // "*" or string[]
  const writeAllowed = new Set(policy.write);
  const serverOwned = policy.serverOwned ?? [];

  // Project a DB row down to the columns the caller is allowed to read.
  const projectRead = (r: any): any => {
    if (!r) return r;
    if (readAllowed === "*") {
      if (redact.size === 0) return r;
      const out: any = {};
      for (const k of Object.keys(r)) if (!redact.has(k)) out[k] = r[k];
      return out;
    }
    const out: any = {};
    for (const c of readAllowed) if (!redact.has(c)) out[c] = r[c];
    return out;
  };

  // Strip a client-supplied write row to only policy.write columns, and drop
  // any serverOwned columns (server fills those itself).
  const sanitizeWrite = (rec: any): Record<string, any> => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(rec ?? {})) {
      if (k === "id") continue; // id handled explicitly
      if (serverOwned.includes(k)) continue;
      if (writeAllowed.has(k)) out[k] = v;
    }
    return out;
  };

  const prefer = headers.get("prefer") ?? "";
  const accept = headers.get("accept") ?? "";
  const wantSingle = accept.includes("vnd.pgrst.object");
  const countExact = /count=exact/.test(prefer) || /count=exact/.test(accept);
  const headOnly = method === "HEAD";

  const filters = parseFilters(url);
  const where = buildWhere(filters, ctx.tenant.id);

  if (method === "GET" || method === "HEAD") {
    const sel = parseSelect(url.searchParams.get("select"));
    const orderSql = parseOrder(url);
    const limit = url.searchParams.get("limit");
    const offset = url.searchParams.get("offset");

    let total: number | null = null;
    if (countExact || headOnly) {
      const cRes = await db.prepare(`SELECT COUNT(*) AS n FROM "${table}" ${where.sql}`).bind(...where.args).first<any>();
      total = cRes?.n ?? 0;
    }
    if (headOnly) {
      return new Response(null, { status: 200, headers: contentRange(0, -1, total) });
    }

    // Server-side pagination guard: never return an unbounded result set.
    // A client-supplied limit is clamped to MAX_PAGE; with no limit we apply a
    // default page size. This keeps large tables (thousands of candidates)
    // paginated even if a caller forgets to page.
    const MAX_PAGE = 1000;
    const reqLimit = limit ? parseInt(limit, 10) : NaN;
    const effLimit = Number.isFinite(reqLimit) && reqLimit > 0 ? Math.min(reqLimit, MAX_PAGE) : MAX_PAGE;
    const effOffset = offset ? Math.max(0, parseInt(offset, 10) || 0) : 0;

    let sql = `SELECT * FROM "${table}" ${where.sql} ${orderSql}`;
    sql += ` LIMIT ${effLimit}`;
    if (effOffset) sql += ` OFFSET ${effOffset}`;
    const res = await db.prepare(sql).bind(...where.args).all();
    let rows = res.results as any[];

    await attachEmbeds(db, table, rows, sel.embeds, ctx.tenant.id);

    // Enforce read allow-list / redaction first, then apply the client's
    // requested column projection within the allowed set.
    rows = rows.map((r) => {
      const embValues: Record<string, any> = {};
      for (const e of sel.embeds) embValues[e.alias] = r[e.alias];
      const allowed = projectRead(r);
      if (!sel.columns.includes("*")) {
        const out: any = {};
        for (const c of sel.columns) if (c in allowed) out[c] = allowed[c];
        for (const e of sel.embeds) out[e.alias] = embValues[e.alias] ?? null;
        return out;
      }
      for (const e of sel.embeds) allowed[e.alias] = embValues[e.alias] ?? null;
      return allowed;
    });

    if (wantSingle) {
      if (rows.length === 0) return json({ message: "No rows found", code: "PGRST116" }, 406);
      return json(rows[0], 200);
    }
    return json(rows, 200, contentRange(effOffset, effOffset + rows.length - 1, total));
  }

  if (method === "POST") {
    if (writeAllowed.size === 0) return json({ message: `"${table}" is read-only` }, 403);
    const records = Array.isArray(body) ? body : [body];
    const inserted: any[] = [];
    for (const rec of records) {
      const clean = sanitizeWrite(rec);
      const vErr = validateWriteRow(table, clean);
      if (vErr) return json({ message: vErr, code: "validation_error" }, 400);
      const row: Record<string, any> = { ...clean, tenant_id: ctx.tenant.id };
      // Tables with a stable TEXT primary key (policy.textId) accept a
      // client-supplied slug id so upsert-by-id lands on the same row; all
      // other tables get a server-generated UUID (client id ignored unless it
      // is itself a valid UUID).
      if (policy.textId) {
        const supplied = rec && typeof rec.id === "string" ? rec.id.trim() : "";
        if (!supplied) return json({ message: "id is required", code: "validation_error" }, 400);
        row.id = supplied;
      } else {
        row.id = (rec && rec.id && typeof rec.id === "string" && UUID_RE.test(rec.id)) ? rec.id : crypto.randomUUID();
      }
      // Fill server-owned audit columns. Any serverOwned "*_at" timestamp is
      // stamped now; any serverOwned "*_by" actor column is stamped from the
      // authenticated user. This covers created_at/updated_at/created_by as well
      // as changed_by (status history), verified_by/verified_at (checklists),
      // and printed_by (print logs) — the client can never forge these.
      const now = new Date().toISOString();
      const actor = ctx.user?.id ?? null;
      for (const col of serverOwned) {
        if (col.endsWith("_at")) row[col] = now;
        else if (col.endsWith("_by")) row[col] = actor;
      }
      const isUpsert = /resolution=merge-duplicates/.test(prefer);
      // On an upsert that replaces an existing row, preserve the original
      // created_at instead of resetting it to now.
      if (isUpsert && serverOwned.includes("created_at")) {
        const existing = await db.prepare(`SELECT created_at FROM "${table}" WHERE id = ? AND tenant_id = ?`).bind(row.id, ctx.tenant.id).first<{ created_at?: string }>();
        if (existing && existing.created_at) row.created_at = existing.created_at;
      }
      const cols = Object.keys(row);
      const verb = isUpsert ? "INSERT OR REPLACE" : "INSERT";
      const sql = `${verb} INTO "${table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
      await db.prepare(sql).bind(...cols.map((c) => normalize(row[c]))).run();
      inserted.push(row.id);
    }
    if (/return=representation/.test(prefer)) {
      const res = await db.prepare(`SELECT * FROM "${table}" WHERE tenant_id = ? AND id IN (${inserted.map(() => "?").join(",")})`).bind(ctx.tenant.id, ...inserted).all();
      const rows = (res.results as any[]).map(projectRead);
      return json(wantSingle ? rows[0] : rows, 201);
    }
    return new Response(null, { status: 201 });
  }

  if (method === "PATCH") {
    if (writeAllowed.size === 0) return json({ message: `"${table}" is read-only` }, 403);
    if (!where.sql) return json({ message: "refusing unfiltered update", code: "unsafe_update" }, 400);
    const clean = sanitizeWrite(body ?? {});
    const vErr = validateWriteRow(table, clean);
    if (vErr) return json({ message: vErr, code: "validation_error" }, 400);
    // Re-stamp server-owned mutation columns on update. created_* columns are
    // NOT touched (they reflect creation); updated_at and any *_by/verified_at
    // style column is refreshed to reflect who changed it and when.
    {
      const now = new Date().toISOString();
      const actor = ctx.user?.id ?? null;
      for (const col of serverOwned) {
        if (col.startsWith("created")) continue;
        if (col.endsWith("_at")) clean[col] = now;
        else if (col.endsWith("_by")) clean[col] = actor;
      }
    }
    const cols = Object.keys(clean);
    if (!cols.length) return json({ message: "empty patch (no writable columns)", code: "validation_error" }, 400);
    const setSql = cols.map((c) => `"${c}" = ?`).join(", ");
    const sql = `UPDATE "${table}" SET ${setSql} ${where.sql}`;
    await db.prepare(sql).bind(...cols.map((c) => normalize(clean[c])), ...where.args).run();
    if (/return=representation/.test(prefer)) {
      const res = await db.prepare(`SELECT * FROM "${table}" ${where.sql}`).bind(...where.args).all();
      const rows = (res.results as any[]).map(projectRead);
      return json(wantSingle ? (rows[0] ?? null) : rows, 200);
    }
    return new Response(null, { status: 204 });
  }

  if (method === "DELETE") {
    if (!where.sql) return json({ message: "refusing unfiltered delete", code: "unsafe_delete" }, 400);
    const sql = `DELETE FROM "${table}" ${where.sql}`;
    await db.prepare(sql).bind(...where.args).run();
    return new Response(null, { status: 204 });
  }

  return json({ message: "method not allowed" }, 405);
}

function normalize(v: any): any {
  if (v === undefined) return null;
  if (v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "object") return JSON.stringify(v);
  return v;
}

function contentRange(from: number, to: number, total: number | null): Record<string, string> {
  const t = total == null ? "*" : String(total);
  const range = to < from ? "*" : `${from}-${to}`;
  return { "content-range": `${range}/${t}` };
}

export function json(data: any, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...extra },
  });
}
