# Changelog

Notable user-facing changes are recorded here as work is merged. Changes in the current pull request remain under **Unreleased** until merge.

## Unreleased

### Jobs and proposals (T-05; PR #6 pending review)
- Add public browsing of published jobs and client job creation/management.
- Add freelancer proposals and client shortlist, reject, and accept actions.
- Enforce one proposal per freelancer/job and one accepted proposal per job.
- On acceptance, atomically reject competing open proposals and mark the job filled.
- Add static-export pages for job search, posting, client job management, and freelancer proposal tracking.
- No contract creation, payment processing, custody, or escrow is included.

## Previously merged
- **T-01:** Repository foundation and CI.
- **T-02 (PR #2):** Static Next.js frontend and Hono API scaffold.
- **T-03 (PR #3):** Initial PostgreSQL marketplace schema and RLS policies.
- **T-03a (PR #4):** Trusted database context hardening and restricted-role RLS tests.
- **T-04 (PR #5):** Better Auth email/password flows, protected profiles, and production authentication launch guards.
