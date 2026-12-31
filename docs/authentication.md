# Authentication and profiles (T-04)

## Implementation
- Better Auth runs inside the Hono API at `/api/auth/*`; the static frontend never handles password hashing or session signing.
- Email/password sign-up, sign-in, session lookup, and sign-out are exposed through Better Auth.
- Auth user, session, account, and verification records live in the Better Auth tables created by migration `0003_better_auth.sql`.
- Better Auth IDs are UUIDs (`advanced.database.generateId: "uuid"`) to match `profiles.user_id`; PostgreSQL generates them with `gen_random_uuid()` defaults.
- Profile routes are protected by the Better Auth session and use transaction-local `app.user_id` for every profile query.
- Profile creation allows only `kind` and `displayName`. Profile updates use an explicit allowlist; profile role/kind, ownership, and privileged state cannot be changed through the update endpoint.
- Hourly rate and currency must be set or cleared together.

## API routes
| Method | Path | Purpose |
|---|---|---|
| GET / POST | `/api/auth/*` | Better Auth handlers |
| GET | `/api/profiles/me` | Read the signed-in user's profile |
| POST | `/api/profiles` | Create the user's initial profile |
| PATCH | `/api/profiles/me` | Update allowlisted profile fields |

Unauthenticated profile requests return 401. A signed-in user without a profile receives 404 from the profile read route and can create one with POST.

## Environment
See `.env.example`, `apps/api/.env.example`, and `apps/web/.env.example`.
- `DATABASE_URL`: normal application runtime role; non-owner, no `BYPASSRLS`, and no membership in the trusted service role.
- `AUTH_DATABASE_URL`: Better Auth role with DML access only to `"user"`, `"session"`, `"account"`, and `"verification"`. In local development it may point to the same disposable database connection. Production requires a separate credential/role.
- `DATABASE_URL` and `AUTH_DATABASE_URL` must be non-owner, non-superuser roles in production. Apply migrations with a separate migration owner. Grant the auth role access only to the four Better Auth tables; grant the app runtime role only the marketplace tables it needs. Never grant the normal runtime role membership in `freelance_service`.
- `BETTER_AUTH_SECRET`: backend-only secret of at least 32 characters. Never put it in a `NEXT_PUBLIC_*` variable or commit it.
- `BETTER_AUTH_URL`: API origin, e.g. `http://localhost:4000`.
- `FRONTEND_ORIGINS`: exact comma-separated frontend origins accepted by both CORS and Better Auth.
- `PUBLIC_SITE_DOMAIN`: required in production. The API and frontend must use HTTPS origins on this same custom site domain.
- `NEXT_PUBLIC_API_BASE_URL`: public API origin compiled into the static frontend at build time.

## Local setup
1. Start a disposable PostgreSQL 17 database.
2. Apply migrations `0001_initial_schema.sql` through `0004_job_proposal_invariants.sql` using a migration-owner connection. Migration `0004` adds job/proposal lifecycle and visibility invariants; see [database.md](database.md).
3. Copy `apps/api/.env.example` to `apps/api/.env`, set a random `BETTER_AUTH_SECRET` of at least 32 characters, and set `DATABASE_URL` to the local database.
4. In the disposable database, run `apps/api/src/db/tests/roles.setup.sql` to create the restricted runtime/auth/service test roles and grants.
5. Copy `apps/web/.env.example` to `apps/web/.env.local`.
6. Run `npm run dev:api` and `npm run dev` from the repository root.

## Cookie and domain requirements
Local development uses `http://localhost:3000` for the frontend and `http://localhost:4000` for the API. Browser requests include credentials.

Production authentication is deliberately rejected unless:
1. `DATABASE_URL` and `AUTH_DATABASE_URL` are separate connections;
2. `PUBLIC_SITE_DOMAIN` is set;
3. `BETTER_AUTH_URL` and every frontend origin use HTTPS subdomains of that same domain.

The default GitHub Pages hostname and a default Render hostname are different sites. They are not an acceptable production cookie topology. Choose custom domains such as `app.example.com` and `api.example.com` before production auth is enabled. Even after the domain checks pass, the API currently refuses to start auth in production until email verification and password-recovery delivery are implemented. No DNS or deployment changes are made by this task.

## Current limitations / launch gates
- Email verification is not configured because no email delivery provider has been selected or connected. Email/password registration is currently a development/staging capability; do not open public production registration until verification email delivery, resend, and password-reset flows are implemented and tested.
- No OAuth/social providers are configured.
- The production database roles and grants are documented but not provisioned. Do not use a database owner or superuser as the application connection.
- No hosted database, Render service, secrets, or production domains have been provisioned.
- Live payments remain disabled. This authentication work does not introduce custody or escrow.

## Validation
CI applies migrations `0001`–`0004` to ephemeral PostgreSQL for the current application, runs restricted-role RLS tests, Vitest, TypeScript checks, lint, and static build/export. The auth and profile routes return 503 when database configuration is absent.
