# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Core marketplace, contracts/reputation, fee math, persisted post-completion fee quotes, moderation, and professional discovery are implemented; testnet payment settlement remains incomplete.

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth runs on the API with a separate auth database connection.
- TRON payment integration remains testnet-only and incomplete; live payments disabled.

## Completed and merged
- **T-01 to T-13:** Foundation, auth/profiles, jobs/proposals, contracts/reputation, exact fee math, TRON Nile verifier, persisted fee quotes, public professional profiles, reporting/moderation, admin moderation, portfolio projects, and skills/discovery are merged (PRs #1–#19).
- **T-14 — Admin control centre overview:** PR #20 merged. Protected dashboard metrics and minimal audit feed.
- **T-15 — Admin roles and member controls:** implementation in progress. Permission tiers, bounded member search, audited suspension/reactivation and role assignment, plus shared API enforcement for suspended accounts.
- **Static preview:** preparing a pull-request artifact workflow; it will not publish or provision infrastructure.

## Next
- Finish and validate T-15 with full CI and PostgreSQL/RLS tests.
- Expand admin operations into profile/job/contract/payment inspection, platform settings, and analytics.
- Approve exchange-rate source, token allowlist, fee base, rounding and quote-expiry policy before Nile-only payment intent and settlement work.
- Complete email delivery, infrastructure, legal/compliance review, and operational procedures before production.

## Production launch gates
- Email verification, resend, and password-reset delivery are not configured; public registration is disabled in production.
- Choose custom same-site HTTPS frontend/API domains under one registrable domain.
- Provision and review separate app-runtime, auth, service, and migration database roles with least-privilege grants.
- Complete Netherlands/EU legal and compliance review before live crypto fee collection.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, custom domains, email provider, or live payment integrations are provisioned. The TRON verifier is read-only and Nile-only; it does not create invoices or mark fees paid. Contract completion is not payment settlement. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production deployment is authorized by this change.
