# Database schema and access control (T-03 through T-06)

## Scope
The versioned PostgreSQL migrations define marketplace tables, indexes, constraints, auth tables, and row-level security (RLS) policies:
- Migration `0001` creates 11 marketplace tables.
- Migration `0002` adds the private admin allowlist and hardens the trusted-service check, bringing the RLS-enabled application table count to 12.
- Migration `0003` creates the four Better Auth tables (`user`, `session`, `account`, `verification`) with UUID IDs and links `profiles.user_id` to `user.id`. Auth tables are intentionally not RLS-enabled; access is restricted to the separate auth database role.
- Migration `0004` enforces job/proposal lifecycle transitions, at most one accepted proposal per job, automatic rejection of competing proposals, job closure on acceptance, and private profile/job visibility between proposal parties.
- Migration `0005` adds immutable contract terms, one contract per job, freelancer acceptance, client cancellation while pending, mutual completion confirmation, and fixed-search-path SECURITY DEFINER lifecycle functions.
- Migration `0006` adds immutable post-completion fee quote snapshots, a disabled-by-default TRON Nile asset allowlist, payer acceptance, and the linked fee-ledger records.
- Migration `0007` adds content reports for profiles, jobs, and reviews.
- Migration `0008` adds owner-managed freelancer portfolio project summaries.
- Migration `0009` seeds the curated skill catalog. The existing profile-skill join table remains owner-managed through RLS; public discovery can filter by catalog slug. Items are public only when their freelancer profile is public; owners can create, edit, and delete up to 12 items. Project links must use HTTPS. Reporters can read only their own submissions; only users in the private admin allowlist can read the queue or moderate. Report targets are validated by a fixed-search-path trigger, active duplicate reports are constrained, and moderation updates are auditable.

This is a schema and authorization foundation, not a complete application security implementation. It does not create a hosted Neon project, configure production roles/grants, or run against any remote database. It does not implement payment verification, custody, or escrow.

## Validation
Pull-request CI starts an ephemeral PostgreSQL 17 service, applies all nine migrations, verifies RLS is enabled on all 16 application tables, provisions restricted non-owner roles, and runs:
- `apps/api/src/db/tests/rls.integration.sql` for row visibility, cross-user writes, column grants, admin/service privilege spoofing, job/proposal access, contract lifecycle functions, mutual completion, review constraints, fee quote acceptance, content-report isolation, admin moderation, portfolio item ownership and public visibility, profile-skill ownership and public visibility, and audit events;
- `apps/api/src/auth.integration.test.ts` for Better Auth sign-up/session, profile creation/update, private-profile party visibility, job publication/search, proposal submission/decision, contract creation/acceptance/completion, review submission, and sign-out using separate restricted auth and app database roles.

These tests cover core policy and endpoint paths, not every possible operation. Expand them as new tables and endpoints are introduced.

## Apply locally
Use a disposable local PostgreSQL database only:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0002_harden_trusted_context.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0003_better_auth.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0004_job_proposal_invariants.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0005_contract_lifecycle.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0006_fee_quotes.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/src/db/migrations/0007_content_reports.sql
```

For CI-style restricted-role tests, run `roles.setup.sql` first in a disposable database, then run `rls.integration.sql`. The setup script uses test-only credentials and must never be used for production.

Do not point these commands at production. Production migrations require a separately reviewed release plan and explicit owner approval.

## Identity and RLS contract
- The browser never connects directly to Postgres. All queries go through the API.
- Better Auth uses a dedicated `AUTH_DATABASE_URL` to access only its four auth tables. The API uses `DATABASE_URL` for marketplace queries. In production these must be separate restricted credentials; migrations use a separate owner role.
- After authenticating a request, the API must set transaction-local `app.user_id` to the verified auth subject before querying user-scoped rows. Never derive it from request input.
- Profile, job, proposal, and contract routes use a transaction-scoped helper that sets `app.user_id`, runs the query, and commits/rolls back before returning the connection to the pool.
- Job creation/submission, job status updates, and proposal decisions acquire a transaction-scoped PostgreSQL advisory lock keyed by job ID. This serializes competing API operations for the same job; database triggers and unique indexes remain the final invariant enforcement.
- `app_is_admin()` reads the private `app_admin_users` allowlist through a fixed-search-path SECURITY DEFINER function. The allowlist has RLS enabled and no end-user policies; manage it only through reviewed privileged operations.
- `app_is_service()` checks the effective PostgreSQL role name (`current_user = 'freelance_service'`). A custom setting such as `app.is_service=true` is not trusted.
- Content report creation is available to authenticated users only. The API derives the reporter profile from the authenticated transaction context; target IDs and reason codes are validated, and a database trigger confirms the target exists.
- Content report RLS permits reporters to read their own reports. Admin queue reads and moderation writes require `app_is_admin()`; the API records each moderation decision in `audit_events`. The runtime role cannot assign admins or bypass this policy.
- The API database role must not own application tables and must not have `BYPASSRLS`. Use a separate migration-owner role.
- Runtime grants are column-limited. Profiles cannot change owner or account kind; jobs cannot change owner; proposals cannot change owner/content or set status on insert. Proposal/job state changes are validated again by database triggers.
- Contract writes are not granted directly to the runtime role. Fixed-search-path SECURITY DEFINER functions create/accept/cancel/complete contracts after checking `app_current_profile_id()`; execution is revoked from PUBLIC and granted only to the runtime role during role provisioning.
- Runtime role has SELECT on contracts and SELECT/INSERT on reviews. RLS exposes contracts only to parties and allows review insertion only by a contract party after completion.
- Contract terms and party IDs are immutable. A contract begins pending, only the freelancer can activate it, only the client can cancel it while pending, and both parties must confirm completion before status becomes completed.
- Private profiles are visible to the other party after a proposal or contract relationship exists. A freelancer can continue viewing a job they applied to after it is filled or paused.
- Use transaction-local identity settings (`SET LOCAL` or `set_config(..., true)`) inside a transaction; do not leak one request's identity through a pooled connection.
- RLS is defense in depth, not a substitute for API authorization, input validation, or field-level update allowlists.

## Policy and mutation cautions
- RLS policies constrain which rows can be read or changed; they do not restrict which columns an authorized API handler may update. Use column-level database grants in addition to strict API schemas.
- API handlers must use strict request schemas and explicit mutable-field allowlists. Never accept client-controlled ownership IDs, role/kind changes, privileged statuses, fee amounts, payment status, chain-verification results, or audit metadata as ordinary updates.
- Contract lifecycle functions are the only normal runtime write path for contracts. Reviews are append-only and unique per contract/reviewer.
- Review security-definer functions, their search paths, ownership, EXECUTE grants, and trigger ownership before production use.
- The migrations do not provision production database roles or grants. Create and test those separately; do not assume a generic database login is safely restricted merely because RLS is enabled.

## Important invariants
- One proposal per freelancer per job and at most one accepted proposal per job.
- Proposal acceptance rejects other open proposals and marks the job filled; it does not create a contract.
- One contract per job and per accepted proposal. Contract amount/currency are copied from the accepted proposal and immutable.
- Contract completion requires both the client and freelancer to confirm. A single confirmation leaves the contract active.
- One review per party per completed contract; ratings are 1–5 and reviewee is always the counterparty.
- Fee ledger has one row per contract side; initial rate is 300 basis points (3%). Fee base and rounding are intentionally not calculated by the migration.
- Chain observations are idempotent on network + transaction hash + event index.
- Token allowlisting, confirmation thresholds, wallet configuration, and live payment acceptance are not implemented here.

## Next
T-07 payment settlement still needs a reviewed exchange-rate source, approved token allowlist, fee base/rounding/expiry policy, and a Nile-only payment-intent and idempotent chain-event settlement path. Keep live payments disabled. Never trust a transaction hash supplied by the browser. Payment fees must remain separate from contract completion until the legal and operating model is approved.
