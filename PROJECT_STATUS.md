# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Application and database security foundation

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- TRON payment integration remains unimplemented and testnet-first; live payments disabled.

## Completed and merged
- **T-01 — Project foundation:** merged to `main`.
- **T-02 — Static frontend and Render API:** PR #2 merged; static export, API health endpoint, CORS allowlist, Docker build, and CI quality pipeline are in the repository.
- **T-03 — Neon schema and initial RLS migration:** PR #3 merged as `65208e871294db140e527136706c1747ab198dfe`. The migration creates 11 RLS-enabled marketplace tables and initial policies, indexes, constraints, and migration invariant tests.

## In review
- **T-03a — Trusted database context hardening:** adds migration `0002`, a protected admin allowlist, a dedicated effective service-role check, and behavioral RLS tests under restricted non-owner roles. The updated CI applies both migrations and runs the SQL security tests.

## Next
- **T-04 — Authentication and profiles:** Better Auth integration, secure session handling, profile API, transaction-scoped database identity context, and field-level input validation. Start after T-03a CI is green.
- **T-05 — Jobs and proposals.**
- **T-06 — Contract lifecycle and reviews.**
- **T-07 — Server-side TRON verification and fee collection.**
- **T-08 — Admin/moderation and launch readiness.**
- GitHub Pages / Render deployment activation remains unconfigured and unapproved.

## Decisions and reviews still required
- Exact TRC-20 asset allowlist and payment verification provider.
- Fee basis, rounding, payment flow, and quote/acceptance UX.
- Public frontend/API domains and secure cross-origin session strategy.
- Production database role/grant setup and pool isolation tests.
- Netherlands/EU legal and compliance review of the intended crypto fee collection model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, or live payment integrations are provisioned. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
