# Changelog

Notable user-facing changes are recorded here as work is merged. Current pull-request changes stay under Unreleased until merge.

## Unreleased — T-06 contracts and reputation
- Add contract creation from accepted proposals using the proposal's agreed amount and currency.
- Require freelancer acceptance before a contract becomes active.
- Require both parties to confirm completion before a contract becomes completed.
- Allow each party one 1–5 star review after completion.
- Add a contracts workspace and API integration coverage.
- No payment verification, custody, or escrow is included.

## Previously merged
- **T-01:** Repository foundation and CI.
- **T-02 (PR #2):** Static frontend and Hono API scaffold.
- **T-03 (PR #3):** PostgreSQL marketplace schema and RLS.
- **T-03a (PR #4):** Trusted database context hardening and RLS tests.
- **T-04 (PR #5):** Better Auth and protected profiles.
- **T-05 (PR #6):** Jobs, proposals, and database-enforced acceptance lifecycle.
