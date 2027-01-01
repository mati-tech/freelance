import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, withUserTransaction, type Auth } from "./request-context.js";

function postgresCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}

export function createAdminRoutes(pool: Pool, auth: Auth): Hono {
  const routes = new Hono();

  routes.get("/overview", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    try {
      const result = await withUserTransaction(pool, userId, async (client) => {
        const overview = await client.query(
          "SELECT app_admin_dashboard_overview() AS overview",
        );
        const activity = await client.query(
          "SELECT * FROM app_admin_recent_audit_events($1::integer)",
          [10],
        );
        return { overview: overview.rows[0]?.overview ?? {}, recentActivity: activity.rows };
      });
      return context.json(result);
    } catch (error) {
      if (postgresCode(error) === "42501") return context.json({ error: "forbidden" }, 403);
      throw error;
    }
  });

  routes.get("/audit-events", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const rawLimit = context.req.query("limit") ?? "50";
    if (!/^\d+$/.test(rawLimit)) return context.json({ error: "invalid_limit" }, 400);
    const limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return context.json({ error: "invalid_limit" }, 400);
    }

    try {
      const events = await withUserTransaction(pool, userId, async (client) => client.query(
        "SELECT * FROM app_admin_recent_audit_events($1::integer)",
        [limit],
      ));
      return context.json({ events: events.rows });
    } catch (error) {
      if (postgresCode(error) === "42501") return context.json({ error: "forbidden" }, 403);
      throw error;
    }
  });

  return routes;
}
