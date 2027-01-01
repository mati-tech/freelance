# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Core marketplace, contracts/reputation, fee math, and persisted post-completion fee quotes are implemented; testnet payment settlement remains incomplete

## Architecture
- Static Next.js frontend → GitHub Pages (static export configured; deployment not enabled).
- Hono / TypeScript API → Render (service not provisioned).
- Neon Postgres → API-only database access (hosted project not provisioned).
- Better Auth runs on the API with a separate auth database connection; profile operations use the restricted application runtime connection.
- TRON payment integration remains testnet-only and incomplete; live payments disabled.

## Completed and merged
- **T-14 — Admin control centre overview:** PR #20 merged. Protected dashboard metrics and a minimal audit feed.
- **T-11 — Admin moderation dashboard:** PR #17 merged. Allowlisted moderators can review, filter, and record decisions on reports at `/admin/reports/`.
- **T-12 — Freelancer portfolio projects:** PR #18 merged. Freelancers can manage up to 12 project summaries; public profiles display projects only when profile visibility is public.
- **T-09 — Public professional profile pages:** PR #15 merged. Public directory, individual profiles, and public reviews are complete.
- **T-10 — Content reporting and moderation:** PR #16 merged. Authenticated reports, reporter-only visibility, allowlist-protected moderation endpoints, audit events, and profile reporting are implemented.
- **T-01 — Project foundation:** merged.
- **T-02 — Static frontend and Render API:** PR #2 merged.
- **T-03 — Neon schema and initial RLS migration:** PR #3 merged.
- **T-03a — Trusted database context hardening:** PR #4 merged.
- **T-04 — Authentication and profiles:** PR #5 merged.
- **T-05 — Jobs and proposals:** PR #6 merged.
- **T-06 — Contracts and reputation:** PR #8 merged; contract lifecycle, mutual completion, reviews, and restricted write functions are covered by CI.
- **T-07 — Exact fee math:** PR #11 merged. Integer-only basis-point calculation and exact rational fiat-to-token conversion require explicit rounding.
- **T-07 — Fee quote domain:** PR #12 merged. Pure quote builder and tests itemize fiat/token amounts from explicit inputs.
- **T-07 — Persisted fee quotes and payer acceptance:** PR #13 merged. Migration `0006` stores immutable quote snapshots only after mutual contract completion; authenticated parties can view and accept their own quote. Acceptance creates a linked fiat-denominated `fee_ledger` entry marked due. A TRON Nile token allowlist is present but empty by default; CI seeds only a disposable fake fixture. No quote provider, production token, payment intent, or chain settlement is enabled.
- **T-07 — TRON verifier:** PR #9 merged. Nile-only solidified receipt verification validates successful TRC-20 transfers against an explicit allowlist, destination, and exact atomic amount.

## Completed and merged
- **T-13 — Professional skills and discovery:** PR #19 merged. Curated skill catalog, owner-managed profile skills, public skill display, and directory filters are complete.

## Completed and merged
- **T-15 — Admin roles and member controls:** PR #21 merged. Moderator, Admin, and Super Admin tiers; bounded member search; audited suspension/reactivation; Super Admin-only role assignment; and suspended-account API enforcement are implemented. The PR preview workflow uploads a static site artifact without publishing the site.
- **T-16 — Marketplace operational oversight:** completed and merged in PR #22. Read-only profile, job, proposal, and contract views with audited access, status filters, and manager-only authorization.
- **T-17 — Admin fee and payment oversight:** completed and merged in PR #23. Read-only manager-only fee ledger, accepted quote, payment-intent, and latest chain-transaction inspection.
- **T-18 — Admin professional skills catalog:** in progress in PR #24. Manager-only audited catalog management; deactivation preserves historical associations and removes skills from public discovery.

## Next
- Next admin batches: broader platform settings (categories and operational configuration), analytics, and searchable audit modules.
- Provision the first Super Admin out-of-band through a trusted database owner; no production admin accounts are created automatically.
- Approve an exchange-rate source, token allowlist, fee base, rounding and quote-expiry policy; then add Nile-only payment-intent and idempotent chain-event settlement without enabling live payments.
- **Launch readiness:** complete email delivery, infrastructure, legal/compliance review, and operational procedures before production.**
- GitHub Pages / Render deployment activation remains unconfigured and unapproved. The PR preview artifact is available from the GitHub Actions run and is not a public live URL.

## Production launch gates
- Email verification, resend, and password-reset delivery are not configured; public registration is disabled in production.
- Choose custom same-site HTTPS frontend/API domains under one registrable domain; default GitHub Pages and Render hostnames are rejected for production auth.
- Provision and review separate app-runtime, auth, service, and migration database roles with least-privilege grants.
- Complete Netherlands/EU legal and compliance review before live crypto fee collection.

## Product decisions still to finalize
- Exact TRC-20 stablecoin allowlist and payment verification provider.
- Fee base, fiat/token rounding, exchange-rate source/freshness/spread, quote expiry, payment timing, and settlement rules.
- Refund/dispute handling and operational support model.

## Safety and infrastructure
No hosted infrastructure, production database, secrets, custom domains, email provider, or live payment integrations are provisioned. The TRON verifier is read-only and Nile-only; it does not create invoices or mark fees paid. Contract completion is not payment settlement. The MVP is not an escrow service and must not hold or transfer customer contract funds. No production migration or deployment is authorized by this status update.
