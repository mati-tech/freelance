# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Application and database foundation

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- TRON payment integration remains unimplemented and testnet-first; live payments disabled.

## Completed and merged
- **T-01 — Project foundation:** merged to `main`.
- **T-02 — Static frontend and Render API:** PR #2 merged; static export, API health endpoint, CORS allowlist, Docker build, and CI quality pipeline are in the repository.

## In review
- **T-03 — Neon schema and access control:** PR #3 contains the initial PostgreSQL migration, 11 RLS-enabled application tables, policies, indexes, constraints, and migration invariant tests.
- **Latest observed CI:** successful for commit `0bd236bf86072fae3958eefeb0eb558603ec905d`. Lint, typecheck, migration against disposable PostgreSQL 17, tests, build, static export, and environment-file checks passed.
- The migration has not been applied to Neon or any hosted database. PR #3 is not merged yet.

## Not started
- Authentication and user profiles (T-04).
- Jobs and proposals (T-05).
- Contract lifecycle and reviews (T-06).
- Server-side TRON verification and fee collection (T-07).
- Admin/moderation and launch readiness (T-08).
- GitHub Pages / Render deployment activation.

## Decisions and reviews still required
- Exact TRC-20 asset allowlist and payment verification provider.
- Fee basis, rounding, payment flow, and quote/acceptance UX.
- Public frontend/API domains and secure cross-origin session strategy.
- Behavioral RLS tests with a restricted non-owner API role; review grants, write-policy field boundaries, and security-definer functions before exposing authenticated data.
- Netherlands/EU legal and compliance review of the intended crypto fee collection model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, or live payment integrations are provisioned. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
