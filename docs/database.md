# Database schema and access control (T-03 through T-06)

## Migration history
- `0001_initial_schema.sql`: 11 marketplace tables, constraints, indexes, and initial RLS.
- `0002_harden_trusted_context.sql`: protected admin allowlist and trusted service-role identity; 12 RLS-enabled marketplace/admin tables.
- `0003_better_auth.sql`: UUID Better Auth tables and profile-user foreign key.
- `0004_job_proposal_invariants.sql`: proposal/job lifecycle triggers, single accepted proposal per job, and visibility for proposal parties.
- `0005_contracts_reviews.sql`: contract acceptance and mutual completion timestamps, safe SECURITY DEFINER functions, and one-review-per-party enforcement through the existing unique constraint.

## Contract lifecycle
1. The client can create a contract only from a proposal already marked accepted and owned by that client. The database copies the agreed amount and currency from the accepted proposal; clients cannot submit altered contract terms through this endpoint.
2. The new contract is `pending`. Only the freelancer can accept it; acceptance records `freelancer_accepted_at` and `started_at`, moving it to `active`.
3. Either party can confirm completion once. The contract remains active after the first confirmation and becomes completed only after both client and freelancer confirmations are recorded.
4. Only after completion can either party submit one 1–5 star review of the other party. A unique constraint prevents duplicate reviews by the same reviewer on the same contract.

The API calls narrow SECURITY DEFINER functions that verify the authenticated profile from transaction-local `app.user_id`. The functions have a fixed search path and EXECUTE is revoked from PUBLIC; the restricted runtime role receives explicit EXECUTE grants in the role setup. Contract and review writes do not grant the ordinary runtime role direct table INSERT/UPDATE privileges. Production role provisioning must reproduce these grants after review.

## RLS and validation
The API reads contracts only for their client/freelancer parties. Reviews are public-readable under the initial schema; creation is performed by the database function, which verifies completion and party identity. Pull-request CI applies migrations 0001–0005 to disposable PostgreSQL 17, provisions separate app/auth/service roles, and runs marketplace integration tests.

## Local disposable database
Apply migrations in numeric order:
```bash
for migration in apps/api/src/db/migrations/000*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/tests/roles.setup.sql
```
Never run this against a hosted or production database without a separately approved migration plan. No production migration is part of this task.

## Security notes
- Browser clients never connect to Postgres directly.
- The API sets `app.user_id` only after Better Auth session verification and only transaction-locally.
- The runtime role must be non-owner, non-superuser, without BYPASSRLS, and must not inherit the trusted service role.
- SECURITY DEFINER functions must be reviewed as privileged API surfaces. They use a fixed search path and derive party identity from `app_current_profile_id()`, never from request-supplied profile IDs.
- The marketplace still does not custody customer contract funds or implement payment processing/escrow.
