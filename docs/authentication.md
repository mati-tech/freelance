# Authentication and profiles (T-04)

## Implementation
- Better Auth runs inside the Hono API at `/api/auth/*`; the static frontend never handles password hashing or session signing.
- Email/password sign-up, sign-in, session lookup, and sign-out are exposed through Better Auth.
- Auth user, session, account, and verification records live in migration `0003_better_auth.sql`.
- Better Auth IDs are UUIDs to match `profiles.user_id`.
- Profile routes are protected by Better Auth and use transaction-local `app.user_id` for every profile query.
- Profile creation allows only `kind` and `displayName`; updates use explicit field allowlists.

## Routes
| Method | Path | Purpose |
|---|---|---|
| GET / POST | `/api/auth/*` | Better Auth handlers |
| GET | `/api/profiles/me` | Read current profile |
| POST | `/api/profiles` | Create initial profile |
| PATCH | `/api/profiles/me` | Update allowlisted profile fields |

## Environment and roles
- `DATABASE_URL`: restricted application runtime role; non-owner, no BYPASSRLS, no service-role membership.
- `AUTH_DATABASE_URL`: dedicated Better Auth role with DML access only to `user`, `session`, `account`, and `verification`.
- `BETTER_AUTH_SECRET`: backend-only secret of at least 32 characters.
- `BETTER_AUTH_URL`: API origin.
- `FRONTEND_ORIGINS`: exact comma-separated frontend origins.
- `PUBLIC_SITE_DOMAIN`: required for production same-site HTTPS domain checks.
- Apply migrations 0001–0005 using a separate migration owner. Run role setup only against disposable databases.

## Production gates
Default GitHub Pages and Render hostnames are different sites and are not an acceptable production cookie topology. Choose custom frontend/API subdomains under one registrable domain. Production authentication remains blocked until email verification, resend, and password recovery delivery are implemented. No hosted resources or DNS are provisioned by this task.

## Validation
CI applies migrations 0001–0005 to ephemeral PostgreSQL, provisions restricted roles, runs RLS and authenticated marketplace integration tests, then runs lint, typecheck, unit tests, Next build, and static export.
