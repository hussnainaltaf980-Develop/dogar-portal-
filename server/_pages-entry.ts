import app from "./index";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const API_PREFIXES = ["/rest/", "/auth/", "/storage/", "/rpc/", "/tenant/", "/healthz", "/readyz"];

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // API routes -> Hono app
    if (API_PREFIXES.some((p) => path === p || path.startsWith(p))) {
      return app.fetch(request, env, ctx);
    }

    // Static assets served by Pages (env.ASSETS). If a concrete file exists
    // it is returned; otherwise fall back to index.html for SPA routing.
    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status !== 404) return assetRes;

    // Looks like a real asset request (has extension) but missing -> 404.
    const last = path.split("/").pop() || "";
    if (last.includes(".")) return assetRes;

    // SPA fallback: serve index.html for client-side routes.
    const indexReq = new Request(new URL("/index.html", url.origin), request);
    return env.ASSETS.fetch(indexReq);
  },
};
