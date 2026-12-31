# Project status

**Repository:** [mati-tech/freelance](https://github.com/mati-tech/freelance)  
**Stage:** Bootstrap / planning

## Architecture decision
- Static Next.js frontend → GitHub Pages.
- TypeScript API → Render.
- Neon Postgres → API-only database access.
- TRON testnet-first payment adapter; multiple allowlisted TRC-20 assets; 3% fee per party.

## What exists
- Product mission, initial payment defaults, architecture, and backlog recorded in AGENT.md.

## In flight
- **T-01 — Project foundation** (agent-gpt): coordination docs and CI baseline.

## Not started
- Frontend/API scaffold, Neon schema/auth, marketplace workflows, payment adapter, deployment workflows.

## Owner decisions still needed
- Exact TRC-20 assets and payment verification provider.
- Fee calculation details (fee base, rounding, payment/deduction flow).
- Auth cookie/session and public frontend/API domain strategy.
- Legal/compliance and dispute/refund operating model.

No hosted infrastructure, production database, secrets, or live payments have been configured.