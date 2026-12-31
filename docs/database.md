# Database schema and access control (T-03 / T-04)

## Scope
The versioned PostgreSQL migrations define the marketplace tables, indexes, constraints, authentication tables, and initial row-level security (RLS) policies:
- Migration `0001` creates 11 marketplace tables.
- Migration `0002` adds the private admin allowlist and hardens the trusted-service check, bringing the RLS-enabled application table count to 12.
- Migration `0003` creates the four Better Auth tables (`user`, `session`, `account`, `verification`) with UUID IDs and links `profiles.user_id` to `user.id`. Auth tables are intentionally not RLS-enabled; access is restricted to the separate auth database role.

This is a schema and authorization foundation, not a complete application security implementation. It does not create a hosted Neon project, configure production roles/grants, or run against any remote database. It does not implement payment verification, custody, or escrow.

## Validation
Pull-request CI starts an ephemeral PostgreSQL 17 service, applies all three migrations, verifies RLS is enabled on all 12 marketplace/admin tables, provisions restricted non-owner roles, and runs:
- `apps/api/src/db/tests/rls.integration.sql` for row visibility, cross-user writes, admin/service privilege spoofing, and role separation;
- `apps/api/src/auth.integration.test.ts` for Better Auth sign-up/session, profile creation/update, field tampering rejection, and sign-out using separate restricted auth and app database roles.

These tests cover core policy and endpoint paths, not every possible operation. Expand them as new tables and endpoints are introduced.

## Apply locally
Use a disposable local PostgreSQL database only:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0002_harden_trusted_context.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0003_better_auth.sql
```

For CI-style restricted-role tests, run `roles.setup.sql` first in a disposable database, then run `rls.integration.sql`. The setup script uses test-only credentials and must never be used for production.

Do not point these commands at production. Production migrations require a separately reviewed release plan and explicit owner approval.

## Identity and RLS contract
- The browser never connects directly to Postgres. All queries go through the API.
- Better Auth uses `AUTH_DATABASE_URL` to access only its four auth tables. The API uses `DATABASE_URL` for marketplace queries. In production these must be separate restricted credentials; migrations use a separate owner role.
- After authenticating a request, the API must set transaction-local `app.user_id` to the verified auth subject before querying user-scoped rows. Never derive it from request input.
- Profile routes use a transaction-scoped helper that sets `app.user_id`, runs the query, and commits/rolls back before returning the connection to the pool.
- `app_is_admin()` reads the private `app_admin_users` allowlist through a fixed-search-path SECURITY DEFINER function. The allowlist has RLS enabled and no end-user policies; manage it only through reviewed privileged operations.
- `app_is_service()` checks the effective PostgreSQL role name (`current_user = 'freelance_service'`). A custom setting such as `app.is_service=true` is not trusted.
- In production, use a dedicated service login role that is permitted to assume `freelance_service`, or use the `freelance_service` role as the login itself. If using a separate login role, execute `SET LOCAL ROLE freelance_service` only inside narrow server-controlled service transactions. Keep all service credentials server-side; the normal runtime role must not be a member of the service role.
- The API database role must not own application tables and must not have `BYPASSRLS`. Use a separate migration-owner role.
- Use transaction-local identity settings (`SET LOCAL` or `set_config(..., true)`) inside a transaction; do not leak one request's identity through a pooled connection.
- Ensure all application queries execute within the transaction that sets the request context. Clear/reset context safely on transaction completion.
- RLS is defense in depth, not a substitute for API authorization, input validation, or field-level update allowlists.

## Policy and mutation cautions
- RLS policies constrain which rows can be read or changed; they do not restrict which columns an authorized API handler may update.
- API handlers must use strict request schemas and explicit mutable-field allowlists. Never accept client-controlled ownership IDs, role/kind changes, privileged statuses, fee amounts, payment status, chain-verification results, or audit metadata as ordinary profile/job/proposal updates.
- Contract, payment-intent, chain-transaction, and fee-ledger writes must remain inside dedicated trusted service operations.
- Review security-definer functions, their search paths, ownership, and EXECUTE grants before production use.
- The migrations do not provision production database roles or grants. Create and test those separately; do not assume a generic database login is safely restricted merely because RLS is enabled.

## Important invariants
- One proposal per freelancer per job and one contract per accepted proposal.
- Contract parties must be different profiles.
- Reviews are one per reviewer per completed contract and ratings are 1–5.
- Fee ledger has one row per contract side; initial rate is 300 basis points (3%). Fee base and rounding are intentionally not calculated by the migration.
- Chain observations are idempotent on network + transaction hash + event index.
- Token allowlisting, confirmation thresholds, wallet configuration, and live payment acceptance are not implemented here.

## Next
T-05 must add job and proposal endpoints with strict request schemas, party authorization, and expanded RLS behavior tests. T-07 must add a reviewed transaction verifier and explicit token allowlist; never trust a transaction hash supplied by the browser.
