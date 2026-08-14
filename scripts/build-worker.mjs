// Bundles the Hono server (server/index.ts) into dist/_worker.js so that
// Cloudflare Pages serves the API from the same origin as the SPA, and falls
// back to the built index.html for any non-API path (client-side routing).
import { build } from "esbuild";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const dist = resolve(root, "dist");

if (!existsSync(dist)) {
  console.error("dist/ not found — run `vite build` first.");
  process.exit(1);
}

// The entry wraps the Hono app and adds SPA static + fallback handling.
const entry = resolve(root, "server/_pages-entry.ts");
writeFileSync(
  entry,
  `import app from "./index";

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
`
);

await build({
  entryPoints: [entry],
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "neutral",
  outfile: resolve(dist, "_worker.js"),
  conditions: ["worker", "browser"],
  mainFields: ["module", "main"],
  legalComments: "none",
  minify: false,
  logLevel: "info",
});

// Ensure Pages does NOT try to also run functions/ dir; _worker.js takes over.
// Write a _routes.json so static assets bypass the worker for performance,
// while everything else (API + SPA fallback) hits the worker.
writeFileSync(
  resolve(dist, "_routes.json"),
  JSON.stringify(
    {
      version: 1,
      include: ["/*"],
      exclude: ["/assets/*", "/forms/*", "/favicon.ico"],
    },
    null,
    2
  )
);

console.log("[build-worker] dist/_worker.js written");
