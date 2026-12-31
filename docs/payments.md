# Crypto payments and TRON verification

## Current state (T-07)
PR #9 merged a standalone, read-only TRON Nile verifier library. It is not yet mounted as a payment API and does not create payment intents or write chain transactions. The current T-07 increment adds post-completion fee quotes and payer acceptance; accepted quotes create fiat-denominated ledger entries marked due, but no entry is marked paid.

The verifier:
- Uses the Nile endpoint `https://nile.trongrid.io/walletsolidity/gettransactioninfobyid` only.
- Requires a solidified receipt, checks the receipt's smart-contract execution result, and rejects failed transactions.
- Parses the standard TRC-20 `Transfer(address,address,uint256)` event.
- Matches the exact allowlisted token contract, destination address, and atomic amount.
- Returns the event index for idempotent persistence in a later T-07 increment.
- Validates TRON Base58Check addresses. An empty server-controlled token allowlist means no token is accepted.

## Safety rules
- Never trust a transaction hash submitted by a browser. Fetch and verify the receipt independently on the server.
- Never accept an arbitrary token contract. Only an explicit server allowlist is valid.
- Do not mark a payment intent or fee ledger as paid until the solidified receipt and exact transfer event have been verified and the event has been recorded idempotently.
- Unique identity for a transfer event is network + network environment + transaction hash + event index.
- Never store private keys or seed phrases. The platform only receives its own service-fee payments; it must not custody customer contract funds.
- The verifier is Nile-only and read-only. No mainnet endpoint, payment-intent creation, settlement, or live-payment flag is implemented.

## Selected fee denomination policy
- Contract amounts stay in their agreed fiat currency (for example EUR or USD), stored in minor units. Contracts will not become crypto-denominated.
- The platform fee is 3% for the client and 3% for the freelancer on a successfully completed contract.
- A fee quote is created only after both parties have independently confirmed contract completion. The exchange rate is captured and locked into that quote at creation; acceptance must occur before quote expiry.
- Each side's fee is calculated in the contract's fiat currency first, then converted to an approved stablecoin using the quote-time exchange rate.
- The quote should itemize contract amount, fee base, fee rate, fiat fee, selected stablecoin, exchange rate and direction, token amount, rounding policies, rate observation time, and expiry.
- Rate source, token allowlist, fee base, rounding conventions, quote lifetime, and payment deadline remain explicit policy inputs. No defaults are inferred by the quote builder.

## Exact fee math and quote domain
`apps/api/src/fee-math.ts` provides integer-only fee calculation and exact rational conversion. Both operations require explicit rounding (`down`, `up`, or `half_up`).

`apps/api/src/fee-quotes.ts` builds an itemized quote from explicit inputs:
- Contract and quote IDs, payer side, contract amount, fee base, currency, fiat decimals, fee rate, and fiat rounding.
- Server-supplied token metadata and an exchange rate represented as a positive rational (token major units per fiat major unit), including source identifier and observation timestamp.
- Quote creation and expiry timestamps plus an explicit token-atomic rounding mode.
- Output includes both fiat minor-unit and token atomic-unit amounts and preserves the inputs needed to explain the quote.

The quote builder is a pure domain function. It does not fetch rates, decide the fee base or token, persist quotes, create invoices/payment intents, or accept payments. It rejects malformed IDs/amounts, a fee base larger than the contract amount, malformed currencies/token metadata, invalid timestamps, future-dated rates, and non-positive quote windows. The caller must pass a token selected from a server-controlled allowlist; no allowlist entries are configured by this work.

## Persisted quote and acceptance lifecycle
Migration `0006_fee_quotes.sql` adds an initially empty `fee_asset_allowlist` (TRON Nile only for this milestone) and an immutable quote snapshot containing the contract's fiat terms, explicit fee base/rate/rounding, selected token metadata, rational exchange rate and source timestamp, token atomic amount, quote time, and expiry. It only permits one active quote per contract side; an expired offer can be replaced, but an accepted quote cannot.

- The service-only `app_create_fee_quote` function rejects contracts that are not completed, derives the payer profile and fiat contract amount/currency from the contract row, checks the exact token symbol/contract/decimals against the enabled TRON Nile allowlist, and persists the server-supplied calculation snapshot. It uses the database clock for quote time and validates the expiry window.
- The allowlist is empty in application migrations; the disposable CI database seeds a fake token solely to test the allowlist path. No production token is approved or enabled.
- The authenticated payer can read only their own quotes through `GET /api/contracts/:id/fee-quotes` and accept one through `POST /api/contracts/:id/fee-quotes/:quoteId/accept`.
- `app_accept_fee_quote` verifies the payer, completed contract, and unexpired offer. Acceptance is idempotent and creates a linked fiat-denominated `fee_ledger` row with status `due`.
- Quote creation still requires a trusted service-role connection, a configured rate source, and an explicitly enabled token allowlist entry. No production provider or token is configured by this increment. The API does not expose a public quote-creation endpoint.
- Quote acceptance does not create a crypto payment intent, verify a chain transfer, or mark the fee paid. Those are later T-07 steps.

## Remaining decisions before fee invoices
- Define the fee base precisely; quote timing is now selected: only after mutual completion, with the exchange rate locked at quote creation.
- Select a trustworthy exchange-rate source and define rate direction, timestamp freshness, spread, and provider-unavailable behavior.
- Select the stablecoin allowlist and exact TRC-20 contracts/decimals per environment.
- Approve fiat fee rounding, token atomic-unit rounding, minimum fee handling, and quote expiry.
- Define payment deadline, retry/underpayment/overpayment handling, and minimum finality/confirmation policy.
- Confirm whether the platform fee is paid as two separate invoices (one per party); this remains a design assumption, not a finalized operational rule.

## Next implementation
Next add the approved exchange-rate provider and server-controlled token allowlist, then create testnet payment intents from accepted quotes, record verified chain events idempotently, and settle the fee ledger only after solidified receipt verification. Keep the token allowlist empty and live payments disabled until explicit approval.
