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
| Neon schema and initial RLS migration | Complete and merged (PR #3) | `apps/api/src/db`, `docs/database.md` |
| RLS trusted-context hardening and behavioral tests | Complete and merged (PR #4) | Migration `0002`, `apps/api/src/db/tests` |
| Authentication / profiles | Complete and merged (PR #5); production launch gates remain | `apps/api/src/auth.ts`, `apps/api/src/profiles.ts` |
| Jobs / proposals | Complete and merged (PR #6) | `apps/api/src/jobs.ts`, `apps/api/src/proposals.ts` |
| Contracts and reputation | Complete and merged (PR #8) | `apps/api/src/contracts.ts`, migration `0005` |
| TRON payment verification | Nile verifier foundation complete and merged (PR #9); payment-intent/ledger flow pending | `apps/api/src/tron.ts`, `docs/payments.md` |
| Fee quote domain and persistence | Pure quote builder merged (PR #12); persisted quote snapshots and payer acceptance in current T-07 PR | `apps/api/src/fee-quotes.ts`, migration `0006_fee_quotes.sql`, `contracts.ts` |
| Deployment | Not configured or approved | GitHub Pages / Render |

## Architecture
- Frontend: Next.js + TypeScript static export to GitHub Pages; no browser secrets.
- Backend: Hono + Node.js TypeScript API on Render; owns authentication, authorization, validation, and business logic.
- Database: Neon Postgres, API-only pooled connection; versioned SQL migrations in `apps/api/src/db/migrations`.
- Authentication: Better Auth email/password on the API. Production requires separate auth/runtime database roles, custom same-site HTTPS domains, and an email verification/recovery provider.
- Tests: Vitest plus disposable PostgreSQL/RLS and auth integration tests; Playwright later.
- CI: GitHub Actions for lint, typecheck, tests, build, and disposable PostgreSQL migration/security validation. Docker for API.
- Payments: TRON Nile testnet only during T-07; server-verified, explicit TRC-20 allowlist, no live payments.

## Product and fee policy
- Account creation, profiles, browsing, job posting, applying, and hiring are free.
- Initial service fee: 3% for the client and 3% for the freelancer on a successfully completed contract.
- Contract prices remain denominated in fiat (for example EUR or USD); they will not be crypto-denominated.
- Each party's 3% fee is calculated in the contract's fiat currency and converted into an approved stablecoin only after both parties independently confirm contract completion.
- The exchange rate is captured and locked when the post-completion fee quote is created; the payer must explicitly accept the unexpired quote before the fee ledger records the fiat amount as due.
- Fee base, fiat/token rounding, exchange-rate source/freshness/spread, quote expiry, payment deadline, exact supported assets, and confirmation thresholds remain explicit owner decisions.
- `apps/api/src/fee-math.ts` provides integer-only fee calculation and rational-rate conversion primitives. Rounding is an explicit required argument; do not introduce defaults until the owner approves a convention.
- `apps/api/src/fee-quotes.ts` builds itemized quotes from explicit fee-base, rate, token, rounding, source-timestamp, and expiry inputs.
- Migration `0006_fee_quotes.sql` stores the immutable quote snapshot after contract completion. `fee_asset_allowlist` is empty by default and the quote-creation function checks exact token symbol/contract/decimals against the enabled TRON Nile entries. `app_create_fee_quote` is service-role-only; `app_accept_fee_quote` is payer-authorized and idempotent, creating a fiat-denominated due ledger row. CI seeds only a disposable fake token fixture.
- Authenticated API routes let each payer list and accept only their own quotes. Quote creation still needs a configured server-side rate provider and allowlisted token; no public quote-creation endpoint exists.

## Contract lifecycle
- Only the client can create a contract from their accepted proposal; agreed amount and currency are copied from that proposal and immutable.
- Contract starts pending; only the selected freelancer can accept it and activate work.
- Client may cancel a pending contract before work starts.
- Each party confirms completion independently; the contract becomes completed only after both confirmations.
- Each party may publish one 1–5 star review of the counterparty after completion.
- Contract actions are implemented through fixed-search-path SECURITY DEFINER functions with execution restricted to the runtime role; ordinary runtime DML on contracts is not granted.
- Disputes, refunds, and payment release are not part of this milestone.

## Payment safety
- Never store private keys or seed phrases; never trust client-submitted transaction hashes without independent server verification.
- T-07 verifier reads solidified TRON Nile receipts only; it checks successful contract execution, the TRC-20 Transfer topic, allowlisted token contract, recipient, and exact atomic amount.
- Token allowlist defaults to empty. No payment intent is created, no fee ledger row is marked paid, and no live/mainnet endpoint is enabled by this verifier-only milestone.
- No custody, escrow, automatic release, refunds, or dispute adjudication without separate design, legal review, and explicit approval.
- Payment functionality stays inert or testnet-only until explicit owner approval.
- Contract completion is the trigger for quote creation, not proof of payment. Fee ledger entries become due only after the payer accepts their post-completion quote. No payment intent is created and no fee is marked paid by this workflow.

## Deployment topology
Browser → GitHub Pages (static frontend) → Render (HTTPS API) → Neon Postgres.
- Frontend uses `output: "export"`; no Next.js server runtime, server actions, or request-time SSR.
- Set `NEXT_PUBLIC_BASE_PATH=/freelance` for the GitHub Pages project URL; leave empty for a root/custom domain.
- Render API binds to `PORT`, exposes `/health`, and uses explicit CORS origin allowlisting.
- Neon connection strings remain in Render secrets only.
- No hosted services, deployment activation, DNS, secrets, or production resources without explicit owner approval.

## Setup and checks
- Copy `apps/api/.env.example` to `apps/api/.env`; copy `apps/web/.env.example` to `apps/web/.env.local`.
- Apply migrations `0001` through `0006` to a disposable local database.
- `npm install`; `npm run dev`; `npm run dev:api`
- `npm run lint`; `npm run typecheck`; `npm test`; `npm run build`
- `docker build -t freelance-api .`

## Database and authorization rules
- The browser never connects directly to Postgres. All queries go through the API.
- Better Auth uses a dedicated `AUTH_DATABASE_URL`; profile/business queries use the `DATABASE_URL` runtime role. In production these must be separate least-privilege credentials; migrations use a separate owner role.
- Set only transaction-local `app.user_id` after server-side authentication; never derive it from request input.
- Never trust `app.is_admin` or `app.is_service` custom settings. Admin membership comes from the protected `app_admin_users` table; service writes require effective PostgreSQL role `freelance_service`.
- The runtime role must not own tables, have `BYPASSRLS`, or be a member of the service role.
- Runtime grants are column-limited: profile kind/owner, job owner, proposal owner/content, and proposal status on insert are not client-controlled; only approved update columns are granted.
- Database triggers enforce job/proposal/contract state transitions. Proposal acceptance atomically rejects other open proposals and marks the job filled.
- Job mutation routes acquire a transaction-scoped advisory lock per job before changing job/proposal state.
- Contract lifecycle functions are SECURITY DEFINER, fixed-search-path, party-authorized, and explicitly executable only by the runtime role. Runtime role has SELECT on contracts and SELECT/INSERT on reviews, but no direct contract INSERT/UPDATE.
- Private profiles are visible to the other party only after a proposal or contract relationship exists.
- Set user identity transaction-locally inside each transaction. Never use persistent session settings with pooled connections.
- RLS is defense in depth, not a substitute for API authorization, input validation, or explicit field-level update allowlists.

## Authentication launch gates
- Email verification, resend, and password recovery delivery are not configured. Registration is development/staging only.
- Production auth is blocked in the API until email verification and recovery delivery exist.
- Production auth also requires custom HTTPS frontend/API subdomains under one `PUBLIC_SITE_DOMAIN`; default GitHub Pages and Render hostnames are cross-site.
- Do not provision custom domains, mail providers, or hosted infrastructure without explicit owner approval.

## Conventions and hard rules
- One backlog task per branch and PR; conventional commits; strict TypeScript.
- Never commit secrets, keys, tokens, or real user payment data.
- No production migrations, infrastructure changes, production deploys, DNS/secrets changes, spending, paid APIs, or enabled integrations without explicit owner approval.
- Do not claim tests pass unless actually run and observed.

## Workflow
Read this file, `improvement.md`, and `PROJECT_STATUS.md`; check open PRs and latest main. One task per branch and PR. CI must be green. A task is done only when lint, typecheck, tests, build, acceptance criteria, security review, and docs are complete. PR description must state changes, rationale, tests, and task ID.

## Backlog
- **T-01 — Project foundation:** Complete; merged.
- **T-02 — Static frontend and Render API:** Complete; PR #2 merged.
- **T-03 — Neon schema and access control:** Complete; PR #3 merged.
- **T-03a — Trusted database context hardening:** Complete; PR #4 merged.
- **T-04 — Authentication and profiles:** Complete; PR #5 merged. Production email verification/recovery and custom-domain launch gates remain.
- **T-05 — Jobs and proposals:** Complete; PR #6 merged.
- **T-06 — Contracts and reputation:** Complete; PR #8 merged.
- **T-07 — TRON payment verification and fee ledger:** In progress; PR #9 merged with Nile solidified receipt verifier and allowlist validation; PR #11 merged with exact integer/rational fee math. Provider-neutral fee quote domain is being added. Persisted quotes, explicit payer acceptance, rate/token policy, idempotent chain-event recording, and fee-ledger settlement remain.
- **T-08 — Admin, moderation, launch readiness:** Future; role-protected audited operations and readiness review.
