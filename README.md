# Freelance Marketplace

A free-to-join freelance marketplace connecting clients and independent professionals. Account creation, profiles, browsing, job posting, applying, and hiring are free. The initial commercial model is a 3% service fee per side on successfully completed contracts.

## Architecture
- **Frontend:** Next.js + TypeScript static export in `apps/web`, intended for GitHub Pages.
- **API:** Hono + Node.js TypeScript service in `apps/api`, intended for Render.
- **Database:** PostgreSQL schema and row-level security migrations in `apps/api/src/db`; intended for Neon, accessed only by the API.
- **Authentication:** Better Auth on the API with PostgreSQL-backed sessions; see [docs/authentication.md](docs/authentication.md).
- **Payments:** testnet-first TRON verification and server-side token allowlist (not implemented; live payments disabled).

The browser must never receive database credentials, private keys, seed phrases, or other privileged secrets. The MVP does not custody customer funds or provide escrow.

## Requirements
Node.js 22 and npm 10+.

## Local development
```bash
npm install
npm run dev       # Next.js at http://localhost:3000
npm run dev:api   # API at http://localhost:4000
```

Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`; configure the local database and auth variables as described in [docs/authentication.md](docs/authentication.md). For local auth, use a disposable PostgreSQL database and set `DATABASE_URL`, `BETTER_AUTH_SECRET` (at least 32 characters), and `BETTER_AUTH_URL=http://localhost:4000`. In local development, `AUTH_DATABASE_URL` may use the same disposable database URL.

The API exposes `GET /` and `GET /health`. Configure allowed origins with `FRONTEND_ORIGIN` or comma-separated `FRONTEND_ORIGINS`; default is localhost:3000.

## Quality checks
```bash
npm run lint
npm run typecheck
npm test
npm run build
```

CI also applies the SQL migrations and runs restricted-role PostgreSQL RLS tests.

The frontend build exports static files to `apps/web/out`. For a GitHub Pages project site, set `NEXT_PUBLIC_BASE_PATH=/freelance` at build time; for a root/custom domain leave it empty. Set `NEXT_PUBLIC_API_BASE_URL` to the public API origin at build time. GitHub Pages deployment is not enabled.

## Database
See [docs/database.md](docs/database.md) for the schema, RLS model, and local-only migration instructions. Do not apply migrations to a hosted or production database without a separately approved release plan.

## Authentication
See [docs/authentication.md](docs/authentication.md) for Better Auth setup, database-role separation, cookie/domain requirements, API routes, and launch gates. Public production registration remains blocked until email verification and custom same-site domains are configured.

## API container
```bash
docker build -t freelance-api .
docker run --rm -p 4000:4000 -e FRONTEND_ORIGIN=http://localhost:3000 freelance-api
```

No hosted services, infrastructure, production database, secrets, or live payment integrations are provisioned by this repository.
