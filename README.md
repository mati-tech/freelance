# Freelance Marketplace

A free-to-join freelance marketplace where clients can post jobs and hire professionals, and freelancers can publish profiles and apply for work. The initial commercial model charges both parties a 3% service fee per successfully completed contract. Initial payment network: TRON, with multiple explicitly approved TRC-20 assets planned.

> Project is at bootstrap stage. The application and payment integration are not implemented yet. Live payments are not enabled.

## Planned architecture

- **Frontend:** static-exportable Next.js + TypeScript, published on GitHub Pages.
- **API:** TypeScript service on Render.
- **Database:** Neon Postgres, accessed only by the API.
- **Payments:** testnet-first TRON adapter with a server-side allowlist of supported tokens.

Browser clients must never receive the Neon connection string, database credentials, private keys, or other privileged secrets.

## Product principles
- Registration, profiles, browsing, job posting, applying, and hiring are free.
- Both parties are shown their service fee before agreeing to a contract.
- Crypto support is allowlist-based; payment status must be verified server-side.
- No private-key custody or escrow is part of the MVP plan.

## Development
Read AGENT.md for architecture, workflow, backlog, and safety requirements. Read PROJECT_STATUS.md for current progress. The app scaffold and exact commands are planned in T-02.