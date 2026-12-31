# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Finding:** Asset allowlisting, payment provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and legal/compliance obligations are not settled.
- **Fix:** Keep verification testnet-only and non-custodial; obtain specialist Netherlands/EU legal/compliance review and owner approval before live activation.
- **Status:** Open; blocks live payment activation.

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Finding:** Fiat-denominated contracts with stablecoin fee conversion are selected. Fee quotes are now created only after both parties confirm completion, and the exchange rate is locked at quote creation. Fee base, exchange-rate source, rounding, quote expiry, payment deadline, and supported assets remain open.
- **Fix:** Present each party with an itemized quote showing fiat contract amount, 3% fee, fiat fee amount, stablecoin, rate, token amount, and expiry; require explicit acceptance before payment is treated as due.
- **Status:** Partially resolved; quote timing is decided, exact integer/rational calculations are merged, and the current T-07 increment persists post-completion quote snapshots with payer-only acceptance. Rate provider, asset allowlist, fee base, rounding and expiry policy remain open.

## IMP-03 — TRON token allowlist is undecided
- **Severity:** Medium
- **Finding:** Multiple TRC-20 assets are intended, but exact tokens, network environments, and verification provider are unspecified.
- **Fix:** Use a server-controlled allowlist keyed by network and token contract, with decimals and display metadata; testnet fixtures only until approval. Never infer support from arbitrary token contracts.
- **Status:** Open; must be resolved before T-07.

## IMP-04 — Cross-origin authentication needs careful design
- **Severity:** High
- **Finding:** GitHub Pages and Render default hostnames are different sites; cookie domain, SameSite, Secure, CSRF, CORS, and custom-domain choices affect session security.
- **Fix:** Use custom frontend/API subdomains under one registrable site domain; keep exact origins in CORS and Better Auth trusted origins.
- **Status:** Production guard added; custom domains still need owner selection and setup.

## IMP-05 — Static hosting requires a stable API origin
- **Severity:** Medium
- **Finding:** The frontend calls a separately hosted API; the production API URL and custom domain are not selected.
- **Fix:** Keep the API URL build-time configurable; settle public domains and browser cookie strategy before authentication. Do not deploy until the owner approves infrastructure.
- **Status:** Open; no deployment activation.

## IMP-06 — Database request context must be transaction-scoped
- **Severity:** High
- **Finding:** Row-level security uses the transaction-local `app.user_id` setting to identify the authenticated user. Connection pools can leak session state if settings persist across requests.
- **Fix:** Set identity transaction-locally after server-side authentication; use a non-owner API role without BYPASSRLS and a separate migration owner. Run every user-scoped query in that transaction.
- **Status:** Implemented and exercised by profile, job, proposal, contract, and review integration tests; add pool-reset tests as more routes are introduced.

## IMP-07 — RLS behavior needs adversarial integration tests
- **Severity:** High
- **Finding:** Behavioral tests now cover private/public and proposal-party profile visibility, job visibility, cross-user writes, contract lifecycle functions, mutual completion, reviews, privilege spoofing, and authenticated marketplace flows, but not every policy or endpoint.
- **Fix:** Expand disposable-Postgres integration tests for all party access paths, lifecycle mutations, cross-user reads/writes, and pooled-connection context reset.
- **Status:** T-05 and T-06 coverage merged, including contract/review cases. Continue expanding tests with T-07/T-08.

## IMP-08 — Database write policies need field-level API safeguards
- **Severity:** High
- **Finding:** RLS policies authorize rows, not individual columns. A row-level UPDATE policy alone does not prevent an API handler from accepting changes to sensitive fields such as profile role, ownership references, proposal status, or contract/payment state.
- **Fix:** Use explicit server-side input schemas, column-level database grants, and database-enforced lifecycle transitions; keep privileged operations in dedicated service-controlled functions.
- **Status:** Profile, job, and proposal routes use explicit field allowlists and column-limited grants. T-06 adds restricted SECURITY DEFINER contract lifecycle functions and append-only reviews; PR #8 merged.

## IMP-09 — Custom PostgreSQL settings are not privilege credentials
- **Severity:** High
- **Finding:** Any database role can set arbitrary two-part custom GUCs. Treating `app.is_admin` or `app.is_service` as trusted authorization flags would let a compromised runtime query spoof privileged context.
- **Fix:** Admin membership must come from a protected database allowlist; trusted service writes must require a distinct effective PostgreSQL role. Only the authenticated user identity remains a transaction-local application context value.
- **Status:** Addressed by migration `0002_harden_trusted_context.sql` and PR #4; keep separate role credentials and test deployment grants before hosted use.

## IMP-10 — Email verification and recovery flows are not configured
- **Severity:** High
- **Finding:** Better Auth email/password sign-up currently does not require email verification; no email delivery provider, resend flow, or password-reset flow is configured.
- **Fix:** Select an email provider, implement verification and password-reset delivery, require verified email before public marketplace access, and test token expiry/replay behavior.
- **Status:** Open; API blocks production authentication and public production registration must remain disabled.

## IMP-11 — Fee quote generation needs explicit inputs
- **Severity:** Medium
- **Finding:** Exact fee math exists, but an invoice must preserve the fiat fee base, fee rate, exchange-rate provenance, selected allowlisted token, rounding choices, and expiry so the payer can review what they are accepting.
- **Fix:** Build a provider-neutral, side-effect-free quote model from explicit inputs; do not select a provider, token, fee base, rounding mode, or expiry implicitly.
- **Status:** Quote-domain builder merged in PR #12. Current T-07 increment adds persistence and payer acceptance; rate provider and token allowlist remain unconfigured.
