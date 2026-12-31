# Jobs and proposals (T-05)

## Product behavior
- Browsing published jobs is public and free.
- Creating, editing, publishing, pausing, and cancelling a job is free for a client or `both` profile.
- Applying is free for a freelancer or `both` profile. A freelancer may submit one proposal per job.
- Job creation always starts in `draft`; the client explicitly publishes it.
- A client may shortlist or reject an open proposal, or accept one proposal.
- A freelancer may withdraw their own open proposal.
- Accepting a proposal atomically marks it `accepted`, rejects other open proposals for that job, and changes the job to `filled`.
- T-05 acceptance is a hiring decision only. It does not create a contract or move funds; T-06 must create the contract record before any fee/payment workflow.

## API routes
| Method | Route | Access |
|---|---|---|
| GET | `/api/jobs?q=&limit=` | Public; published jobs only |
| GET | `/api/jobs/:id` | Public published job; owner and proposal parties may view their own job in other states |
| GET | `/api/jobs/mine` | Authenticated client/both profile |
| POST | `/api/jobs` | Authenticated client/both profile; creates draft |
| PATCH | `/api/jobs/:id` | Owning client; title/description/budget and allowed status transitions |
| GET | `/api/jobs/:id/proposals` | Owning client |
| POST | `/api/jobs/:id/proposals` | Authenticated freelancer/both profile; published jobs only |
| GET | `/api/proposals/mine` | Authenticated freelancer/both profile |
| PATCH | `/api/proposals/:id` | Proposal party; status transitions only |

## State transitions
- Jobs: `draft → published/cancelled`; `published → paused/cancelled`; `paused → published/cancelled`; acceptance of a proposal sets `filled`. Filled/cancelled jobs cannot be reopened through the normal client route.
- Freelancer proposal action: `submitted/shortlisted → withdrawn`.
- Client proposal actions: `submitted/shortlisted → shortlisted/accepted/rejected`.
- Terminal proposal states cannot be changed by normal party routes.
- At most one proposal may be accepted per job. Database triggers reject other open proposals and fill the job in the same transaction.
- API mutation routes take a transaction-scoped advisory lock keyed by job ID before creating proposals or changing job/proposal state, preventing conflicting application operations from racing.

## Validation and authorization
- Job title: 5–140 characters; description: 30–10,000 characters.
- Budgets use integer minor units. Optional minimum/maximum must be non-negative, minimum cannot exceed maximum, and a currency is required whenever either bound is present.
- Proposal cover letter: 30–5,000 characters; proposed amount is a non-negative safe integer in minor units; currency is a three-letter uppercase code.
- If the job specifies a budget currency, proposals must use that currency.
- A freelancer cannot apply to their own job. Duplicate proposals return conflict.
- API handlers use strict request allowlists and transaction-local authenticated identity.
- Runtime PostgreSQL grants are column-limited. Users cannot change profile kind/owner, job owner, proposal owner/content, or insert arbitrary lifecycle statuses.
- Database triggers independently enforce job/proposal state transitions and proposal acceptance side effects.
- Private profiles become visible to the other party after a proposal or contract relationship exists. Freelancers retain access to jobs they have applied to, including after the job is filled.

## Frontend
- `/jobs/`: public search and job cards with proposal submission.
- `/post-job/`: client job form; creates and publishes the listing.
- `/my-jobs/`: client job management, proposal review, shortlist, accept, decline, pause, resume, and cancel.
- `/my-proposals/`: freelancer proposal status, job details, and withdrawal of open proposals.
- All pages are client-rendered within static-export routes; no Next.js server runtime is required.

## Deferred
- Skills/category/location filters, pagination, saved jobs, messaging, attachments, profile portfolio, proposal editing, and proposal expiry remain deferred. Contract creation and reviews are implemented in T-06; moderation and payment fees remain future work.
