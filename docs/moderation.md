# Content reporting and moderation

## User reports

Signed-in marketplace members can report a public professional profile, job, or review. A report contains:
- Target type and UUID.
- One reason: spam, scam, harassment, inappropriate content, impersonation, or other.
- Optional details (maximum 2,000 characters).

The API derives the reporter profile from the authenticated user transaction. The browser cannot supply a reporter ID, moderation status, moderator note, or reviewer identity. The database validates that the target exists. A member can have only one active report for a given target at a time; a resolved or dismissed report does not prevent a later report.

Endpoints:
- `POST /api/reports` — submit a report.
- `GET /api/reports/mine` — list the caller's own reports.
- `GET /api/reports/admin?status=open` — list reports for an allowlisted moderator.
- `PATCH /api/reports/admin/:id` — move an open report to reviewing, resolved, or dismissed.

Allowlisted moderators can use the private static page at `/admin/reports/` to filter the queue, add an internal note, and apply one of those decisions. The page itself is not a security boundary: every read and write is authorized by the API and database RLS.

## Access control

- `content_reports` has row-level security enabled.
- Reporters can read only reports linked to their own profile.
- Only a user present in the private `app_admin_users` table can read the full moderation queue or update report status.
- Admin identity is resolved by `app_is_admin()` from the verified transaction user ID; client headers and custom settings cannot grant admin privileges.
- Moderation changes are written to `audit_events` with actor, report ID, action, and resulting status.
- Report details and moderator notes are not included in public profile, job, or review responses.

## Moderator operations and safety

The admin allowlist is intentionally not writable by the application runtime role. Adding or removing moderators requires a separately reviewed privileged database operation. Do not expose an admin-registration endpoint or accept role claims from the browser.

A report is a moderation signal, not proof of wrongdoing. Moderators should review the underlying content and relevant context before resolving or dismissing it. This first iteration records the decision but does not automatically hide profiles, remove jobs, delete reviews, suspend accounts, or notify users. Those enforcement and appeal workflows need separate product and policy decisions.

No production admin has been provisioned and no hosted database has been modified. CI uses disposable fixtures only.
