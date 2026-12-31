# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Finding:** Asset allowlisting, payment provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and legal/compliance obligations are not settled.
- **Fix:** Keep verification testnet-only and non-custodial; obtain specialist Netherlands/EU legal/compliance review and owner approval before live activation.
- **Status:** Open; blocks live payment activation.

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Finding:** The 3% fee per side is the agreed initial direction, but fee base, currency conversion, rounding, payer flow, and whether fees are paid separately or deducted from proceeds are not finalized.
- **Fix:** Present each party with an itemized quote showing contract amount, fee rate, fee amount, asset, and payment timing; record explicit acceptance before contract activation.
- **Status:** Open; must be resolved before T-07.

## IMP-03 — TRON token allowlist is undecided
- **Severity:** Medium
- **Finding:** Multiple TRC-20 assets are intended, but exact tokens, network environments, and verification provider are unspecified.
- **Fix:** Use a server-controlled allowlist keyed by network and token contract, with decimals and display metadata; testnet fixtures only until approval. Never infer support from arbitrary token contracts.
- **Status:** Open; must be resolved before T-07.

## IMP-04 — Cross-origin authentication needs careful design
- **Severity:** High
- **Finding:** GitHub Pages and Render are separate origins; cookie domain, SameSite, Secure, CSRF, CORS, and custom-domain choices affect session security.
- **Fix:** Decide public domains before implementing auth; prefer same-site custom subdomains where practical and test browser cookie behavior end-to-end.
- **Status:** Open; blocks production auth configuration.

## IMP-05 — Static hosting requires a stable API origin
- **Severity:** Medium
- **Finding:** The frontend calls a separately hosted API; the production API URL and custom domain are not selected.
- **Fix:** Keep the API URL build-time configurable; settle public domains and browser cookie strategy before authentication. Do not deploy until the owner approves infrastructure.
- **Status:** Open; no deployment activation.

## IMP-06 — Database request context must be transaction-scoped
- **Severity:** High
- **Finding:** Row-level security uses PostgreSQL session settings to identify the authenticated user and trusted service workflows. Connection pools can leak session state if settings persist across requests.
- **Fix:** Set identity and privilege flags transaction-locally after server-side authentication; use a non-owner API database role without BYPASSRLS and a separate migration owner.
- **Status:** Design documented in T-03; adapter and pool-isolation behavior remain unimplemented and unverified.

## IMP-07 — RLS behavior needs adversarial integration tests
- **Severity:** High
- **Finding:** Current CI proves the migration applies and that RLS is enabled on all 11 tables, while Vitest checks selected SQL invariants. It does not yet prove actual row visibility and mutation boundaries under a restricted application role.
- **Fix:** Add disposable-Postgres integration tests using a non-owner, non-BYPASSRLS role. Verify anonymous, client, freelancer, contract-party, service, and admin access; include cross-user reads/writes, role escalation attempts, and pooled-connection context reset. Review table grants, mutable columns, and security-definer function execution privileges.
- **Status:** Open; required before T-04 exposes authenticated database operations.

## IMP-08 — Database write policies need field-level API safeguards
- **Severity:** High
- **Finding:** RLS policies authorize rows, not individual columns. A row-level UPDATE policy alone does not prevent an API handler from accepting changes to sensitive fields such as profile role, ownership references, proposal status, or contract/payment state.
- **Fix:** Use explicit server-side input schemas and allowlisted update columns; keep lifecycle transitions and privileged fields in dedicated service-controlled operations. Add negative tests for attempted field tampering.
- **Status:** Open; required in the relevant API tasks.
