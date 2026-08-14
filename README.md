# Dogar OEP Portal

Overseas Employment Promoters (OEP) ERP for Pakistani manpower / recruitment
agencies — client (sponsor) management, demand files, visa trades, candidate
processing and a **document coordinate engine** that overlays real applicant
data onto scanned government forms for real-time printing.

## Project Overview
- **Name**: Dogar OEP Portal
- **Goal**: Rebuild the original Lovable-built portal onto a Cloudflare-native
  stack **without changing any of the frontend / UX / coordinate engine**, and
  migrate the **real legacy data** from the SQL backup.
- **Origin stack**: TanStack Start (SSR) + React 19 + TanStack Router/Query +
  Supabase + Tailwind v4 + shadcn/ui.
- **New stack**: Client-rendered **SPA (React 19 + TanStack Router)** served by a
  **Hono Worker on Cloudflare Pages**, backed by **Cloudflare D1 (SQLite)**
  through a drop-in Supabase-compatible shim. **Zero frontend rewrites.**

## Tenancy model — single-tenant (by design)
This is an **in-house ERP for one agency** (Dogar Trading Corporation). The
schema has **no tenant / org / workspace column** on any table: every candidate,
client, demand file and document belongs to the single agency, and the agency
profile lives in the `settings` table. All authenticated staff (admin / manager
/ staff) operate on the one shared dataset, scoped only by RBAC permissions —
not by tenant. Multi-tenancy is intentionally **out of scope**; introducing it
later would require a `tenant_id` on every table plus tenant-scoping in
`server/policy.ts` and every query, which would change the data model and is not
needed for this deployment.

## Architecture
The entire data layer was replaced behind a Supabase-compatible interface so the
React app is completely unchanged:

```
React SPA  ──►  src/integrations/supabase/shim.ts   (createClient — same API as supabase-js)
                        │  relative fetch to same origin
                        ▼
             Hono Worker (dist/_worker.js)
             ├─ /rest/v1/*    server/rest.ts    PostgREST-compatible engine (embeds, filters, count, single)
             ├─ /auth/v1/*    server/auth.ts     GoTrue-lite (signup/login/session, PBKDF2-SHA256)
             └─ /storage/v1/* server/storage.ts  base64 object storage in D1
                        │
                        ▼
             Cloudflare D1 (SQLite)  ── migrations/0001_initial_schema.sql
```

- **PostgREST features supported**: embedded selects (`*, clients(name)`),
  `eq/neq/gt/gte/lt/lte/like/ilike/in/is`, `order`, `limit`, `range`,
  `count=exact` via `Content-Range`, single/`maybeSingle` via
  `Accept: application/vnd.pgrst.object+json`, `Prefer: return=representation`.
- **Candidate document coordinate engine** (`src/lib/documentTemplates.ts` +
  `src/components/DocumentOverlay.tsx`): each template field is positioned as a
  PERCENT of a scanned form image (top-left origin), font size in `cqw` units;
  printed with `window.print()`. Backgrounds are the **REAL government / bank
  forms** (`public/forms-real/`): Bureau of Emigration Registration (OEPE-RF-02),
  Arabic-English Visa Application (Regd 1476), Royal Consulate (Karachi) Visa
  Application, NBP Deposit Slip, Allied Bank Form-7, HBL Form 32-A challan.
  A visual **layout editor** (`/documents/editor`) lets you drag fields, pick
  tokens from a grouped palette, and inspect/adjust each field's coordinates.
  Template coordinates are **persisted server-side** in the `document_templates`
  D1 table (upsert by stable slug id, e.g. `oep-registration`) with a
  localStorage fallback; the 6 built-in forms self-register on first visit to
  `/documents`. Every print (`/documents/preview`, `/documents/editor`, and the
  demand letterhead documents) writes a row to `document_print_logs` with the
  server-stamped `printed_by` actor. The **same percent/`cqw` coordinate path**
  renders both the on-screen preview and the printed page — the `@media print`
  rules only hide editor chrome (palette, toolbar, dashed guides), never the
  field positions, so **preview == print** at any size.
- **Demand letterhead documents** (`src/lib/demandDocuments.ts`): the demand
  file detail page prints the **5 Permission Documents** (Demand Letter,
  Undertaking (Demand), Undertaking (Visa Genuine), Undertaking (Clauses I-IV),
  Permission Application) rendered on the **real company letterhead**
  (`public/letterhead/dogar_letterhead.jpg`, OEPL 1338/SKT, attorney
  GHAZANFAR MANZOOR DOGAR) at A4 geometry (content inset top 46mm / bottom 30mm
  / sides 22mm), plus a **Print All (Packet)** button.
- **Login page**: pixel-matched to the reference — 50/50 split with the real
  frosted-glass office photo (`public/brand/office-left.jpg`), a **Username**
  field (mapped to `<username>@dogar.local`), Remember me, Forgot password?,
  Contact Support, and the "© 2025 Dogar Trading Corporation" footer bar.

## Functional Entry URIs
Frontend routes (SPA, all require login except the auth pages):
- `/login`, `/forgot-password`, `/reset-password`
- `/dashboard` — KPIs over real data
- `/clients`, `/clients/:id`
- `/demand-files`, `/demand-files/:id` — includes the **Permission Documents**
  card (5 letterhead docs + Print All packet)
- `/candidates`, `/candidates/:id`, `/candidates/new`
- `/documents`, `/documents/preview`, `/documents/editor` — coordinate engine,
  layout editor + print (real forms)
- `/settings`, `/users`, `/visa-categories`, `/cities`, `/embassies`,
  `/medical-centers`, `/contacts`

API (same origin):
- `GET/POST/PATCH/DELETE /rest/v1/:table` — e.g.
  `/rest/v1/demand_files?select=file_number,clients(name)&limit=10`
- `POST /auth/v1/token?grant_type=password` `{email,password}`
- `POST /auth/v1/signup`, `GET/PUT /auth/v1/user`, `POST /auth/v1/logout`
- `/storage/v1/object/:bucket/:path`
- `GET /healthz`, `GET /readyz` — schema and baseline-account readiness

## Data Models & Storage
- **Storage service**: Cloudflare **D1 (SQLite)**, binding `DB`
  (`dogar-oep-production`).
- **Tables**: `auth_users`, `auth_sessions`, `profiles`, `user_roles`, `cities`,
  `visa_categories`, `embassies`, `medical_centers`, `clients`,
  `client_contacts`, `demand_files`, `demand_trades`, `candidates`,
  `trade_assignments`, `transactions`, `settings`, `depositors`,
  `document_templates`, `storage_objects`.
- Every migrated row keeps a `legacy_id` for traceability.

### Real data migrated from the legacy backup
| Entity | Rows | Legacy source |
|---|---:|---|
| Clients (sponsors) | 1,252 | `parties` |
| Demand files | 2,298 | `visa_receipts` |
| Demand trades | 2,412 | `visa_receipts_items` |
| Candidates | 2,705 | `passport_recevings` |
| Trade assignments | 2,579 | derived |
| Visa categories | 199 | `visa_categories` |
| Cities | 38 | `cities` |
| Medical centers | 39 | `medical_centers` |
| Embassies | 4 | `embassies` |
| Users | 4 | `users` |
| Settings | 4 | `settings` |

Migration is reproducible: `scripts/migrate.py /tmp/backup.sql d1/seed.sql`.

## User Guide
1. Initialize the application and provision baseline accounts through the explicit local-D1 command. Set `DOGAR_SEED_PASSWORD` in the shell or secret manager; the value is never stored in the repository. Legacy usernames without an `@` become `<username>@dogar.local`.
   - Development example: `DOGAR_SEED_PASSWORD='<runtime-secret>' npm run db:init:local`
   - A production-like environment must supply its own secret through secure runtime configuration; never reuse a development password.
   - Production must also provide `STORAGE_SIGN_SECRET` as a Worker secret. Set `APP_ORIGIN` to the approved origin(s), comma-separated if needed; storage signing fails closed when a production origin is configured without the signing secret.
2. Browse **Clients / Demand Files / Candidates** — all populated with real data.
3. Open **Documents → Preview**, pick a candidate + template; the coordinate
   engine overlays the data on the real scanned form. Use **Edit layout** to
   fine-tune field positions, and the browser **Print** button for real-time
   printing.
4. Open a **Demand File** → the **Permission Documents** card prints the 5
   letterhead documents individually or as a single packet.

## Local Development
```bash
npm install
npm run build                         # vite build + esbuild worker -> dist/_worker.js

# Local D1 initialization is explicit and non-destructive by default.
python3 scripts/migrate.py /tmp/backup.sql d1/seed.sql
DOGAR_SEED_PASSWORD='<runtime-secret>' npm run db:init:local
# Validate an existing store without changing it:
npm run db:validate:local
# Intentionally rebuild sandbox/dev only:
DOGAR_SEED_PASSWORD='<runtime-secret>' npm run db:reset:local

pm2 start ecosystem.config.cjs        # serves on http://localhost:3000
```

> Note on the sandbox: the local D1 SQLite file is populated directly with the
> explicit Python initializer because the `wrangler d1 execute` CLI is unstable in
> this environment. Ordinary initialization validates an existing store and never
> resets or reseeds it. Destructive rebuilds require `--reset --yes` and are refused
> for production-like `DOGAR_ENV` values.

## Deployment
- **Platform**: Cloudflare Pages + Workers + D1.
- **Status**: ✅ Runs & previews locally (SPA + API + real data verified).
- **Required runtime configuration**: `APP_ORIGIN` for explicit CORS allow-listing and `STORAGE_SIGN_SECRET` for signed object URLs. JSON API writes over 1 MiB are rejected with `413`; unexpected server exceptions are logged server-side and return a generic `500` response.
- **To deploy** (with your own Cloudflare account):
  ```bash
  npx wrangler d1 create dogar-oep-production   # put the id in wrangler.jsonc
  npm run db:migrate:prod
  npx wrangler d1 execute dogar-oep-production --remote --file=./d1/seed.sql
  npm run deploy
  ```
- **Tech Stack**: Hono + React 19 + TanStack Router/Query + Tailwind v4 +
  shadcn/ui + Cloudflare D1.
- **Last Updated**: 2026-08-12

## Production readiness (verified)
The engineering and browser-verification pass is complete for the packaged application. Verified state:

- **Security**
  - `/rest/v1/*` and `/rpc/*` reject anonymous requests with `401` before any
    query runs (hard auth guard in `server/index.ts`).
  - Server-side RBAC allow-list in `server/policy.ts` (31 permissions;
    admin/manager/staff). Column-level read/write control + server-owned column
    stamping. Forged/over-scoped requests are rejected.
  - Security headers on every response: `Content-Security-Policy`, `HSTS`,
    `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`,
    `Permissions-Policy`, `X-XSS-Protection`. Worker sets them for dynamic
    routes; `public/_headers` covers static assets excluded via `_routes.json`.
  - Audit logging of all mutations to `audit_log` (actor, action, entity, ip).
- **Data** — real dataset preserved: 2705 candidates, 1253 clients,
  2298 demand files, 4 auth users, 4 depositor settings. Server pagination
  capped at `MAX_PAGE=1000` with offset-aware `Content-Range`.
- **Document engine** — 6 form templates auto-register into `document_templates`
  (upsert by slug id, `created_at` preserved); every print is logged to
  `document_print_logs` (`printed_by` server-stamped). Coordinate engine is the
  single deterministic percent + `cqw` path so **preview == print** — NOT
  downgraded.
  - **Quality gates**

  - `npm run typecheck` → strict TypeScript validation.
  - `npm run lint` → ESLint validation.
  - `npm run build` → Vite SPA plus bundled worker.
  - `ADMIN_PASSWORD='<runtime-secret>' STAFF_PASSWORD='<runtime-secret>' npm test` → live API security and functional suite.
  - `/healthz` and `/readyz` → readiness reflects schema and baseline-account state; empty stores return a diagnostic `503` rather than a misleading healthy response.
- **UI** — Dogar identity/branding preserved (logo, "DOGAR TRADING
  CORPORATION", real scanned forms + letterhead). Responsive/mobile:
  `width=device-width` viewport, mobile sidebar drawer, 91 responsive utilities.
  Both reference-video workflows (candidate lifecycle, demand-file/permission
  docs) re-verified error-free in-browser.

> Deploy prerequisite: replace the placeholder `database_id` (`local-dogar-oep`)
> in `wrangler.jsonc` with the real id from `wrangler d1 create
> dogar-oep-production` before `npm run deploy`.
