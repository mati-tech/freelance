# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Where:** Payment architecture and launch process
- **Finding:** Asset allowlisting, payment provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and applicable legal/compliance obligations are not yet settled.
- **Fix idea:** Keep verification testnet-only and non-custodial; obtain specialist legal/compliance review and owner approval before enabling live payments.
- **Status:** Open

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Where:** Contract acceptance and payment UI
- **Finding:** Initial direction is 3% charged to each side, but the precise fee base, currency, rounding, payer flow, and whether fees are paid separately or deducted from proceeds are not finalized.
- **Fix idea:** Present an itemized quote to each party and obtain explicit acceptance before contract activation.
- **Status:** Open

## IMP-03 — TRON token allowlist is undecided
- **Severity:** Medium
- **Where:** Payment adapter
- **Finding:** Multiple TRC-20 assets are requested, but exact tokens and verification provider are unspecified.
- **Fix idea:** Use an explicit server-controlled allowlist and testnet fixtures; never infer support from arbitrary token contracts.
- **Status:** Open

## IMP-04 — Cross-origin authentication needs careful design
- **Severity:** High
- **Where:** GitHub Pages frontend and Render API
- **Finding:** The frontend and API are on separate origins; cookie domain, SameSite, Secure, CSRF, CORS, and custom-domain choices affect session security.
- **Fix idea:** Decide public domains before implementing auth; prefer same-site custom subdomains where practical and test browser cookie behavior end-to-end.
- **Status:** Open
