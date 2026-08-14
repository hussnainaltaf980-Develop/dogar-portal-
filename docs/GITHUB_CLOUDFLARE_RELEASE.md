# GitHub-to-Cloudflare Release Procedure

## Purpose

This repository release configuration keeps the **existing React/Cloudflare Dogar OEP Portal** on one permanent Cloudflare Pages project. The separate `react-cloudflare-release` branch is used because the repository's `main` branch already hosts a different FastAPI portal. It validates pull requests and every push to `react-cloudflare-release`, then deploys only when the protected production configuration has been completed. It does not change Dogar branding, workflows, or tenant-owned records.

> **Current safety state:** Validation runs after the workflow is committed. Publication remains deliberately disabled until the one-time Cloudflare bootstrap succeeds and `CLOUDFLARE_PRODUCTION_READY` is set to `true`.

## One-time production bootstrap

Create the Cloudflare D1 database and Pages project from a trusted computer that can complete Cloudflare authentication. Use the existing `DEPLOYMENT_HANDOFF.md` for the complete migration and current-Dogar-data bootstrap. The database import must be completed from the controlled local source, not from this public GitHub repository: operational seed files and baseline account records are intentionally excluded from Git.

Before enabling automated deployment, confirm that the remote database contains the Dogar tenant, domain mapping, memberships, all migrated business rows, and migration `0004_reference_workflow_documents.sql`. Take and test a restorable backup before importing or changing production data.

## Repository configuration

Create a protected GitHub Actions environment named `production`. Add these repository/environment values; they are identifiers, not secrets.

| Name | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The intended Cloudflare account identifier. |
| `CLOUDFLARE_D1_DATABASE_ID` | The real remote D1 database identifier, replacing the local placeholder. |
| `CLOUDFLARE_PAGES_PROJECT` | The permanent Pages project name, for example `dogar-oep-portal`. |
| `CLOUDFLARE_PRODUCTION_READY` | Keep unset or `false` during bootstrap; set to `true` only after remote data, domains, migrations, and rollback checks are approved. |

Add this encrypted Actions secret:

| Name | Purpose |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | A least-privilege Cloudflare API token scoped to the intended account with Cloudflare Pages edit access and D1 edit access. |

Never commit tokens, production database identifiers, customer/candidate exports, seed chunks, baseline account records, or local D1 state.

## Every approved change

For each future portal change, use a pull request and merge only after the **Validate existing portal source** job succeeds. That job runs the locked dependency install, TypeScript check, lint, and production build. Once `CLOUDFLARE_PRODUCTION_READY=true` is set, a merge to `react-cloudflare-release` applies additive D1 migrations and publishes the validated bundle to the same Pages project.

The full API regression suite deliberately remains in the controlled local/trusted environment until a separate redacted CI fixture is designed. The real Dogar seed data is not copied into the public repository.

## Rollback

Cloudflare Pages retains deployments. If an approved release causes an issue, restore the previous Pages deployment through the Cloudflare dashboard, then investigate and release a corrected commit. Database migrations are additive; do not roll back schema or production data without a tested restore plan.

## References

[1]: https://docs.github.com/actions/using-workflows/events-that-trigger-workflows "GitHub Actions workflow triggers"
[2]: https://docs.github.com/actions/security-guides/using-secrets-in-github-actions "Using secrets in GitHub Actions"
[3]: https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/ "Cloudflare Pages direct upload with continuous integration"
[4]: https://developers.cloudflare.com/fundamentals/api/get-started/create-token/ "Create a Cloudflare API token"
