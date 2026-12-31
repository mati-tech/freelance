# AGENT.md

## Mission
Build a free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. The initial service fee is 3% per side on successfully completed contracts. Initial payment network is TRON with multiple approved TRC-20 assets. MVP must not custody customer funds or claim escrow functionality.

Repository: https://github.com/mati-tech/freelance  
Owner / approval authority: mati-tech

## Current state
| Area | Status | Key files |
|---|---|---|
| Repository foundation | Complete | Coordination docs, CI |
| Static frontend and Render API scaffold | Complete | `apps/web`, `apps/api` |
| Neon schema and RLS migration | In review | `apps/api/src/db`, `docs/database.md` |
| Authentication / profiles | Not started | T-04 |
| Jobs / proposals / contracts UI and API | Not started | T-05 / T-06 |
| Crypto payment verification | Not started | T-07 |
| Deployment | Not configured / not approved | GitHub Pages / Render |

## Architecture
- Frontend: Next.js + TypeScript static export to GitHub Pages; no browser secrets.
- Backend: Hono + Node.js TypeScript API on Render; owns authorization and business logic.
- Database: Neon Postgres, API-only pooled connection; versioned SQL migrations in `apps/api/src/db/migrations`.
- Authentication: Better Auth planned; cross-origin cookie, CSRF, and CORS design required before T-04.
- Tests: Vitest now; Playwright later.
- CI: GitHub Actions for lint, typecheck, tests, build. Docker for API.
- Payments: TRON testnet-first, server-verified, explicit TRC-20 allowlist.

## Payment safety
- 3% fee per side is the initial policy; exact base, rounding, payer flow, asset allowlist, provider, and confirmation thresholds remain owner decisions.
- Never store private keys or seed phrases; never trust client-submitted transaction hashes without server verification.
- No custody, escrow, automatic release, refunds, or dispute adjudication without separate design, legal review, and explicit approval.
- Payment functionality stays inert or testnet-only until explicit owner approval.

## Deployment topology
Browser → GitHub Pages (static frontend) → Render (HTTPS API) → Neon Postgres.
- Frontend uses `output: "export"`; no Next.js server runtime, server actions, or request-time SSR.
- Set `NEXT_PUBLIC_BASE_PATH=/freelance` for the GitHub Pages project URL; leave empty for a root/custom domain.
- Render API binds to `PORT`, exposes `/health`, and uses explicit CORS origin allowlisting.
- Neon connection string remains in Render secrets only.
- No hosted services, deployment activation, DNS, secrets, or production resources without explicit owner approval.

## Setup and checks
- `npm install`; `npm run dev`; `npm run dev:api`
- `npm run lint`; `npm run typecheck`; `npm test`; `npm run build`
- `docker build -t freelance-api .`

## Conventions and hard rules
- One backlog task per branch and PR; conventional commits; strict TypeScript.
- Never commit secrets, keys, tokens, or real user payment data.
- No production migrations, infrastructure changes, production deploys, DNS/secrets changes, spending, paid APIs, or enabled integrations without explicit owner approval.
- Do not claim tests pass unless actually run and observed.

## Workflow
Read this file, `improvement.md`, and `PROJECT_STATUS.md`; check open PRs and latest main. One task per branch/PR. CI must be green. A task is done only when lint, typecheck, tests, build, acceptance criteria, and docs are complete. PR description must state changes, rationale, tests, and task ID.

## Backlog
- **T-01 — Project foundation:** Complete; merged.
- **T-02 — Static frontend and Render API:** Complete; PR #2 merged.
- **T-03 — Neon schema and access control:** In review; versioned PostgreSQL schema, RLS policies and migration invariant tests. No hosted migration.
- **T-04 — Authentication and profiles:** Better Auth integration, session handling, and profile editing.
- **T-05 — Jobs and proposals:** Job creation/search and proposal lifecycle.
- **T-06 — Contracts and reputation:** Validated contract lifecycle and reviews.
- **T-07 — TRON payment verification and fee ledger:** testnet-first, allowlisted token checks, idempotency, 3% fee entries for both parties.
- **T-08 — Admin, moderation, launch readiness:** role-protected audited operations and readiness review.
