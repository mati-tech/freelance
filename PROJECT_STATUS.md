# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Authentication and profiles complete; jobs/proposals in progress

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth runs on the API with a separate auth database connection; profile operations use the restricted application runtime connection.
- TRON payment integration remains unimplemented and testnet-first; live payments disabled.

## Completed and merged
- **T-01 — Project foundation:** merged to `main`.
- **T-02 — Static frontend and Render API:** PR #2 merged.
- **T-03 — Neon schema and initial RLS migration:** PR #3 merged.
- **T-03a — Trusted database context hardening:** PR #4 merged.
- **T-04 — Authentication and profiles:** PR #5 merged. Better Auth email/password, UUID auth schema migration `0003`, Hono auth routes, session-protected profile endpoints, explicit field allowlists, static sign-up/sign-in/profile pages, separate auth/runtime database connections, and production launch guards. CI passed lint, typecheck, migrations, restricted-role RLS tests, auth/profile integration, Next build, and static export.

## In progress
- **T-05 — Jobs and proposals:** feature branch `feat/T-05-jobs-proposals`. Implements public job search, client job creation and status lifecycle, freelancer proposals, client shortlist/accept/reject, private profile access between proposal parties, and database-enforced acceptance side effects. CI and review pending.

## Next
- **T-06 — Contract lifecycle and reviews.** Accepted proposals must become validated contracts before payment-fee workflows are implemented.
- **T-07 — Server-side TRON verification and fee collection.**
- **T-08 — Admin/moderation and launch readiness.**
- GitHub Pages / Render deployment activation remains unconfigured and unapproved.

## Production launch gates
- Email verification, resend, and password-reset delivery are not configured; public registration is disabled in production.
- Choose custom same-site HTTPS frontend/API domains under one registrable domain; default GitHub Pages and Render hostnames are rejected for production auth.
- Provision and review separate app-runtime, auth, service, and migration database roles with least-privilege grants.
- Complete Netherlands/EU legal and compliance review before live crypto fee collection.

## Product decisions still to finalize
- Exact TRC-20 asset allowlist and payment verification provider.
- Fee basis, rounding, payment flow, and quote/acceptance UX.
- Refund/dispute handling and operational support model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, custom domains, email provider, or live payment integrations are provisioned. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
