# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Finding:** Asset allowlisting, payment provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and legal/compliance obligations are not settled.
- **Fix:** Keep verification testnet-only and non-custodial; obtain specialist legal/compliance review and owner approval before live activation.
- **Status:** Open

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Finding:** The 3% fee per side is the initial direction, but fee base, currency, rounding, payer flow, and whether fees are paid separately or deducted from proceeds are not finalized.
- **Fix:** Present an itemized quote to each party and obtain explicit acceptance before contract activation.
- **Status:** Open

## IMP-03 — TRON token allowlist is undecided
- **Severity:** Medium
- **Finding:** Multiple TRC-20 assets are requested, but exact tokens and verification provider are unspecified.
- **Fix:** Use an explicit server-controlled allowlist and testnet fixtures; never infer support from arbitrary token contracts.
- **Status:** Open

## IMP-04 — Cross-origin authentication needs careful design
- **Severity:** High
- **Finding:** GitHub Pages and Render are separate origins; cookie domain, SameSite, Secure, CSRF, CORS, and custom-domain choices affect session security.
- **Fix:** Decide public domains before implementing auth; prefer same-site custom subdomains where practical and test browser cookie behavior end-to-end.
- **Status:** Open

## IMP-05 — Static hosting requires a stable API origin
- **Severity:** Medium
- **Finding:** The frontend calls a separately hosted API; the production API URL and custom domain are not selected.
- **Fix:** Keep the API URL build-time configurable; settle public domains and browser cookie strategy before authentication. Do not deploy until the owner approves infrastructure.
- **Status:** Open

## IMP-06 — Database request context must be transaction-scoped
- **Severity:** High
- **Finding:** Row-level security uses PostgreSQL session settings to identify the authenticated user and trusted service workflows. Connection pools can leak session state if settings persist across requests.
- **Fix:** Set identity and privilege flags transaction-locally after server-side authentication; use a non-owner API database role without BYPASSRLS and a separate migration owner.
- **Status:** Added to T-03 design; verify in the API database adapter before T-04 exposes user data.
