# Tenant Isolation Architecture

## Purpose and non-negotiable boundary

The existing Dogar OEP Portal remains the **Dogar tenant**. Its current workflow, visual identity, login experience, document-coordinate engine, users, candidates, clients, demand files, audit history, and all migrated records remain exclusively Dogar data. No other recruitment office may query, write, upload, print, or receive an identifier for a Dogar record.

The production design deliberately uses a **database-per-tenant** model rather than treating a `tenant_id` column in a shared recruitment database as the only boundary. A shared row discriminator is a useful operational label, but it is not sufficient for the required hard data boundary. Each office receives a dedicated managed PostgreSQL database, restricted database credentials, a dedicated storage namespace, and a tenant-specific deployment binding. The control plane contains only tenant routing and operational metadata; it never contains recruitment records.

> The current local D1 database is the Dogar development tenant only. It must never be repurposed as a shared production database for multiple agencies.

## Target topology

| Plane | Contains | Isolation rule |
|---|---|---|
| **Control plane** | Tenant key, verified domain, deployment/database reference, branding metadata, enabled feature keys, lifecycle state | Contains no candidates, clients, demand files, documents, photos, or recruitment audit data. |
| **Tenant data plane** | One managed PostgreSQL database per agency, including all recruitment, workflow, print, and audit tables | A tenant application credential can connect only to that tenant’s database. Dogar data stays in the Dogar database. |
| **Tenant object storage** | Candidate photos, signatures, generated and uploaded documents | Object keys are tenant-prefixed and the storage authorization policy permits only that tenant’s application credential. |
| **Edge router** | Verified host-to-tenant mapping and request dispatch | Tenant selection comes only from the verified hostname or deployment binding, never from a query parameter, request body, or untrusted client header. |

The architecture keeps the existing Cloudflare Pages/Worker application as Dogar’s isolated deployment during development. Cloudflare documents that D1 can support many separate databases, and D1 provides point-in-time recovery through Time Travel; these capabilities support the temporary one-database-per-tenant development posture, but they do **not** replace managed PostgreSQL provisioning and restore testing for a production release.[1]

## Tenant resolution and identity

The edge router must resolve an incoming verified hostname to exactly one active tenant. An unknown, disabled, expired, or ambiguous hostname must receive a non-disclosing `404` before authentication, database access, storage signing, or tenant branding is attempted. No API path may accept a client-selected `tenant_id`.

After host resolution, password login must prove that the user has an active membership in that resolved tenant. The newly issued access and refresh session must be pinned to the tenant, and every session lookup must re-check that tenant pin. Roles are tenant memberships, not global claims: a user can be an administrator for one agency and staff for another without sharing permissions or data between them.

At the PostgreSQL layer, the tenant application role must not own the protected data tables and must not possess `BYPASSRLS`. Even with a dedicated database, enable and force row-level security on tenant-bearing administrative metadata and apply explicit `USING` and `WITH CHECK` policies as defense in depth. PostgreSQL’s default-deny behavior when row security is enabled and no policy exists is specifically useful for protecting new tables that have not yet received a policy.[2]

## Branding and feature configuration

Tenant configuration is data, not executable code. It includes the legal name, display name, subtitle, approved logo asset URL or object key, colour tokens from an allow-listed palette, configured domain, and an allow-listed feature flag map. It may not contain arbitrary CSS, HTML, JavaScript, arbitrary external script URLs, database DSNs, or secret values.

The current Dogar tenant configuration is locked to the existing **Dogar Trading / Overseas Employment Promoters** visual presentation and current enabled feature set. Tenant branding is resolved before the SPA renders, but the existing Dogar values are retained so this change does not alter Dogar’s design.

## Dogar migration plan

The migration must be rehearsed against a production-like copy before any customer-facing cutover. The sequence is as follows.

1. Create the Dogar tenant registry entry, verified Dogar hostname, Dogar storage namespace, and dedicated managed PostgreSQL database.
2. Apply the production schema, tenant-scoped role model, indexes, audit columns, backup configuration, and row-security policies to the empty Dogar database.
3. Export the current Dogar records, import them only into the Dogar database, and validate table counts, referential integrity, document-template hashes, assignment capacity totals, and baseline account memberships.
4. Run representative Dogar workflows—including client to demand to candidate drawer navigation, contextual assignment, document printing, profile management, notifications, mobile rendering, and user administration—against the imported database.
5. Perform a timed restore into an isolated recovery database and compare integrity and count checks. Only after a successful rehearsal may the old data source be placed in read-only mode and cut over.

## Current implementation posture

The existing project uses one static D1 binding and globally addressed SQL tables, so it is **not production-ready for multi-agency operation**. The required implementation work is to introduce a single Dogar tenant context in the current portal, pin existing accounts and sessions to Dogar, make every request and stored object carry that context, and prevent any future shared-data deployment. This is an incremental safety foundation; it does not claim that a managed PostgreSQL tenant data plane has been provisioned.

## Release blockers

| Blocker | Required before production approval |
|---|---|
| Real tenant map | Verified hostname-to-tenant registry, lifecycle states, and an unknown-host deny path. |
| Dedicated production databases | Provisioned and credential-isolated managed PostgreSQL database for Dogar and each future agency. |
| Production secrets and operations | Independent secret store, rotation procedure, least-privileged tenant credentials, monitored audit trail, and incident runbook. |
| Backup and restore proof | Scheduled backups plus a documented and tested point-in-time/restore rehearsal with measurable recovery objectives. |
| Performance proof | Load, pagination, import, document-print, and concurrent assignment validation at expected production scale. |
| Security proof | Cross-tenant negative tests for every REST, RPC, auth, storage, signed URL, print, audit, and administrative path. |
| Clean deployment | Reproducible migration, immutable build artifact, environment promotion, health checks, monitoring, and rollback procedure. |

## References

[1]: https://developers.cloudflare.com/d1/ "Cloudflare D1 documentation"
[2]: https://www.postgresql.org/docs/current/ddl-rowsecurity.html "PostgreSQL Row Security Policies"
