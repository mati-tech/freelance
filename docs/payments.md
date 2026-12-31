# Crypto payments and TRON verification

## Current state (T-07)
PR #9 merged a standalone, read-only TRON Nile verifier library as the first T-07 increment. It is not yet mounted as a payment API and does not create payment intents, write chain transactions, update the fee ledger, or accept live payments.

The verifier:
- Uses the Nile endpoint `https://nile.trongrid.io/walletsolidity/gettransactioninfobyid` only.
- Requires a solidified receipt, checks the receipt's smart-contract execution result, and rejects failed transactions.
- Parses the standard TRC-20 `Transfer(address,address,uint256)` event.
- Matches the exact allowlisted token contract, destination address, and atomic amount.
- Returns the event index for idempotent persistence in the next T-07 increment.
- Validates TRON Base58Check addresses and supports a server-controlled token allowlist. An empty allowlist means no token is accepted.

The solidified receipt endpoint is used because it returns only transactions in solidified blocks. TRON documentation distinguishes the transaction body from its execution receipt and requires checking the top-level result and `receipt.result` for smart-contract calls. See [GetTransactionInfoById](https://developers.tron.network/reference/gettransactioninfobyid), [solidified GetTransactionInfoById](https://developers.tron.network/reference/gettransactioninfobyid-1), and [TRON event logs](https://developers.tron.network/docs/event).

## Safety rules
- Never trust a transaction hash submitted by a browser. Fetch and verify the receipt independently on the server.
- Never accept an arbitrary token contract. Only an explicit server allowlist is valid.
- Do not mark a payment intent or fee ledger as paid until the solidified receipt and exact transfer event have been verified and the event has been recorded idempotently.
- Unique identity for a transfer event is network + network environment + transaction hash + event index.
- Never store private keys or seed phrases. The platform only receives its own service-fee payments; it must not custody customer contract funds.
- The verifier in this branch is Nile-only and read-only. No mainnet endpoint, payment-intent creation, settlement, or live-payment flag is implemented.

## Selected fee denomination policy
The owner selected fiat-denominated contracts with stablecoin-denominated platform fee payments:
- Contract amounts stay in their agreed fiat currency (for example EUR or USD), stored in minor units. Contracts will not become crypto-denominated.
- The platform fee remains 3% for the client and 3% for the freelancer on a successfully completed contract.
- Each side's fee is calculated in the contract's fiat currency first, then converted to an approved stablecoin when that side's fee quote/invoice is created.
- The fee quote must show the fiat contract amount, fee rate, fiat fee amount, selected stablecoin, exchange rate, token amount, and expiry before the payer accepts it.
- This decision does not select a rate provider, stablecoin contract, rounding convention, quote lifetime, or payment deadline. Those remain explicit implementation gates.

## Exact fee-math foundation
The API now has pure integer-arithmetic helpers in `apps/api/src/fee-math.ts`:
- `calculateFeeMinor` computes a basis-point fee from an explicitly supplied fiat fee base, without JavaScript floating-point arithmetic.
- `convertFiatMinorToTokenAtomic` converts fiat minor units using an exact rational exchange rate (token major units per fiat major unit) and token/fiat decimal scales.
- Both operations require an explicit rounding mode (`down`, `up`, or `half_up`); neither chooses a default. Invalid amounts, rates, and decimal scales are rejected.
- Unit tests cover exact calculations, large integer amounts, rational conversion, rounding modes, and invalid inputs.

These are calculation primitives only: they do not choose the fee base, a rate source, a stablecoin, a quote expiry, or a payment schedule. They do not create invoices, payment intents, or ledger entries.

## Remaining decisions before fee invoices
- Define the fee base precisely and confirm whether the quote is created after mutual contract completion or at another agreed point in the lifecycle.
- Select a trustworthy exchange-rate source and define the rate direction, timestamp, spread (if any), and behavior when the source is unavailable.
- Select the stablecoin allowlist and exact TRC-20 contracts/decimals per environment.
- Define fiat fee rounding, token atomic-unit rounding, minimum fee handling, and quote expiry.
- Define payment deadline, retry/underpayment/overpayment handling, and minimum finality/confirmation policy.
- Decide whether the platform fee is paid as two separate invoices (one per party); this is the current design assumption, not yet a finalized operational rule.

## Next implementation
Build the fiat fee quote model on top of the exact arithmetic primitives without embedding an unapproved exchange-rate provider or token contract. Once the remaining policy inputs are approved, T-07 can add payment-intent creation, server-side verification, idempotent `chain_transactions` persistence, fee-ledger updates, retry-safe confirmation handling, and testnet end-to-end coverage. Keep the token allowlist empty and live payments disabled until explicit approval.
