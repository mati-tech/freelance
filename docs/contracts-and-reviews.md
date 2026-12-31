# Contracts and reputation (T-06)

## Lifecycle
1. A client creates a contract only from a proposal already accepted for their job. The database copies the proposal's amount and currency; the browser cannot change the agreed terms.
2. The contract starts as pending. Only the freelancer can accept it, which moves it to active.
3. The client and freelancer each confirm completion. The first confirmation leaves the contract active; the second completes it.
4. After completion, each party may submit one 1–5 star review of the other party with an optional comment up to 2,000 characters.

## API
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/contracts/mine` | List contracts for the signed-in party |
| POST | `/api/contracts/from-proposal/:proposalId` | Client creates contract from accepted proposal |
| POST | `/api/contracts/:id/accept` | Freelancer accepts pending contract |
| POST | `/api/contracts/:id/confirm-completion` | Either party confirms completion |
| POST | `/api/contracts/:id/reviews` | Submit one post-completion review |

All endpoints require a Better Auth session. The database functions re-check the authenticated party and contract state. Duplicate contract/review attempts return HTTP 409.

## Scope and safety
T-06 does not implement crypto payments, fee invoices, chain verification, escrow, customer-fund custody, cancellation adjudication, or dispute resolution. Payment and fee collection remain a separate T-07 task and live payments stay disabled.
