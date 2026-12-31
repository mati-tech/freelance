# AGENT.md

## Mission
Build a free-to-join freelance marketplace. Registration, profiles, browsing, job posting, applying, and hiring are free. Initial service fee: 3% per side on successfully completed contracts. Initial payment network: TRON with multiple approved TRC-20 assets. The MVP must not custody customer funds or claim escrow functionality.

Repository: https://github.com/mati-tech/freelance  
Owner / approval authority: mati-tech

## Current state
| Area | Status | Key files |
|---|---|---|
| Foundation, static frontend/API, schema/RLS | Complete and merged (T-01–T-03a) | `apps/web`, `apps/api/src/db` |
| Authentication and profiles | Complete; production gates remain (T-04 / PR #5) | `apps/api/src/auth.ts`, `profiles.ts` |
| Jobs and proposals | Complete and merged (T-05 / PR #6) | `jobs.ts`, `proposals.ts`, `docs/jobs-and-proposals.md` |
| Contracts and reputation | T-06 in progress; CI/review pending | `contracts.ts`, migration `0005` |
| TRON fee verification | Not started; live payments disabled | T-07 |
| Deployment | Not configured or approved | GitHub Pages / Render |

## Architecture
- Frontend: Next.js + TypeScript static export to GitHub Pages.
- Backend: Hono + Node.js TypeScript API on Render.
- Database: PostgreSQL/Neon, API-only pooled access, versioned SQL migrations.
- Auth: Better Auth on API; separate restricted auth/runtime roles in production.
- CI: GitHub Actions, Vitest, disposable PostgreSQL/RLS, static build/export.
- Payments: TRON testnet-first, server-verified, explicit TRC-20 allowlist.

## Product rules
- Registration, profiles, browsing, job posting, applying, and hiring are free.
- 3% service fee for client and 3% for freelancer on a successfully completed contract; exact fee basis/rounding/payment flow still needs finalization before T-07.
- Contract starts only after freelancer accepts the client's contract offer.
- Contract is completed only after both parties confirm completion.
- Each party may review the other once after completion.

## Security and payment rules
- Never store private keys/seed phrases or trust client-supplied transaction hashes.
- Contract/review writes go through narrow SECURITY DEFINER functions with fixed search paths and transaction-local authenticated identity; never accept party IDs from the browser.
- No custody, escrow, automatic release, refunds, or dispute adjudication without separate design, legal review, and explicit approval.
- Live payments remain disabled/testnet-only until explicit owner approval.
- No production resources, deployments, DNS/secrets, paid APIs, or production migrations without explicit owner approval.

## Deployment
Browser → GitHub Pages static frontend → Render API → Neon Postgres. No browser secrets or direct database access. GitHub Pages deployment and Render service are not activated.

## Setup and checks
- Apply migrations 0001–0005 to a disposable local PostgreSQL database.
- Provision test roles with `apps/api/src/db/tests/roles.setup.sql` only in disposable databases.
- `npm install`; `npm run dev`; `npm run dev:api`
- `npm run lint`; `npm run typecheck`; `npm test`; `npm run build`
- `docker build -t freelance-api .`

## Database and authorization
- Browser never connects to Postgres.
- Better Auth uses `AUTH_DATABASE_URL`; marketplace API uses `DATABASE_URL`; migrations use a separate owner.
- Set only transaction-local `app.user_id` after server-side authentication.
- Never trust `app.is_admin` or `app.is_service` custom settings.
- Runtime role must not own tables, have BYPASSRLS, or be a member of service role.
- Use explicit input allowlists and column grants. DB functions enforce contract creation, acceptance, mutual completion, and review invariants.
- RLS is defense in depth, not API authorization replacement.

## Authentication launch gates
Email verification, resend, and password recovery are not configured. Production auth requires those flows, custom same-site HTTPS frontend/API domains, and reviewed least-privilege database roles.

## Workflow
Read this file, `improvement.md`, and `PROJECT_STATUS.md`. One backlog task per branch and PR; conventional commits; strict TypeScript; green CI required. Do not claim tests pass unless observed. Update Markdown docs in the same feature batch. Merge only after all checks pass.

## Backlog
- T-01–T-05: Complete and merged.
- T-06: Contracts and reputation; current branch.
- T-07: TRON testnet verification and 3% per-side fee ledger.
- T-08: Admin/moderation and launch readiness.
