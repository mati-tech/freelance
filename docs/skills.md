# Professional skills and discovery

The skill catalog is seeded by migration `0009_skill_catalog.sql`. It is curated by the project rather than accepting arbitrary user-created tags, keeping discovery filters consistent.

Freelancers and members with a `both` profile can select up to 20 skills. The owner workspace replaces the selected set through `PUT /api/profiles/me/skills`; database RLS limits mutations to the authenticated profile owner. Public profile skill lists are visible only while the profile is public.

Directory search accepts an optional `skill` slug, for example `/api/profiles?skill=ui-ux-design`. The catalog is available at `GET /api/profiles/skills`. Public profile skills are available at `GET /api/profiles/:id/skills`.

The catalog remains curated rather than user-generated. Admins and Super Admins can manage entries through the audited control centre at `/admin/skills/`. Obsolete entries should be deactivated instead of deleted: this preserves historical profile associations while removing inactive skills from public discovery and new profile selections. Moderators cannot manage the catalog.
