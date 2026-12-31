# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Application scaffold

## Architecture
- Static Next.js frontend → GitHub Pages.
- Hono / TypeScript API → Render.
- Neon Postgres → API-only database access.
- TRON payment adapter remains testnet-first; live payments disabled.

## Completed
- **T-01 — Project foundation:** merged to main.

## In review
- **T-02 — Static frontend and Render API scaffold:** Next.js static export, landing page, placeholder marketplace routes, Hono API health endpoint, explicit CORS allowlist, Vitest tests, CI quality pipeline, and API Docker image.

## Not started
- Neon schema and access control, authentication, user profiles, job/proposal workflows, contracts/reviews, payment verification, and admin tools.

## Decisions needed before later milestones
- Exact TRC-20 assets and payment verification provider.
- Fee calculation details (fee base, rounding, payment/deduction flow).
- Auth cookie/session and public frontend/API domain strategy.
- Legal/compliance and dispute/refund operating model.

No hosted infrastructure, production database, secrets, or live payments have been configured.
