# freelance

A free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. The initial platform fee is 3% per side on a successfully completed contract; live crypto payments are not enabled.

## Current implementation
- Static Next.js + TypeScript frontend for GitHub Pages.
- Hono + TypeScript API for Render.
- PostgreSQL schema with row-level security and separate authentication/runtime database roles.
- Better Auth email/password registration and protected profiles.
- Client job creation, publishing, public search, freelancer proposals, and client proposal decisions.
- Contract creation from accepted proposals, freelancer acceptance, mutual completion confirmation, and post-completion mutual reviews.
- No payment verification, custody, or escrow.

## Architecture
Browser → GitHub Pages (static frontend) → Render (API) → Neon Postgres. The browser never connects directly to the database. Database URLs, auth secrets, and future payment credentials stay on the API.

## Local development
1. Install Node.js 22+ and PostgreSQL 17+.
2. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`.
3. Configure local auth/runtime database URLs and Better Auth secret as described in [authentication](docs/authentication.md).
4. Apply migrations 0001–0005 to a disposable database, then run `apps/api/src/db/tests/roles.setup.sql`.
5. Run `npm install`, `npm run dev:api`, and `npm run dev`.

## Validation
```bash
npm run lint
npm run typecheck
npm test
npm run build
docker build -t freelance-api .
```
CI applies all migrations to disposable PostgreSQL 17, tests restricted-role RLS and marketplace flows, then builds the API and static frontend.

## Documentation
- [Project status](PROJECT_STATUS.md)
- [Engineering instructions](AGENT.md)
- [Authentication](docs/authentication.md)
- [Database and RLS](docs/database.md)
- [Jobs and proposals](docs/jobs-and-proposals.md)
- [Contracts and reviews](docs/contracts-and-reviews.md)
- [Open improvements](improvement.md)

## Safety and launch gates
Production authentication remains disabled until email verification and password-recovery delivery are implemented. Custom same-site HTTPS frontend/API domains and reviewed least-privilege hosted database roles are required before production auth. Live crypto payments remain disabled pending asset, fee, provider, and Netherlands/EU legal/compliance review. This is not an escrow service and must not custody customer contract funds.
