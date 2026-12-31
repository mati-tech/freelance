# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Finding:** Token allowlist, provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and legal obligations remain unsettled.
- **Fix:** Keep verification testnet-only and non-custodial; obtain Netherlands/EU legal/compliance review and owner approval before live activation.
- **Status:** Open; blocks live payment activation.

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Finding:** 3% per side is agreed, but fee base, conversion, rounding, payer flow, and timing are not finalized.
- **Fix:** Show itemized quotes to both parties and record explicit acceptance before contract activation/payment.
- **Status:** Open; required before T-07.

## IMP-03 — TRON token allowlist is undecided
- **Severity:** Medium
- **Fix:** Server-controlled allowlist keyed by network and token contract, with decimals and metadata; testnet fixtures only until approval.
- **Status:** Open; required before T-07.

## IMP-04 — Cross-origin authentication
- **Severity:** High
- **Finding:** Default GitHub Pages and Render hostnames are different sites.
- **Fix:** Custom frontend/API subdomains under one registrable domain; exact CORS and Better Auth trusted origins.
- **Status:** Production guard added; custom domains not selected.

## IMP-05 — Static hosting requires a stable API origin
- **Severity:** Medium
- **Status:** API URL is build-time configurable; no deployment activation or custom domains.

## IMP-06 — Database request context must be transaction-scoped
- **Severity:** High
- **Status:** Profile, job, proposal, and contract routes use transaction-local authenticated identity. Add pool-reset coverage as endpoints grow.

## IMP-07 — RLS behavior needs adversarial integration tests
- **Severity:** High
- **Status:** T-05 covers core job/proposal flows. T-06 adds contract/review endpoint integration coverage; continue broadening policy tests.

## IMP-08 — Field-level safeguards
- **Severity:** High
- **Status:** Profiles/jobs/proposals use allowlists and column grants. T-06 contract/review mutations are restricted to SECURITY DEFINER functions; review grants and production role setup must be reviewed before hosted use.

## IMP-09 — Custom PostgreSQL settings are not privilege credentials
- **Severity:** High
- **Status:** Addressed by migration 0002 and PR #4. Maintain separate roles and test deployed grants.

## IMP-10 — Email verification and recovery flows are not configured
- **Severity:** High
- **Status:** Open; production auth and public registration remain disabled.

## IMP-11 — Contract and review lifecycle requires adversarial validation
- **Severity:** High
- **Finding:** Contract acceptance and mutual completion must not be spoofable by either party; reviews must not be submitted before completion or duplicated.
- **Fix:** Use transaction-scoped identity, narrow database functions, fixed search paths, restricted EXECUTE grants, and integration tests for unauthorized acceptance, premature review, one-sided completion, and duplicate review.
- **Status:** T-06 implementation in progress; CI pending.
