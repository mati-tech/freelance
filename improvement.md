# Open improvements and risks

## IMP-01 — Crypto payments require a reviewed operating model
- **Severity:** High
- **Where:** Payment architecture and launch process
- **Finding:** Asset allowlisting, payment provider, fee basis/rounding, confirmation policy, custody/escrow responsibilities, refunds, disputes, and applicable legal/compliance obligations are not yet settled.
- **Fix idea:** Keep payment verification testnet-only and non-custodial; obtain specialist legal/compliance review and owner approval before enabling live payments.
- **Status:** Open

## IMP-02 — Fee policy needs explicit acceptance semantics
- **Severity:** Medium
- **Where:** Contract acceptance and payment UI
- **Finding:** The initial direction is 3% charged to each side, but the precise fee base, currency, rounding, payer flow, and whether fees are paid separately or deducted from proceeds are not finalized.
- **Fix idea:** Present an itemized quote to each party and obtain explicit acceptance before contract activation.
- **Status:** Open

## IMP-03 — Initial network is TRON; supported assets are undecided
- **Severity:** Medium
- **Where:** Payment adapter
- **Finding:** Multiple cryptocurrencies on TRON have been requested, but the exact TRC-20 tokens and payment verification provider are not specified.
- **Fix idea:** Use an explicit server-controlled token allowlist and testnet fixtures; do not infer support from arbitrary token contracts.
- **Status:** Open
