# Admin control centre

## Permission tiers
- **Moderator:** report queue and moderation actions. Cannot inspect member email addresses, suspend accounts, or grant roles.
- **Admin:** overview, audit feed, member search, suspension/reactivation, and operational moderation.
- **Super Admin:** all Admin capabilities plus administrator role assignment/removal.

Role membership is stored in the private `app_admin_roles` table. `app_is_admin()`, `app_is_admin_manager()`, and `app_is_super_admin()` derive authority from the authenticated user ID inside the database transaction. Browser role claims are never trusted.

## Member controls
- `GET /api/admin/users?search=&limit=50&offset=0` returns a bounded search projection of user identity and profile status. It never returns passwords, sessions, tokens, or account credentials.
- `PATCH /api/admin/users/:id/suspension` accepts `{ "suspended": true, "reason": "..." }` or the corresponding false value to reactivate. A reason is required by the UI for suspension and limited to 500 characters.
- `PATCH /api/admin/users/:id/role` accepts Moderator, Admin, Super Admin, or null to remove admin access. Super Admin only.

Every suspension, reactivation, and role change writes an audit event. A user cannot suspend or change their own role through these controls. A Super Admin cannot be suspended, and the final Super Admin cannot be removed. Suspended users are denied all API operations that use the shared authenticated database transaction helper; the API returns HTTP 403. Authentication secrets and credentials are not exposed.

## Bootstrap the first Super Admin
No production administrator is created automatically. After identifying the trusted owner account in the database, a database owner must run a reviewed, out-of-band SQL statement using that account's exact UUID:

```sql
INSERT INTO app_admin_users (user_id) VALUES ('<trusted-user-uuid>')
ON CONFLICT (user_id) DO NOTHING;
INSERT INTO app_admin_roles (user_id, role)
VALUES ('<trusted-user-uuid>', 'super_admin')
ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin', updated_at = now();
```

Do not expose this bootstrap operation through the public API. The initial owner UUID must be verified independently. The migration backfills any pre-existing allowlisted users as Moderators.

## Static preview
The pull-request preview workflow builds the static frontend and uploads the exported site as an Actions artifact. It does not publish to GitHub Pages or provision Render/Neon. Publishing requires a separate explicit deployment decision and GitHub Pages configuration.

## Security and payments
The dashboard is a privileged operational tool, not a way to access passwords, session secrets, wallet keys, or recovery phrases. Payment data is inspection-only; live payment settlement remains disabled. No escrow or customer-fund custody is introduced.
