# Database schema and access control (T-03)

## Scope
The initial versioned PostgreSQL migration defines profiles, skills, jobs, proposals, contracts, payment intents, observed chain transactions, the per-side fee ledger, reviews, and audit events. It enables row-level security (RLS) on all 11 application tables and adds initial constraints, indexes, and policies.

This is a schema foundation, not a complete authorization implementation. It does not create a hosted Neon project, configure production roles/grants, or run against any remote database. It does not implement payment verification, custody, or escrow.

## Validation
Pull-request CI starts an ephemeral PostgreSQL 17 service, applies the migration, and asserts that all 11 application tables have RLS enabled. Vitest also checks selected migration invariants. These checks prove that the migration parses/applies in the CI database; they do not yet constitute behavioral proof of every RLS policy.

Before authenticated database operations are exposed, add behavioral integration tests using a restricted, non-owner role without `BYPASSRLS`. Test cross-user isolation, client/freelancer role gates, service-only writes, admin access, and request-context reset on pooled connections.

## Apply locally
Use a disposable local PostgreSQL database only:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0001_initial_schema.sql
```

Do not point this command at production. Production migrations require a separately reviewed release plan and explicit owner approval.

## Identity and RLS contract
- The browser never connects directly to Postgres. All database access goes through the API.
- After authenticating a request, the API must set transaction-local `app.user_id` to the verified auth subject before querying user-scoped rows.
- Trusted internal workflows may set transaction-local `app.is_service=true` only inside server-controlled code paths. Never accept these settings from request input or expose a general-purpose endpoint that can set them.
- Admin-only paths may set transaction-local `app.is_admin=true` only after server-side role verification.
- The API database role must not own the tables and must not have `BYPASSRLS`. Use a separate migration-owner role.
- Use transaction-local settings (`SET LOCAL` or `set_config(..., true)`) inside a transaction; do not leak one request's identity through a pooled connection.
- Ensure all application queries execute within the transaction that sets the request context. Clear/reset context safely on transaction completion.
- RLS is defense in depth, not a substitute for API authorization, input validation, or field-level update allowlists.

## Policy and mutation cautions
- RLS policies constrain which rows can be read or changed; they do not restrict which columns an authorized API handler may update.
- API handlers must use strict request schemas and explicit mutable-field allowlists. Never accept client-controlled ownership IDs, role/kind changes, privileged statuses, fee amounts, payment status, chain-verification results, or audit metadata as ordinary profile/job/proposal updates.
- Contract, payment-intent, chain-transaction, and fee-ledger writes must remain inside dedicated trusted service operations.
- Review security-definer functions, their search paths, ownership, and EXECUTE grants before production use.
- The migration currently defines policies but does not establish a production role/grant model. Do not assume a generic database login is safely restricted merely because RLS is enabled.

## Important invariants
- One proposal per freelancer per job and one contract per accepted proposal.
- Contract parties must be different profiles.
- Reviews are one per reviewer per completed contract and ratings are 1–5.
- Fee ledger has one row per contract side; initial rate is 300 basis points (3%). Fee base and rounding are intentionally not calculated by this migration.
- Chain observations are idempotent on network + transaction hash + event index.
- Token allowlisting, confirmation thresholds, wallet configuration, and live payment acceptance are not implemented here.

## Next
T-04 must define the Better Auth identity mapping and session-to-`app.user_id` adapter, with transaction-scoped context and restricted database-role tests, before exposing user-scoped database operations. T-07 must add a reviewed transaction verifier and explicit token allowlist; never trust a transaction hash supplied by the browser.
