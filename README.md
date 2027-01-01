# freelance

A free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. The initial platform fee is 3% per side on a successfully completed contract; live crypto payments are not enabled.

## Current implementation
- Static Next.js + TypeScript frontend for GitHub Pages.
- Hono + TypeScript API for Render.
- Neon/PostgreSQL schema with row-level security and separate authentication/runtime database roles.
- Better Auth email/password registration and protected profiles.
- Client job creation, publishing, public search, freelancer proposals, and client proposal decisions.
- Public professional directory with name/expertise search, country filtering, hourly-rate display, review summaries, and individual profile pages with public reviews.
- Authenticated content reports for profiles, jobs, and reviews; reporter-only visibility, an admin moderation queue, and a private admin control centre with marketplace aggregates, audit activity, tiered permissions, member search, and audited account suspension/reactivation.
- Freelancer portfolio projects with public profile display and owner-only create, edit, and delete controls.
- Admin operational oversight for profiles, jobs, proposals, and contracts with bounded search/status filters and audited read-only access.
- Admin fee and payment inspection for both sides of the 3% fee, quote snapshots, payment-intent status, and latest chain transaction verification; no manual settlement controls.
- Admin-managed professional skills catalog with audited create, edit, and deactivate actions; inactive skills remain linked historically but disappear from public discovery and new selections.
- Curated professional skills, owner-managed skill selection, public skill display, and skill-filtered freelancer discovery.
- Contract creation from accepted proposals, freelancer acceptance, mutual completion confirmation, and public two-sided reviews.
- Initial Nile-only TRC-20 solidified receipt verifier library; no payment-intent creation or payment settlement is enabled.

## Architecture
Browser → GitHub Pages (static frontend) → Render (API) → Neon Postgres.

The browser never connects directly to the database. Keep database URLs, auth secrets, and any future payment credentials on the backend only.

## Local development
1. Install Node.js 22+ and PostgreSQL 17+ (or use a disposable test database).
2. Copy `apps/api/.env.example` to `apps/api/.env`.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`.
4. Configure local auth/runtime database URLs and the Better Auth secret as described in [authentication](docs/authentication.md).
5. Apply migrations `0001` through `0012` from `apps/api/src/db/migrations` to a disposable local database.
6. Start the API and frontend from the repository root:

```bash
npm install
npm run dev:api
npm run dev
```

## Validation
```bash
npm run lint
npm run typecheck
npm test
npm run build
docker build -t freelance-api .
```

CI uses a disposable PostgreSQL 17 service to apply migrations, provision restricted test roles, exercise RLS policies and lifecycle functions, and run Better Auth plus marketplace integration tests.

## Documentation
- [Project status](PROJECT_STATUS.md)
- [Agent / engineering instructions](AGENT.md)
- [Authentication](docs/authentication.md)
- [Database and RLS](docs/database.md)
- [Jobs and proposals](docs/jobs-and-proposals.md)
- [Contracts and reviews](docs/contracts-and-reviews.md)
- [Content reporting and moderation](docs/moderation.md)
- [Admin control centre](docs/admin-control-center.md)
- [Freelancer portfolio](docs/portfolio.md)
- [Professional skills](docs/skills.md)
- [Crypto payment safety and TRON verifier](docs/payments.md)
- [Open improvements and risks](improvement.md)

## Safety and launch gates
Production authentication remains disabled until email verification and password-recovery delivery are implemented. Custom same-site HTTPS frontend/API domains and reviewed least-privilege hosted database roles are required before production auth. Live crypto payments remain testnet-first and disabled pending asset, fee, provider, and legal/compliance review. This MVP is not an escrow service and must not custody customer contract funds.
