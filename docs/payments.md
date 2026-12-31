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

## Decisions required before fee invoices
The contract amount is currently denominated in a three-letter fiat currency code and stored in minor units. A TRC-20 fee payment is denominated in token atomic units. A conversion policy is therefore required before a fee invoice can be calculated:
- Keep contract amounts in fiat and convert each 3% fee to a supported stablecoin using an approved exchange-rate source at quote time; or
- Denominate contracts directly in the supported crypto asset and calculate fees in that asset.

Also finalize the token allowlist, quote expiry, fee rounding, minimum confirmation/finality policy, and whether both sides pay separate fee invoices after mutual contract completion.

## Next implementation
After those decisions are approved, T-07 can add the payment-intent creation path, server-side verification endpoint, idempotent `chain_transactions` persistence, fee-ledger updates, retry-safe confirmation handling, and testnet end-to-end coverage. Keep the token allowlist empty and live payments disabled until explicit approval.
