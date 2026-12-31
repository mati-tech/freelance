# Contracts and reviews (T-06)

## Lifecycle
1. A client creates a contract from a proposal that they previously accepted. The agreed amount and currency are copied from that proposal and cannot be changed.
2. The contract starts as `pending`. The selected freelancer must accept it before work can begin; acceptance changes it to `active` and records `started_at`.
3. The client may cancel a pending contract before the freelancer accepts it. Active contracts cannot be cancelled through this MVP flow.
4. Either party may confirm completion once. The contract remains active after the first confirmation and becomes `completed` only after both the client and freelancer have confirmed.
5. After completion, each party may publish one review of the other party for that contract. Reviews are public, ratings are 1–5, and comments are optional (up to 2,000 characters).

Contract completion is a workflow record only. It does not release funds, trigger a fee payment, or create escrow. Disputes, refunds, and payment settlement are deferred.

## API routes
| Method | Route | Access |
|---|---|---|
| GET | `/api/contracts/mine` | Authenticated contract party |
| GET | `/api/contracts/:id` | Contract parties only |
| POST | `/api/contracts` | Owning client; body contains accepted `proposalId` |
| POST | `/api/contracts/:id/accept` | Selected freelancer |
| POST | `/api/contracts/:id/cancel` | Client; pending contracts only |
| POST | `/api/contracts/:id/complete` | Either party; active contracts only |
| POST | `/api/contracts/:id/reviews` | Either party; completed contracts only |
| GET | `/api/contracts/:id/reviews` | Public |
| GET | `/api/profiles/:id/reviews` | Public |

## Database safeguards
- Migration `0005_contract_lifecycle.sql` adds client/freelancer completion timestamps, one-contract-per-job uniqueness, and consistency constraints.
- Fixed-search-path SECURITY DEFINER functions implement contract creation, freelancer acceptance, client cancellation, and mutual completion. They verify the transaction-local authenticated profile.
- Function EXECUTE is revoked from PUBLIC and granted only to the runtime role during role provisioning.
- The runtime role can read contracts but has no direct contract INSERT/UPDATE. The functions are the normal write path.
- A trigger enforces immutable terms, parties, and allowed transitions even when a privileged role performs DML.
- Reviews are append-only, unique per contract/reviewer, and inserted only when the authenticated reviewer is a party to a completed contract and the reviewee is the counterparty.

## Frontend
- `/my-contracts/`: list contracts, accept/cancel pending agreements, confirm completion, and publish reviews.
- `/my-jobs/`: create a contract from an accepted proposal and open the contract workspace.
- `/my-proposals/`: freelancer proposal history; accepted proposals lead to the contract workspace.
- `/profile/`: displays public reviews received on the profile.

## Deferred
No dispute handling, refunds, escrow, payment release, service-fee invoices, crypto verification, messaging, or attachments are implemented here. Those belong to separately reviewed milestones.
