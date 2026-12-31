# AGENT.md

## Mission
Build a free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. The initial service fee is 3% per side on successfully completed contracts. Initial payment network is TRON with multiple approved TRC-20 assets. The MVP must not custody customer funds or claim escrow functionality.

Repository: https://github.com/mati-tech/freelance  
Owner / approval authority: mati-tech

## Current state
| Area | Status | Key files |
|---|---|---|
| Repository foundation | Complete and merged | Coordination docs, CI |
| Static frontend and Render API scaffold | Complete and merged (PR #2) | `apps/web`, `apps/api` |
| Neon schema and RLS migration | Implemented; PR #3 CI passed; awaiting merge | `apps/api/src/db`, `docs/database.md` |
| Authentication / profiles | Not started | T-04 |
| Jobs / proposals / contracts | Not started | T-05 / T-06 |
| Crypto payment verification | Not started; live payments disabled | T-07 |
| Deployment | Not configured or approved | GitHub Pages / Render |

## Architecture
- Frontend: Next.js + TypeScript static export to GitHub Pages; no browser secrets.
- Backend: Hono + Node.js TypeScript API on Render; owns authentication, authorization, validation, and business logic.
- Database: Neon Postgres, API-only pooled connection; versioned SQL migrations in `apps/api/src/db/migrations`.
- Authentication: Better Auth is planned; cross-origin cookie, CSRF, and CORS design is required before T-04.
- Tests: Vitest now; behavioral PostgreSQL/RLS tests and Playwright coverage should expand with the relevant features.
- CI: GitHub Actions for lint, typecheck, tests, build, and disposable PostgreSQL migration validation. Docker for API.
- Payments: TRON testnet-first, server-verified, explicit TRC-20 allowlist.

## Product and fee policy
- Account creation, profiles, browsing, job posting, applying, and hiring are free.
- Initial service fee: 3% for the client and 3% for the freelancer on a successfully completed contract.
- Fee base, rounding, fee-payment flow, supported assets, and confirmation thresholds remain to be explicitly specified before implementation.
- Show each party an itemized fee quote and obtain acceptance before contract activation.

## Payment safety
- Never store private keys or seed phrases; never trust client-submitted transaction hashes without independent server verification.
- No custody, escrow, automatic release, refunds, or dispute adjudication without separate design, legal review, and explicit approval.
- Payment functionality stays inert or testnet-only until explicit owner approval.
- The current schema is a data model only; it does not implement a chain verifier or enable live payments.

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

## Database and authorization rules
- The browser never connects directly to Postgres. All queries go through the API.
- Set `app.user_id`, `app.is_admin`, and `app.is_service` only from server-controlled code after authenticating and authorizing the request; never derive them from request fields.
- Set identity/privilege context transaction-locally inside each transaction. Never use persistent session settings with pooled connections.
- The runtime API database role must be a non-owner role without `BYPASSRLS`; use a separate migration owner.
- RLS is defense in depth, not a substitute for API authorization, input validation, or explicit field-level update allowlists.
- Treat the current T-03 migration as an initial schema foundation. Before exposing user data, add behavioral RLS tests using a restricted non-owner role and review all write policies, grants, and security-definer functions.

## Conventions and hard rules
- One backlog task per branch and PR; conventional commits; strict TypeScript.
- Never commit secrets, keys, tokens, or real user payment data.
- No production migrations, infrastructure changes, production deploys, DNS/secrets changes, spending, paid APIs, or enabled integrations without explicit owner approval.
- Do not claim tests pass unless actually run and observed.

## Workflow
Read this file, `improvement.md`, and `PROJECT_STATUS.md`; check open PRs and latest main. One task per branch/PR. CI must be green. A task is done only when lint, typecheck, tests, build, acceptance criteria, security review, and docs are complete. PR description must state changes, rationale, tests, and task ID.

## Backlog
- **T-01 — Project foundation:** Complete; merged.
- **T-02 — Static frontend and Render API:** Complete; PR #2 merged.
- **T-03 — Neon schema and access control:** Implemented; PR #3 CI passed, awaiting merge. Add behavioral RLS/privilege tests and review write-policy boundaries before auth integration.
- **T-04 — Authentication and profiles:** Better Auth integration, secure session handling, profile editing, and transaction-scoped DB identity adapter.
- **T-05 — Jobs and proposals:** Job creation/search and proposal lifecycle with server-side authorization.
- **T-06 — Contracts and reputation:** Validated contract lifecycle and reviews.
- **T-07 — TRON payment verification and fee ledger:** testnet-first, allowlisted token checks, idempotency, 3% fee entries for both parties.
- **T-08 — Admin, moderation, launch readiness:** role-protected audited operations and readiness review.
