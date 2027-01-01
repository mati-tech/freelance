import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

const profileColumns = `
  id, kind, visibility, display_name, headline, bio, country_code,
  timezone, hourly_rate_minor, currency, created_at, updated_at
`;

function validNullableText(value: unknown, maxLength: number): value is string | null {
  return value === null || (typeof value === "string" && value.length <= maxLength);
}

export function createProfileRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();

  routes.get("/", async (context) => {
    const query = context.req.query("q")?.trim() ?? "";
    const country = context.req.query("country")?.trim().toUpperCase() ?? "";
    const skill = context.req.query("skill")?.trim().toLowerCase() ?? "";
    const pageValue = Number(context.req.query("page") ?? "1");
    if (query.length > 100 || (country && !/^[A-Z]{2}$/.test(country))
      || (skill && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill))
      || !Number.isInteger(pageValue) || pageValue < 1 || pageValue > 1000) {
      return context.json({ error: "invalid_search" }, 400);
    }

    const result = await pool.query(
      `SELECT p.id, p.display_name, p.headline, p.bio, p.country_code,
              p.timezone, p.hourly_rate_minor, p.currency,
              COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0) AS average_rating,
              COUNT(r.id)::integer AS review_count
       FROM profiles p
       LEFT JOIN reviews r ON r.reviewee_profile_id = p.id
       WHERE p.visibility = 'public'
         AND p.kind IN ('freelancer', 'both')
         AND ($1::text = '' OR p.display_name ILIKE '%' || $1 || '%'
              OR COALESCE(p.headline, '') ILIKE '%' || $1 || '%'
              OR COALESCE(p.bio, '') ILIKE '%' || $1 || '%')
         AND ($2::text = '' OR p.country_code = $2)
         AND ($3::text = '' OR EXISTS (
           SELECT 1 FROM profile_skills ps
           JOIN skills s ON s.id = ps.skill_id
           WHERE ps.profile_id = p.id AND s.slug = $3 AND s.is_active = true
         ))
       GROUP BY p.id
       ORDER BY COUNT(r.id) DESC, p.updated_at DESC, p.id
       LIMIT 20 OFFSET $4`,
      [query, country, skill, (pageValue - 1) * 20],
    );
    return context.json({ profiles: result.rows, page: pageValue, pageSize: 20 });
  });


  routes.get("/skills", async (context) => {
    const result = await pool.query("SELECT id, name, slug FROM skills WHERE is_active = true ORDER BY name ASC");
    return context.json({ skills: result.rows });
  });

  routes.get("/me/skills", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const skills = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `SELECT s.id, s.name, s.slug FROM profile_skills ps
         JOIN skills s ON s.id = ps.skill_id
         WHERE ps.profile_id = app_current_profile_id() ORDER BY s.name ASC`,
      );
      return result.rows;
    });
    return context.json({ skills });
  });

  routes.put("/me/skills", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).length !== 1 || !Array.isArray(body.skillIds)
      || body.skillIds.length > 20 || body.skillIds.some((id) => typeof id !== "string" || !isUuid(id))
      || new Set(body.skillIds).size !== body.skillIds.length) {
      return context.json({ error: "invalid_profile_skills" }, 400);
    }
    const result = await withUserTransaction(pool, userId, async (client) => {
      const profile = await client.query(
        "SELECT id FROM profiles WHERE user_id = app_current_user_id() AND kind IN ('freelancer', 'both') FOR UPDATE",
      );
      if (!profile.rows[0]) return { error: "freelancer_profile_required" as const };
      const skillIds = body.skillIds as string[];
      if (skillIds.length) {
        const found = await client.query("SELECT id FROM skills WHERE id = ANY($1::uuid[]) AND is_active = true", [skillIds]);
        if (found.rows.length !== skillIds.length) return { error: "unknown_skill" as const };
      }
      await client.query("DELETE FROM profile_skills WHERE profile_id = app_current_profile_id()");
      if (skillIds.length) {
        await client.query(
          "INSERT INTO profile_skills (profile_id, skill_id) SELECT app_current_profile_id(), unnest($1::uuid[])",
          [skillIds],
        );
      }
      const saved = await client.query(
        `SELECT s.id, s.name, s.slug FROM profile_skills ps
         JOIN skills s ON s.id = ps.skill_id
         WHERE ps.profile_id = app_current_profile_id() ORDER BY s.name ASC`,
      );
      return { skills: saved.rows };
    });
    if ("error" in result) return context.json({ error: result.error }, 409);
    return context.json({ skills: result.skills });
  });

  routes.get("/:id/skills", async (context) => {
    const profileId = context.req.param("id");
    if (!isUuid(profileId)) return context.json({ error: "invalid_profile_id" }, 400);
    const result = await pool.query(
      `SELECT s.id, s.name, s.slug
       FROM profile_skills ps
       JOIN skills s ON s.id = ps.skill_id
       JOIN profiles p ON p.id = ps.profile_id
       WHERE p.id = $1 AND p.visibility = 'public'
         AND p.kind IN ('freelancer', 'both') AND s.is_active = true
       ORDER BY s.name ASC`,
      [profileId],
    );
    return context.json({ skills: result.rows });
  });

  routes.get("/:id/reviews", async (context) => {
    const profileId = context.req.param("id");
    if (!isUuid(profileId)) return context.json({ error: "invalid_profile_id" }, 400);
    const result = await pool.query(
      `SELECT r.id, r.contract_id, r.rating, r.comment, r.created_at,
              CASE WHEN reviewer.visibility = 'public'
                   THEN reviewer.display_name ELSE 'Verified marketplace member' END AS reviewer_name
       FROM reviews r
       JOIN profiles target ON target.id = r.reviewee_profile_id
         AND target.visibility = 'public' AND target.kind IN ('freelancer', 'both')
       LEFT JOIN profiles reviewer ON reviewer.id = r.reviewer_profile_id
       WHERE r.reviewee_profile_id = $1
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [profileId],
    );
    return context.json({ reviews: result.rows });
  });

  routes.get("/me", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const profile = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `SELECT ${profileColumns} FROM profiles WHERE user_id = app_current_user_id() LIMIT 1`,
      );
      return result.rows[0] ?? null;
    });

    if (!profile) return context.json({ error: "profile_not_found" }, 404);
    return context.json({ profile });
  });

  routes.get("/:id", async (context) => {
    const profileId = context.req.param("id");
    if (!isUuid(profileId)) return context.json({ error: "invalid_profile_id" }, 400);
    const result = await pool.query(
      `SELECT p.id, p.display_name, p.headline, p.bio, p.country_code,
              p.timezone, p.hourly_rate_minor, p.currency,
              COALESCE(ROUND(AVG(r.rating)::numeric, 2), 0) AS average_rating,
              COUNT(r.id)::integer AS review_count
       FROM profiles p
       LEFT JOIN reviews r ON r.reviewee_profile_id = p.id
       WHERE p.id = $1 AND p.visibility = 'public'
         AND p.kind IN ('freelancer', 'both')
       GROUP BY p.id
       LIMIT 1`,
      [profileId],
    );
    if (!result.rows[0]) return context.json({ error: "profile_not_found" }, 404);
    return context.json({ profile: result.rows[0] });
  });

  routes.post("/", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)) return context.json({ error: "invalid_profile" }, 400);
    const kind = body.kind;
    const displayName = body.displayName;
    if (Object.keys(body).some((key) => !["kind", "displayName"].includes(key))
      || typeof kind !== "string"
      || !["client", "freelancer", "both"].includes(kind)
      || typeof displayName !== "string"
      || displayName.trim().length < 2
      || displayName.trim().length > 80) {
      return context.json({ error: "invalid_profile" }, 400);
    }

    const profile = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `INSERT INTO profiles (user_id, kind, display_name)
         VALUES (app_current_user_id(), $1, $2)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING ${profileColumns}`,
        [kind, displayName.trim()],
      );
      return result.rows[0] ?? null;
    });

    if (!profile) return context.json({ error: "profile_already_exists" }, 409);
    return context.json({ profile }, 201);
  });

  routes.patch("/me", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).length === 0) {
      return context.json({ error: "invalid_profile_update" }, 400);
    }

    const allowed: Record<string, { column: string; valid: (value: unknown) => boolean }> = {
      displayName: {
        column: "display_name",
        valid: (value) => typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 80,
      },
      headline: { column: "headline", valid: (value) => validNullableText(value, 140) },
      bio: { column: "bio", valid: (value) => validNullableText(value, 5000) },
      countryCode: {
        column: "country_code",
        valid: (value) => value === null || (typeof value === "string" && /^[A-Z]{2}$/.test(value)),
      },
      timezone: { column: "timezone", valid: (value) => validNullableText(value, 64) },
      hourlyRateMinor: {
        column: "hourly_rate_minor",
        valid: (value) => value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0),
      },
      currency: {
        column: "currency",
        valid: (value) => value === null || (typeof value === "string" && /^[A-Z]{3}$/.test(value)),
      },
      visibility: {
        column: "visibility",
        valid: (value) => value === "public" || value === "private",
      },
    };

    const entries = Object.entries(body);
    if (entries.some(([key, value]) => !allowed[key] || !allowed[key].valid(value))) {
      return context.json({ error: "invalid_profile_update" }, 400);
    }
    const hasRate = Object.hasOwn(body, "hourlyRateMinor");
    const hasCurrency = Object.hasOwn(body, "currency");
    if (hasRate !== hasCurrency || (body.hourlyRateMinor === null) !== (body.currency === null)) {
      return context.json({ error: "hourly_rate_and_currency_must_be_updated_together" }, 400);
    }

    const values = entries.map(([key, value]) =>
      key === "displayName" && typeof value === "string" ? value.trim() : value,
    );
    const assignments = entries.map(([key], index) => `${allowed[key]!.column} = $${index + 1}`);
    const profile = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `UPDATE profiles SET ${assignments.join(", ")}, updated_at = now()
         WHERE user_id = app_current_user_id()
         RETURNING ${profileColumns}`,
        values,
      );
      return result.rows[0] ?? null;
    });

    if (!profile) return context.json({ error: "profile_not_found" }, 404);
    return context.json({ profile });
  });

  return routes;
}
