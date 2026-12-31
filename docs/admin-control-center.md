# Admin control centre

The admin area is a private operational workspace. The frontend is static and is not a security boundary: every admin API request must authenticate the session and authorize against the private `app_admin_users` allowlist inside a user-scoped database transaction.

## Current capabilities

- `/admin/` displays aggregate counts for members, freelancer/client profiles, jobs, proposals, contracts, reviews, moderation reports, and fee-ledger statuses.
- The dashboard shows the latest audit events without exposing event metadata payloads.
- `GET /api/admin/overview` returns the aggregate overview and ten recent audit events.
- `GET /api/admin/audit-events?limit=50` returns a bounded list (1–100) of audit events.
- `/admin/reports/` remains the moderation queue.

Dashboard aggregates and audit reads use narrowly scoped `SECURITY DEFINER` database functions with a fixed search path. The functions check `app_is_admin()` using the authenticated transaction user ID; they do not trust browser-supplied role claims. Public execution is revoked and only the API runtime role receives execute permission. Audit responses intentionally omit the free-form metadata JSON.

## Planned capability expansion

The long-term control centre will add separate permission tiers (Super Admin, Admin, Moderator), user/profile enforcement tools, job/proposal/contract oversight, fee and payment operations, category/skill settings, reporting and analytics, and searchable audit history.

High-impact actions must be separately authorized, reasoned, and audited. No admin feature may reveal passwords, authentication secrets, wallet private keys, or recovery phrases. Payment tools must remain read-only until payment settlement and compliance requirements are reviewed. Admins must not be able to move customer contract funds or create escrow custody.

## Access provisioning

The admin allowlist is private and cannot be changed through the ordinary application runtime role. Adding or removing admins requires a separately reviewed privileged database operation. No production admin accounts are provisioned by this change.
