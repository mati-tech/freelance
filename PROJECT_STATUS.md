# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Contracts and reputation implemented in T-06 branch; CI/review pending

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth runs on the API with separate auth and application database connections.
- TRON payment integration remains unimplemented; live payments disabled.

## Completed and merged
- **T-01:** Project foundation.
- **T-02 (PR #2):** Static frontend and Render API scaffold.
- **T-03 (PR #3):** Initial PostgreSQL schema and RLS.
- **T-03a (PR #4):** Trusted database context hardening and restricted-role RLS tests.
- **T-04 (PR #5):** Better Auth email/password, protected profiles, and production auth launch guards.
- **T-05 (PR #6):** Public job search, client job lifecycle, freelancer proposals, client decisions, and database-enforced acceptance effects. PR #6 merged; CI passed lint, typecheck, migrations, RLS tests, marketplace tests, build, and static export.

## In progress
- **T-06 — Contracts and reputation:** Branch `feat/T-06-contracts-reputation`. Implements contract creation from accepted proposals, freelancer acceptance, mutual completion confirmation, and one post-completion review per party. CI and review are pending; do not treat as merged until green.

## Next
- **T-07:** Server-side TRON testnet verification and fee ledger, after fee basis, rounding, token allowlist, and payment UX are decided.
- **T-08:** Admin/moderation and launch readiness.
- Deployment activation remains unconfigured and unapproved.

## Production launch gates
- Email verification, resend, and password-reset delivery are not configured; public production registration remains disabled.
- Choose custom same-site HTTPS frontend/API domains; default GitHub Pages and Render hostnames are rejected for production auth.
- Provision and review separate app-runtime, auth, service, and migration roles.
- Complete Netherlands/EU legal/compliance review before live crypto fee collection.

## Product decisions still open
- Exact TRC-20 token allowlist and verification provider.
- Fee basis, rounding, payment timing, and explicit acceptance flow for the agreed 3% per side.
- Refund/dispute handling and support process.

## Safety
No hosted infrastructure, production database migration, secrets, domains, email provider, or live payments were provisioned by this task. No escrow or customer-fund custody.
