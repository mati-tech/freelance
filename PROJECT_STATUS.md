# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Database foundation

## Architecture
- Static Next.js frontend → GitHub Pages (deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (no hosted project provisioned).
- TRON payment adapter remains testnet-first; live payments disabled.

## Completed
- **T-01 — Project foundation:** merged to main.
- **T-02 — Static frontend and Render API:** merged to main in PR #2; CI passed.

## In review
- **T-03 — Neon schema and access control:** versioned initial PostgreSQL migration, row-level security policies, and migration invariant tests. Migration has not been applied to any hosted database.

## Not started
- Authentication and user profiles, job/proposal workflows, contract lifecycle, production payment verification, admin tools, deployment.

## Decisions still open
- Exact TRC-20 assets and payment verification provider.
- Fee base, rounding, payment/deduction flow.
- Auth cookie/session and public frontend/API domain strategy.
- Legal/compliance and dispute/refund operating model.

No hosted infrastructure, production database, secrets, or live payment integrations are provisioned.
