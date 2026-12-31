# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Authentication and profile implementation

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth is being integrated into the API; auth/runtime database connections are separated for production.
- TRON payment integration remains unimplemented and testnet-first; live payments disabled.

## Completed and merged
- **T-01 — Project foundation:** merged to `main`.
- **T-02 — Static frontend and Render API:** PR #2 merged.
- **T-03 — Neon schema and initial RLS migration:** PR #3 merged.
- **T-03a — Trusted database context hardening:** PR #4 merged; migration `0002` and restricted-role RLS behavioral tests passed CI.

## In progress
- **T-04 — Authentication and profiles:** feature branch `feat/T-04-auth-profiles`. Adds Better Auth email/password, UUID auth schema migration `0003`, Hono auth routes, session-protected profile CRUD, explicit field allowlists, static sign-up/sign-in/profile pages, and production origin/database-role guards.
- CI has not yet been observed for the latest T-04 branch commit. Do not merge until the full workflow passes.

## Next
- Finish T-04 validation and merge only after green CI.
- **T-05 — Jobs and proposals.**
- **T-06 — Contract lifecycle and reviews.**
- **T-07 — Server-side TRON verification and fee collection.**
- **T-08 — Admin/moderation and launch readiness.**
- GitHub Pages / Render deployment activation remains unconfigured and unapproved.

## Decisions and reviews still required
- Select custom same-site frontend/API domains before production authentication.
- Configure an email delivery provider, verification, resend, and password reset before public registration.
- Provision separate production runtime, auth, service, and migration roles with least-privilege grants; test pool isolation.
- Exact TRC-20 asset allowlist and payment verification provider.
- Fee basis, rounding, payment flow, and quote/acceptance UX.
- Netherlands/EU legal and compliance review of the intended crypto fee collection model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, or live payment integrations are provisioned. Email/password registration is development/staging only until verification delivery is implemented. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
