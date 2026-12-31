import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

type PortfolioInput = { title: string; description: string; projectUrl: string | null; sortOrder: number };

function parseInput(body: unknown, partial = false): Partial<PortfolioInput> | null {
  if (!isRecord(body)) return null;
  const allowed = ["title", "description", "projectUrl", "sortOrder"];
  if (Object.keys(body).length === 0 || Object.keys(body).some((key) => !allowed.includes(key))) return null;
  const value: Partial<PortfolioInput> = {};
  if (Object.hasOwn(body, "title")) {
    if (typeof body.title !== "string" || body.title.trim().length < 2 || body.title.trim().length > 100) return null;
    value.title = body.title.trim();
  } else if (!partial) return null;
  if (Object.hasOwn(body, "description")) {
    if (typeof body.description !== "string" || body.description.length > 1200) return null;
    value.description = body.description.trim();
  } else if (!partial) value.description = "";
  if (Object.hasOwn(body, "projectUrl")) {
    if (body.projectUrl !== null && (typeof body.projectUrl !== "string" || body.projectUrl.length > 500)) return null;
    if (typeof body.projectUrl === "string") {
      try {
        const url = new URL(body.projectUrl);
        if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
      } catch { return null; }
    }
    value.projectUrl = body.projectUrl as string | null;
  } else if (!partial) value.projectUrl = null;
  if (Object.hasOwn(body, "sortOrder")) {
    if (typeof body.sortOrder !== "number" || !Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 100) return null;
    value.sortOrder = body.sortOrder;
  } else if (!partial) value.sortOrder = 0;
  return value;
}

export function createPortfolioRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();

  routes.get("/public/:profileId", async (context) => {
    const profileId = context.req.param("profileId");
    if (!isUuid(profileId)) return context.json({ error: "invalid_profile_id" }, 400);
    const result = await pool.query(
      `SELECT item.id, item.title, item.description, item.project_url, item.sort_order, item.created_at
       FROM portfolio_items item
       JOIN profiles p ON p.id = item.profile_id
       WHERE item.profile_id = $1 AND p.visibility = 'public'
         AND p.kind IN ('freelancer', 'both')
       ORDER BY item.sort_order ASC, item.created_at DESC
       LIMIT 12`,
      [profileId],
    );
    return context.json({ items: result.rows });
  });

  routes.get("/me", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const items = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `SELECT item.id, item.title, item.description, item.project_url, item.sort_order, item.created_at
         FROM portfolio_items item
         JOIN profiles p ON p.id = item.profile_id
         WHERE p.user_id = app_current_user_id()
         ORDER BY item.sort_order ASC, item.created_at DESC`,
      );
      return result.rows;
    });
    return context.json({ items });
  });

  routes.post("/me", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const input = parseInput(await context.req.json().catch(() => null));
    if (!input) return context.json({ error: "invalid_portfolio_item" }, 400);
    const result = await withUserTransaction(pool, userId, async (client) => {
      const profile = await client.query(
        "SELECT id FROM profiles WHERE user_id = app_current_user_id() AND kind IN ('freelancer', 'both') FOR UPDATE",
      );
      if (!profile.rows[0]) return { error: "freelancer_profile_required" as const };
      const profileId = profile.rows[0].id as string;
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [profileId]);
      const count = await client.query("SELECT count(*)::integer AS total FROM portfolio_items WHERE profile_id = $1", [profileId]);
      if (Number(count.rows[0]?.total ?? 0) >= 12) return { error: "portfolio_limit_reached" as const };
      const inserted = await client.query(
        `INSERT INTO portfolio_items (profile_id, title, description, project_url, sort_order)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, description, project_url, sort_order, created_at`,
        [profileId, input.title, input.description, input.projectUrl, input.sortOrder],
      );
      return { item: inserted.rows[0] };
    });
    if ("error" in result) return context.json({ error: result.error }, 409);
    return context.json({ item: result.item }, 201);
  });

  routes.patch("/me/:itemId", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const itemId = context.req.param("itemId");
    if (!isUuid(itemId)) return context.json({ error: "invalid_item_id" }, 400);
    const input = parseInput(await context.req.json().catch(() => null), true);
    if (!input) return context.json({ error: "invalid_portfolio_item" }, 400);
    const entries = Object.entries(input);
    const columns: Record<string, string> = { title: "title", description: "description", projectUrl: "project_url", sortOrder: "sort_order" };
    const assignments = entries.map(([key], index) => `${columns[key]} = $${index + 1}`);
    const values = entries.map(([, value]) => value);
    const item = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `UPDATE portfolio_items item SET ${assignments.join(", ")}, updated_at = now()
         FROM profiles p
         WHERE item.id = $${values.length + 1} AND item.profile_id = p.id
           AND p.user_id = app_current_user_id()
         RETURNING item.id, item.title, item.description, item.project_url, item.sort_order, item.created_at`,
        [...values, itemId],
      );
      return result.rows[0] ?? null;
    });
    if (!item) return context.json({ error: "portfolio_item_not_found" }, 404);
    return context.json({ item });
  });

  routes.delete("/me/:itemId", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const itemId = context.req.param("itemId");
    if (!isUuid(itemId)) return context.json({ error: "invalid_item_id" }, 400);
    const deleted = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `DELETE FROM portfolio_items item USING profiles p
         WHERE item.id = $1 AND item.profile_id = p.id AND p.user_id = app_current_user_id()
         RETURNING item.id`,
        [itemId],
      );
      return result.rowCount === 1;
    });
    if (!deleted) return context.json({ error: "portfolio_item_not_found" }, 404);
    return context.json({ success: true });
  });

  return routes;
}
