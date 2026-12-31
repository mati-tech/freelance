# Professional skills and discovery

The skill catalog is seeded by migration `0009_skill_catalog.sql`. It is curated by the project rather than accepting arbitrary user-created tags, keeping discovery filters consistent.

Freelancers and members with a `both` profile can select up to 20 skills. The owner workspace replaces the selected set through `PUT /api/profiles/me/skills`; database RLS limits mutations to the authenticated profile owner. Public profile skill lists are visible only while the profile is public.

Directory search accepts an optional `skill` slug, for example `/api/profiles?skill=ui-ux-design`. The catalog is available at `GET /api/profiles/skills`. Public profile skills are available at `GET /api/profiles/:id/skills`.

The catalog is intentionally curated and does not expose a user-facing skill creation endpoint. New catalog entries require a reviewed migration so spelling and slug changes do not fragment search.
