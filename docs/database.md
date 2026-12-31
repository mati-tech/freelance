# Database schema and access control (T-03)

## Scope
The initial versioned PostgreSQL migration defines profiles, skills, jobs, proposals, contracts, payment intents, observed chain transactions, the per-side fee ledger, reviews, and audit events. It does not create a hosted Neon project or run against any remote database.

## Validation
Pull-request CI starts an ephemeral PostgreSQL 17 service, applies the migration, and asserts that all 11 application tables have row-level security enabled. This is a throwaway CI database; it is not a Neon or production migration.

## Apply locally
Use a disposable local PostgreSQL database only:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0001_initial_schema.sql
```

Do not point this command at production. Production migrations require a separately reviewed release plan and explicit owner approval.

## Identity and RLS contract
- The browser never connects directly to Postgres. All database access goes through the Render API.
- After authenticating a request, the API must set transaction-local `app.user_id` to the verified auth subject before querying user-scoped rows.
- Trusted internal workflows may set transaction-local `app.is_service=true` only inside server-controlled code paths. Never accept these settings from request input.
- Admin-only paths may set `app.is_admin=true` only after server-side role verification.
- The API database role must not own the tables and must not have `BYPASSRLS`. Use a separate migration-owner role.
- Use transaction-local settings (`SET LOCAL` or `set_config(..., true)`) inside a transaction; do not leak one request's identity through a pooled connection.
- Payment intents, chain observations, fee ledger and contract writes are service-only under RLS. End users receive read access only to their own relevant payment/fee records.
- RLS is defense in depth, not a substitute for API authorization or input validation.

## Important invariants
- One proposal per freelancer per job and one contract per accepted proposal.
- Contract parties must be different profiles.
- Reviews are one per reviewer per completed contract and ratings are 1–5.
- Fee ledger has one row per contract side; initial rate is 300 basis points (3%). Fee base and rounding are intentionally not calculated by this migration.
- Chain observations are idempotent on network + transaction hash + event index.
- Token allowlisting, confirmation thresholds, wallet configuration and live payment acceptance are not implemented here.

## Next
T-04 must define the Better Auth identity mapping and session-to-`app.user_id` adapter before exposing user-scoped database operations. T-07 must add a reviewed transaction verifier and explicit allowlist; never trust a transaction hash supplied by the browser.
