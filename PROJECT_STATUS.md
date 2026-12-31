# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Contracts/reputation complete; fiat-denominated fee conversion policy selected; testnet payment verification in progress

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth runs on the API with a separate auth database connection; profile operations use the restricted application runtime connection.
- TRON payment integration remains testnet-only and incomplete; live payments disabled.

## Completed and merged
- **T-01 — Project foundation:** merged to `main`.
- **T-02 — Static frontend and Render API:** PR #2 merged.
- **T-03 — Neon schema and initial RLS migration:** PR #3 merged.
- **T-03a — Trusted database context hardening:** PR #4 merged.
- **T-04 — Authentication and profiles:** PR #5 merged.
- **T-05 — Jobs and proposals:** PR #6 merged.
- **T-06 — Contracts and reputation:** PR #8 merged. Contract creation from accepted proposals, freelancer acceptance, client cancellation while pending, mutual completion confirmation, public reviews, contracts workspace, profile review summary, and restricted SECURITY DEFINER write functions. CI passed all five migrations, restricted-role RLS tests, contract/review integration tests, Next build, and static export.

## In progress
- **T-07 — TRON payment verification and fee ledger:** PR #9 merged. A Nile-only verifier library now parses solidified TRON transaction receipts, validates successful TRC-20 Transfer events, and checks an explicit token allowlist, destination, and exact atomic amount. Payment-intent creation, persistent chain-event recording, fee-ledger settlement, and live payment acceptance are not implemented.

## Next
- T-07 exact fee-math foundation is implemented on branch `feat/T-07-exact-fee-math`: integer-only fiat fee calculation and rational fiat-to-token conversion with explicit rounding inputs. Complete CI/merge, then add quote persistence, provider integration after approval, idempotent chain-event recording, and Nile-only settlement.
- **T-08 — Admin/moderation and launch readiness.**
- GitHub Pages / Render deployment activation remains unconfigured and unapproved.

## Production launch gates
- Email verification, resend, and password-reset delivery are not configured; public registration is disabled in production.
- Choose custom same-site HTTPS frontend/API domains under one registrable domain; default GitHub Pages and Render hostnames are rejected for production auth.
- Provision and review separate app-runtime, auth, service, and migration database roles with least-privilege grants, including EXECUTE on contract lifecycle functions.
- Complete Netherlands/EU legal and compliance review before live crypto fee collection.

## Product decisions still to finalize
- Exact TRC-20 stablecoin allowlist and payment verification provider.
- Fee basis, rounding, exchange-rate source, quote expiry, payment timing, and fee settlement.
- Refund/dispute handling and operational support model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, custom domains, email provider, or live payment integrations are provisioned. The current TRON verifier is read-only and Nile-only; it does not create invoices or mark fees paid. Contract completion is not payment settlement. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
