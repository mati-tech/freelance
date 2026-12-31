# AGENT.md

## Mission
Build a free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. The initial service fee is 3% per side on successfully completed contracts. Initial payment network is TRON with multiple approved TRC-20 assets. MVP must not custody customer funds or claim escrow functionality.

Repository: https://github.com/mati-tech/freelance  
Owner / approval authority: mati-tech

## Current state
| Area | Status | Key files |
|---|---|---|
| Repository foundation | Complete | Coordination docs, CI |
| Web application scaffold | In review | `apps/web` |
| API scaffold | In review | `apps/api` |
| Authentication / profiles | Not started | T-04 |
| Jobs / proposals / contracts | Not started | T-05 / T-06 |
| Crypto payment verification | Not started | T-07 |
| Deployment | Not configured / not approved | T-02 |

## Architecture
- Frontend: Next.js + TypeScript static export to GitHub Pages; no browser secrets.
- Backend: Hono + Node.js TypeScript API on Render; owns authorization and business logic.
- Database: Neon Postgres, API-only pooled connection; Drizzle migrations planned for T-03.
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
- This scaffold does not configure or enable Pages deployment, Render services, Neon projects, DNS, secrets, or production resources.

## Setup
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
- **T-01 — Project foundation:** Complete; merged to main.
- **T-02 — Static frontend and Render API:** In review on `feat/T-02-static-frontend-render-api`. Acceptance: static export, API health endpoint, origin-allowlisted CORS, lint/typecheck/tests/build, no secrets, no deployment activation.
- **T-03 — Neon schema and access control:** Versioned migrations and authorization tests; no hosted migration.
- **T-04 — Authentication and profiles:** sign-up/sign-in, roles, profile editing, portfolio metadata.
- **T-05 — Jobs and proposals:** job creation/search and proposal lifecycle.
- **T-06 — Contracts and reputation:** validated contract lifecycle and reviews.
- **T-07 — TRON payment verification and fee ledger:** testnet-first, allowlisted token checks, idempotency, 3% fee entries for both parties.
- **T-08 — Admin, moderation, launch readiness:** role-protected audited operations and readiness review.
