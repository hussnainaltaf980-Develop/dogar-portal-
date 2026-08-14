# Dogar OEP Portal — Final Engineering Verification Report

**Prepared by Manus AI**  
**Verification date:** 14 August 2026  
**Scope:** Full-stack audit, secure initialization, authentication and RBAC, live browser workflows, frontend refinement, document workflows, data integrity, production build, and release packaging.

## Executive summary

The Dogar OEP Portal was exercised as a running application rather than evaluated only from source. The rebuilt portal authenticates both the administrator and staff account, preserves the real migrated dataset, applies server-side permissions, renders the branded responsive shell, loads large recruitment tables, opens candidate and demand-file workflows, renders scanned document overlays, and provides staff-safe read-only states where mutations are not authorized. A verified production build and the live black-box suite both pass.

A blocking defect discovered during browser use was repaired: the Demand Files route returned a D1 “too many SQL variables” error for its default 1,000-row page because embedded client IDs were bound in one query. Embedded lookups now execute in conservative 50-ID batches, and the route presents an explicit error state instead of an indefinite loading frame. The final live route returns 1,000 real records and opens demand-file details successfully.

## Measured data baseline

The local D1 database was validated through the project’s strict initializer and independently queried through Wrangler. The actual counts match the expected migrated baseline for the principal business entities.

| Entity | Actual rows | Expected rows | Difference |
|---|---:|---:|---:|
| Candidates | 2,705 | 2,705 | 0 |
| Clients | 1,253 | 1,253 | 0 |
| Demand files | 2,298 | 2,298 | 0 |
| Demand trades | 2,412 | — | — |
| Trade assignments | 2,579 | — | — |
| Visa categories | 199 | — | — |
| Cities | 38 | — | — |
| Medical centers | 39 | — | — |
| Embassies | 4 | — | — |
| Auth users | 4 | 4 | 0 |

The validator confirmed that required schema objects, foreign-key relationships, and baseline accounts exist. Repeated safe initialization left the populated store unchanged. No duplicate client legacy IDs, orphaned demand-file client references, orphaned assignment candidate references, orphaned assignment trade references, or demand files missing a file number were found.

One legacy data-quality issue remains intentionally preserved: **23 candidates have no passport number**. The portal displays these values as missing rather than inventing data. Their names and records remain available for authorized operational completion.

## Implemented engineering changes

The database lifecycle now distinguishes safe initialization and validation from an explicitly confirmed development reset. Production-like `DOGAR_ENV` values refuse destructive reset behavior. Baseline accounts are provisioned from runtime credentials rather than credential-bearing seed rows, and readiness reports missing schema or baseline-account conditions through `/healthz` and `/readyz`.

Authentication and authorization were hardened with PBKDF2-backed password provisioning, session and refresh-token validation, login throttling, one-time reset tokens, server-owned audit fields, table allow-lists, column-level read/write policy, and role-aware navigation. Staff-facing Clients, Demand Files, Documents, Settings, reference-data pages, dashboard actions, and document-editor controls now reflect actual permissions while the backend remains the final enforcement boundary.

The REST engine now chunks embedded foreign-key lookups into 50-ID batches to stay below the effective D1 variable ceiling. Large-list routes have explicit query error states. The worker rejects JSON writes larger than 1 MiB, logs unexpected server exceptions server-side, and returns a generic internal-error response instead of leaking database details. Storage signing no longer uses a hardcoded secret: production requires `STORAGE_SIGN_SECRET`, while local development lazily creates a process-local fallback.

The original Dogar visual identity was preserved. The final frontend pass adds consistent control typography, keyboard focus rings, a 320px minimum layout width, readable selection styling, tabular-number support, and a restrained scrollbar utility without replacing the existing brand palette, scanned-form imagery, coordinate engine, or page composition.

## Live browser verification

The browser pass covered the actual authenticated staff session, filtered sidebar, dashboard, Clients, Demand Files, Demand File detail, Candidates, the five-step New Candidate wizard, Documents, Document Preview, Settings General, Depositors, and Service Charges. The admin session had already been verified earlier in the same running application and the staff session was re-established after the secure database rebuild.

| Workflow | Result | Evidence |
|---|---|---|
| Staff login and session | Pass | Dashboard loaded with staff identity and filtered navigation |
| Clients | Pass | 1,253-record-backed list, search, read-only state, client navigation |
| Demand Files | Pass | 1,000-row page loaded after embed batching fix; search and detail links work |
| Demand File detail | Pass | KPI cards, trades, assigned candidate, preview, five permission-document actions |
| Candidates | Pass | Searchable table, status badges, Open actions, permitted New Candidate flow |
| New Candidate wizard | Pass | Required validation and all five steps inspected without submitting QA data |
| Documents | Pass | Six scanned government/bank templates rendered with Preview/View-only states |
| Document Preview | Pass | Coordinate overlays, mapped tokens, field guides, Print; staff Edit layout hidden |
| Settings | Pass | General, Depositors, and Service Charges render disabled read-only states |
| Responsive visual shell | Pass | Live viewport showed contained sidebar, topbar, cards, form grids, and wizard controls |

The candidate wizard was tested with non-submitting QA values only. No QA candidate or other business record was created during browser verification.

## Automated and operational gates

| Gate | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass with non-blocking existing Fast Refresh advisories and one remaining effect advisory outside the changed critical paths |
| `npm run build` | Pass; Vite SPA and bundled Cloudflare worker generated |
| Live API security and functional suite | **30 passed, 0 failed, 0 skipped** |
| `/healthz` | HTTP 200; readiness true |
| `/readyz` | HTTP 200; readiness true |
| Oversized JSON request | HTTP 413 as designed |
| Anonymous REST access | HTTP 401 as designed |
| Staff unauthorized mutations | HTTP 403 as designed |
| Production-like destructive reset guard | Verified refusal behavior |

## Release and deployment notes

The final package is intended for Cloudflare Pages plus Workers and D1. Before production deployment, replace the placeholder D1 database ID in `wrangler.jsonc`, configure `APP_ORIGIN` with the approved origin list, and store `STORAGE_SIGN_SECRET` as a Worker secret. Production credentials must be supplied through runtime secret management; the package contains no demo password literal or hardcoded signing key.

The final ZIP contains the revised source, migrations, sanitized seed and baseline manifests, safe initialization scripts, production build output, README, and this verification report. The local `.wrangler` state, dependency directory, temporary logs, and user-supplied attachment are excluded from the release archive.

## Final readiness verdict

> **Release verdict: READY FOR CONTROLLED DEPLOYMENT.**

The application is functionally verified, data-preserving, permission-enforced, buildable, and packaged. The only recorded data-quality exception is the 23-row legacy subset without passport numbers; this is visible operationally and was not fabricated or silently altered. Production deployment remains contingent on the operator supplying the real D1 ID, approved origin allow-list, and storage-signing secret.
