/**
 * supabase-js compatible client, backed by our Hono + D1 backend.
 * Implements exactly the surface the Dogar OEP portal uses:
 *   .from().select()/insert()/update()/delete() with
 *      .eq/.neq/.ilike/.like/.in/.gt/.gte/.lt/.lte/.is/.filter/.order/.limit/.range
 *      .single()/.maybeSingle()  + { count: 'exact', head: true }
 *   .auth.signUp / signInWithPassword / signOut / getSession /
 *        onAuthStateChange / getClaims / updateUser / resetPasswordForEmail
 *   .storage.from().upload()/createSignedUrl()/getPublicUrl()/remove()
 *   .channel().on().subscribe(); .removeChannel()   (realtime via polling)
 */

const REST = "/rest/v1";
const AUTH = "/auth/v1";
const STORAGE = "/storage/v1";

const SESSION_KEY = "dogar.session";

export type User = {
  id: string;
  email?: string;
  user_metadata?: Record<string, any>;
  app_metadata?: Record<string, any>;
  [k: string]: any;
};
export type Session = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
} | null;

// -------------------- session store --------------------
function loadSession(): Session {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
let currentSession: Session = loadSession();
type AuthListener = (event: string, session: Session) => void;
const authListeners = new Set<AuthListener>();

function setSession(s: Session, event: string) {
  currentSession = s;
  if (typeof localStorage !== "undefined") {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  }
  for (const l of authListeners) l(event, s);
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (currentSession?.access_token) h["authorization"] = `Bearer ${currentSession.access_token}`;
  return h;
}

// Transparent access-token refresh. Access tokens are short-lived (8h); on a
// 401 we exchange the refresh token for a fresh session exactly once.
let refreshInFlight: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  if (!currentSession?.refresh_token) return false;
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${AUTH}/token?grant_type=refresh_token`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ refresh_token: currentSession!.refresh_token }),
      });
      if (!res.ok) { setSession(null, "SIGNED_OUT"); return false; }
      const data = await res.json().catch(() => null);
      if (!data?.access_token) { setSession(null, "SIGNED_OUT"); return false; }
      setSession(data as any, "TOKEN_REFRESHED");
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// -------------------- query builder --------------------
type Filter = { col: string; op: string; val: string };

class QueryBuilder implements PromiseLike<any> {
  private table: string;
  private _select = "*";
  private filters: Filter[] = [];
  private _order: string[] = [];
  private _limit?: number;
  private _offset?: number;
  private _single: "one" | "maybe" | null = null;
  private _count: string | null = null;
  private _head = false;
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private payload: any = null;
  private _returning = false;
  private _upsert = false;

  constructor(table: string) { this.table = table; }

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    this._select = cols || "*";
    if (opts?.count) this._count = opts.count;
    if (opts?.head) this._head = true;
    if (this.mode === "insert" || this.mode === "update") this._returning = true;
    return this;
  }
  insert(values: any) { this.mode = "insert"; this.payload = values; return this; }
  update(values: any) { this.mode = "update"; this.payload = values; return this; }
  upsert(values: any, _opts?: { onConflict?: string }) { this.mode = "insert"; this.payload = values; this._upsert = true; return this; }
  delete() { this.mode = "delete"; return this; }

  eq(col: string, val: any) { return this.f(col, "eq", val); }
  neq(col: string, val: any) { return this.f(col, "neq", val); }
  gt(col: string, val: any) { return this.f(col, "gt", val); }
  gte(col: string, val: any) { return this.f(col, "gte", val); }
  lt(col: string, val: any) { return this.f(col, "lt", val); }
  lte(col: string, val: any) { return this.f(col, "lte", val); }
  like(col: string, val: string) { return this.f(col, "like", val); }
  ilike(col: string, val: string) { return this.f(col, "ilike", val); }
  is(col: string, val: any) { return this.f(col, "is", val === null ? "null" : String(val)); }
  in(col: string, vals: any[]) { return this.f(col, "in", `(${vals.join(",")})`); }
  filter(col: string, op: string, val: any) { return this.f(col, op, String(val)); }
  match(obj: Record<string, any>) { for (const k in obj) this.f(k, "eq", obj[k]); return this; }

  private f(col: string, op: string, val: any) {
    this.filters.push({ col, op, val: String(val) });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const dir = opts?.ascending === false ? "desc" : "asc";
    let s = `${col}.${dir}`;
    if (opts && opts.nullsFirst === false) s += ".nullslast";
    this._order.push(s);
    return this;
  }
  limit(n: number) { this._limit = n; return this; }
  range(from: number, to: number) { this._offset = from; this._limit = to - from + 1; return this; }

  single() { this._single = "one"; return this; }
  maybeSingle() { this._single = "maybe"; return this; }

  private buildUrl(): string {
    const p = new URLSearchParams();
    if (this.mode === "select") p.set("select", this._select);
    if (this._returning) p.set("select", this._select || "*");
    for (const f of this.filters) p.set(f.col, `${f.op}.${f.val}`);
    if (this._order.length) p.set("order", this._order.join(","));
    if (this._limit != null) p.set("limit", String(this._limit));
    if (this._offset != null) p.set("offset", String(this._offset));
    const qs = p.toString();
    return `${REST}/${this.table}${qs ? "?" + qs : ""}`;
  }

  async run(): Promise<{ data: any; error: any; count: number | null; status: number }> {
    try {
      const headers = authHeaders();
      let method = "GET";
      let bodyStr: string | undefined;

      if (this.mode === "insert") { method = "POST"; bodyStr = JSON.stringify(this.payload); headers["prefer"] = [this._returning ? "return=representation" : "return=minimal", this._upsert ? "resolution=merge-duplicates" : ""].filter(Boolean).join(","); }
      else if (this.mode === "update") { method = "PATCH"; bodyStr = JSON.stringify(this.payload); headers["prefer"] = this._returning ? "return=representation" : "return=minimal"; }
      else if (this.mode === "delete") { method = "DELETE"; }
      else { method = this._head ? "HEAD" : "GET"; }

      if (this._single) headers["accept"] = "application/vnd.pgrst.object+json";
      if (this._count) headers["prefer"] = [headers["prefer"], `count=${this._count}`].filter(Boolean).join(",");

      let res = await fetch(this.buildUrl(), { method, headers, body: bodyStr });
      // Transparent refresh: retry once on 401 with a fresh access token.
      if (res.status === 401 && await tryRefresh()) {
        const retryHeaders = { ...headers };
        if (currentSession?.access_token) retryHeaders["authorization"] = `Bearer ${currentSession.access_token}`;
        res = await fetch(this.buildUrl(), { method, headers: retryHeaders, body: bodyStr });
      }
      let count: number | null = null;
      const cr = res.headers.get("content-range");
      if (cr) { const t = cr.split("/")[1]; count = t === "*" ? null : parseInt(t, 10); }

      if (method === "HEAD") return { data: null, error: null, count, status: res.status };
      if (res.status === 204) return { data: null, error: null, count, status: 204 };

      let data: any = null;
      const text = await res.text();
      if (text) { try { data = JSON.parse(text); } catch { data = text; } }

      if (!res.ok) {
        if (this._single === "maybe" && res.status === 406) return { data: null, error: null, count, status: res.status };
        return { data: null, error: { message: data?.message ?? `Request failed (${res.status})`, ...data }, count, status: res.status };
      }

      if (this._single === "maybe" && Array.isArray(data)) data = data[0] ?? null;
      if (this._single === "one" && Array.isArray(data)) data = data[0] ?? null;
      return { data, error: null, count, status: res.status };
    } catch (e: any) {
      return { data: null, error: { message: e?.message ?? "network error" }, count: null, status: 0 };
    }
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.run().then(onfulfilled, onrejected);
  }
}

// -------------------- auth --------------------
const auth = {
  async signUp({ email, password, options }: any) {
    const res = await fetch(`${AUTH}/signup`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, data: options?.data }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { data: { user: null, session: null }, error: { message: (data as any)?.msg || (data as any)?.error_description || (data as any)?.message || "Sign up failed" } };
    setSession(data as any, "SIGNED_IN");
    return { data: { user: (data as any).user, session: data }, error: null };
  },
  async signInWithPassword({ email, password }: any) {
    const res = await fetch(`${AUTH}/token?grant_type=password`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { data: { user: null, session: null }, error: { message: (data as any)?.error_description || "Invalid login credentials" } };
    setSession(data as any, "SIGNED_IN");
    return { data: { user: (data as any).user, session: data }, error: null };
  },
  async signOut() {
    try { await fetch(`${AUTH}/logout`, { method: "POST", headers: authHeaders() }); } catch { /* ignore */ }
    setSession(null, "SIGNED_OUT");
    return { error: null };
  },
  async getSession() {
    return { data: { session: currentSession }, error: null };
  },
  async getUser() {
    if (!currentSession) return { data: { user: null }, error: null };
    return { data: { user: currentSession.user }, error: null };
  },
  async getClaims(token?: string) {
    const u = currentSession?.user;
    if (!u) return { data: null, error: { message: "no session" } };
    return { data: { claims: { sub: u.id, email: u.email } }, error: null };
  },
  async updateUser(attrs: any) {
    const res = await fetch(`${AUTH}/user`, {
      method: "PUT", headers: authHeaders(), body: JSON.stringify(attrs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { data: { user: null }, error: { message: (data as any)?.message ?? "update failed" } };
    if (currentSession) setSession({ ...currentSession, user: data }, "USER_UPDATED");
    return { data: { user: data }, error: null };
  },
  async resetPasswordForEmail(_email: string, _opts?: any) {
    await fetch(`${AUTH}/recover`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: _email }) });
    return { data: {}, error: null };
  },
  onAuthStateChange(cb: AuthListener) {
    authListeners.add(cb);
    // Fire initial state asynchronously (matches supabase-js behaviour)
    setTimeout(() => cb(currentSession ? "SIGNED_IN" : "INITIAL_SESSION", currentSession), 0);
    return {
      data: {
        subscription: {
          unsubscribe() { authListeners.delete(cb); },
        },
      },
    };
  },
};

// -------------------- storage --------------------
function storageFrom(bucket: string) {
  return {
    async upload(path: string, body: Blob | ArrayBuffer | File, opts?: { contentType?: string; upsert?: boolean }) {
      const res = await fetch(`${STORAGE}/object/${bucket}/${encodeURIComponent(path)}`, {
        method: "POST",
        headers: { ...(currentSession?.access_token ? { authorization: `Bearer ${currentSession.access_token}` } : {}), "content-type": opts?.contentType || "application/octet-stream" },
        body: body as any,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { data: null, error: { message: (data as any)?.message ?? "upload failed" } };
      return { data: { path }, error: null };
    },
    async createSignedUrl(path: string, _expiresIn: number) {
      const res = await fetch(`${STORAGE}/object/sign/${bucket}/${encodeURIComponent(path)}`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify({ expiresIn: _expiresIn }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { data: null, error: { message: (data as any)?.message ?? "sign failed" } };
      return { data: { signedUrl: (data as any).signedURL, signedURL: (data as any).signedURL }, error: null };
    },
    getPublicUrl(path: string) {
      // Objects are not truly public: append the current session token so the
      // URL works in an <img src> while still being server-authenticated.
      const tok = currentSession?.access_token;
      const suffix = tok ? `?token=${encodeURIComponent(tok)}` : "";
      return { data: { publicUrl: `${STORAGE}/object/authenticated/${bucket}/${encodeURIComponent(path)}${suffix}` } };
    },
    async remove(paths: string[]) {
      for (const p of paths) {
        await fetch(`${STORAGE}/object/${bucket}/${encodeURIComponent(p)}`, { method: "DELETE", headers: authHeaders() });
      }
      return { data: {}, error: null };
    },
  };
}

// -------------------- realtime (polling) --------------------
class Channel {
  private table: string | null = null;
  private cb: (() => void) | null = null;
  private timer: any = null;
  constructor(public name: string) {}
  on(_event: string, opts: any, cb: () => void) {
    this.table = opts?.table ?? null;
    this.cb = cb;
    return this;
  }
  subscribe() {
    // Lightweight polling: invalidate every 5s so realtime-style UIs refresh.
    if (this.cb) {
      this.timer = setInterval(() => { try { if (this.cb) this.cb(); } catch { /* ignore */ } }, 5000);
    }
    return this;
  }
  unsubscribe() { if (this.timer) clearInterval(this.timer); this.timer = null; return this; }
}

// -------------------- client --------------------
export function createClient(_url?: string, _key?: string, _opts?: any) {
  return {
    from(table: string) { return new QueryBuilder(table); },
    auth,
    storage: { from: storageFrom },
    channel(name: string) { return new Channel(name); },
    removeChannel(ch: Channel) { ch.unsubscribe?.(); return Promise.resolve({ error: null }); },
    async rpc(fn: string, args?: any) {
      const call = async () => fetch(`${REST.replace("/rest/v1", "")}/rpc/${fn}`, {
        method: "POST", headers: authHeaders(), body: JSON.stringify(args ?? {}),
      });
      let res = await call();
      if (res.status === 401 && await tryRefresh()) res = await call();
      let data: any = null;
      const text = await res.text();
      if (text) { try { data = JSON.parse(text); } catch { data = text; } }
      if (!res.ok) return { data: null, error: { message: data?.message ?? `rpc failed (${res.status})`, ...data } };
      return { data, error: null };
    },
  };
}

export type SupabaseLikeClient = ReturnType<typeof createClient>;
