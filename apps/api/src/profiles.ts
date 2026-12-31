import { Hono } from "hono";
import type { Pool, PoolClient } from "pg";
import type { createAuth } from "./auth.js";

type Auth = ReturnType<typeof createAuth>;

const profileColumns = `
  id, kind, visibility, display_name, headline, bio, country_code,
  timezone, hourly_rate_minor, currency, created_at, updated_at
`;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getUserId(auth: Auth, headers: Headers): Promise<string | null> {
  const session = await auth.api.getSession({ headers });
  const userId = session?.user.id;
  return typeof userId === "string" && uuidPattern.test(userId) ? userId : null;
}

async function withUserTransaction<T>(
  pool: Pool,
  userId: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validNullableText(value: unknown, maxLength: number): value is string | null {
  return value === null || (typeof value === "string" && value.length <= maxLength);
}

export function createProfileRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();

  routes.get("/me", async (context) => {
    const userId = await getUserId(auth, context.req.raw.headers);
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

  routes.post("/", async (context) => {
    const userId = await getUserId(auth, context.req.raw.headers);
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
    const userId = await getUserId(auth, context.req.raw.headers);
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
