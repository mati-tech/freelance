import { Hono, type Context } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

function postgresCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
}

export function createAdminRoutes(pool: Pool, auth: Auth): Hono {
  const routes = new Hono();
  routes.get("/overview", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    try {
      const result = await withUserTransaction(pool, id, async (db) => {
        const overview = await db.query("SELECT app_admin_dashboard_overview() AS overview");
        const activity = await db.query("SELECT * FROM app_admin_recent_audit_events($1::integer)", [10]);
        return { overview: overview.rows[0]?.overview ?? {}, recentActivity: activity.rows };
      });
      return c.json(result);
    } catch (error) { if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403); throw error; }
  });
  routes.get("/access", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    try {
      const access = await withUserTransaction(pool, id, async (db) =>
        db.query("SELECT app_is_admin() AS is_admin, app_is_admin_manager() AS is_admin_manager, app_is_super_admin() AS is_super_admin"));
      return c.json(access.rows[0] ?? { is_admin: false, is_admin_manager: false, is_super_admin: false });
    } catch (error) { if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403); throw error; }
  });
  routes.get("/audit-events", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const raw = c.req.query("limit") ?? "50";
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 100) return c.json({ error: "invalid_limit" }, 400);
    try {
      const events = await withUserTransaction(pool, id, async (db) => db.query("SELECT * FROM app_admin_recent_audit_events($1::integer)", [Number(raw)]));
      return c.json({ events: events.rows });
    } catch (error) { if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403); throw error; }
  });
  routes.get("/users", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const search = (c.req.query("search") ?? "").trim();
    const limit = Number(c.req.query("limit") ?? "50");
    const offset = Number(c.req.query("offset") ?? "0");
    if (search.length > 100 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || !Number.isSafeInteger(offset) || offset < 0 || offset > 10000) return c.json({ error: "invalid_user_query" }, 400);
    try {
      const result = await withUserTransaction(pool, id, async (db) =>
        db.query("SELECT * FROM app_admin_list_users($1::text, $2::integer, $3::integer)", [search, limit, offset]));
      return c.json({ users: result.rows, limit, offset });
    } catch (error) { if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403); throw error; }
  });
  routes.patch("/users/:id/suspension", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const target = c.req.param("id");
    if (!isUuid(target)) return c.json({ error: "invalid_user_id" }, 400);
    const body: unknown = await c.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).some((key) => !["suspended", "reason"].includes(key))
      || typeof body.suspended !== "boolean" || (body.reason !== undefined && body.reason !== null
        && (typeof body.reason !== "string" || body.reason.trim().length > 500))) return c.json({ error: "invalid_suspension" }, 400);
    try {
      const result = await withUserTransaction(pool, id, async (db) => db.query(
        "SELECT app_admin_set_user_suspension($1::uuid, $2::boolean, $3::text) AS updated",
        [target, body.suspended, typeof body.reason === "string" ? body.reason.trim() : null]));
      if (!result.rows[0]?.updated) return c.json({ error: "user_not_found" }, 404);
      return c.json({ updated: true, suspended: body.suspended });
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "suspension_not_allowed" }, 409);
      throw error;
    }
  });
  routes.patch("/users/:id/role", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const target = c.req.param("id");
    if (!isUuid(target)) return c.json({ error: "invalid_user_id" }, 400);
    const body: unknown = await c.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).length !== 1
      || !(body.role === null || body.role === "moderator" || body.role === "admin" || body.role === "super_admin")) return c.json({ error: "invalid_admin_role" }, 400);
    try {
      const result = await withUserTransaction(pool, id, async (db) => db.query(
        "SELECT app_admin_set_role($1::uuid, $2::text) AS updated", [target, body.role]));
      if (!result.rows[0]?.updated) return c.json({ error: "user_not_found" }, 404);
      return c.json({ updated: true, role: body.role });
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "role_change_not_allowed" }, 409);
      throw error;
    }
  });
  async function listOperations(c: Context, kind: "profiles" | "jobs" | "proposals" | "contracts") {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const search = (c.req.query("search") ?? "").trim();
    const status = c.req.query("status") ?? "";
    const rawLimit = c.req.query("limit") ?? "50";
    const rawOffset = c.req.query("offset") ?? "0";
    const limit = Number(rawLimit);
    const offset = Number(rawOffset);
    const allowedStatuses: Record<typeof kind, string[]> = {
      profiles: [], jobs: ["draft", "published", "paused", "filled", "cancelled"],
      proposals: ["submitted", "shortlisted", "accepted", "rejected", "withdrawn"],
      contracts: ["pending", "active", "completed", "cancelled"],
    };
    if (search.length > 100 || !/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset)
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || !Number.isSafeInteger(offset) || offset < 0 || offset > 10000
      || (status && !allowedStatuses[kind].includes(status))) return c.json({ error: "invalid_operations_query" }, 400);
    const functions = {
      profiles: "app_admin_list_profiles($1::text, $2::integer, $3::integer)",
      jobs: "app_admin_list_jobs($1::text, $2::text, $3::integer, $4::integer)",
      proposals: "app_admin_list_proposals($1::text, $2::text, $3::integer, $4::integer)",
      contracts: "app_admin_list_contracts($1::text, $2::text, $3::integer, $4::integer)",
    };
    try {
      const result = await withUserTransaction(pool, id, async (db) => kind === "profiles"
        ? db.query("SELECT * FROM " + functions[kind], [search, limit, offset])
        : db.query("SELECT * FROM " + functions[kind], [search, status, limit, offset]));
      return c.json({ [kind]: result.rows, limit, offset });
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "invalid_operations_query" }, 400);
      throw error;
    }
  }
  routes.get("/profiles", (c) => listOperations(c, "profiles"));
  routes.get("/jobs", (c) => listOperations(c, "jobs"));
  routes.get("/proposals", (c) => listOperations(c, "proposals"));
  routes.get("/contracts", (c) => listOperations(c, "contracts"));
  routes.get("/fees", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const search = (c.req.query("search") ?? "").trim();
    const status = c.req.query("status") ?? "";
    const rawLimit = c.req.query("limit") ?? "50";
    const rawOffset = c.req.query("offset") ?? "0";
    const limit = Number(rawLimit), offset = Number(rawOffset);
    if (search.length > 100 || !/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset)
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || !Number.isSafeInteger(offset) || offset < 0 || offset > 10000
      || (status && !["due", "paid", "waived", "refunded"].includes(status))) return c.json({ error: "invalid_fee_query" }, 400);
    try {
      const result = await withUserTransaction(pool, id, async (db) =>
        db.query("SELECT * FROM app_admin_list_fees($1::text, $2::text, $3::integer, $4::integer)", [search, status, limit, offset]));
      return c.json({ fees: result.rows, limit, offset });
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "invalid_fee_query" }, 400);
      throw error;
    }
  });
  routes.get("/skills", async (c) => {
    const id = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!id) return c.json({ error: "unauthorized" }, 401);
    const search = (c.req.query("search") ?? "").trim();
    const rawActive = c.req.query("active") ?? "";
    const rawLimit = c.req.query("limit") ?? "50";
    const rawOffset = c.req.query("offset") ?? "0";
    const limit = Number(rawLimit), offset = Number(rawOffset);
    if (search.length > 100 || !/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset)
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || !Number.isSafeInteger(offset) || offset < 0 || offset > 10000
      || (rawActive !== "" && rawActive !== "true" && rawActive !== "false")) return c.json({ error: "invalid_skill_query" }, 400);
    try {
      const result = await withUserTransaction(pool, id, async (db) => db.query(
        "SELECT * FROM app_admin_list_skills($1::text, $2::boolean, $3::integer, $4::integer)",
        [search, rawActive === "" ? null : rawActive === "true", limit, offset]));
      return c.json({ skills: result.rows, limit, offset });
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "invalid_skill_query" }, 400);
      throw error;
    }
  });
  async function saveSkill(c: Context, id: string | null) {
    const actor = await getAuthenticatedUserId(auth, c.req.raw.headers);
    if (!actor) return c.json({ error: "unauthorized" }, 401);
    if (id !== null && !isUuid(id)) return c.json({ error: "invalid_skill_id" }, 400);
    const body: unknown = await c.req.json().catch(() => null);
    if (!isRecord(body)) return c.json({ error: "invalid_skill" }, 400);
    const name = body.name;
    const slug = body.slug;
    const active = body.active;
    if (Object.keys(body).some((key) => !["name", "slug", "active"].includes(key))
      || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 64
      || typeof slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 72
      || typeof active !== "boolean") return c.json({ error: "invalid_skill" }, 400);
    try {
      const result = await withUserTransaction(pool, actor, async (db) => db.query(
        "SELECT * FROM app_admin_save_skill($1::uuid, $2::text, $3::text, $4::boolean)",
        [id, name.trim(), slug, active]));
      if (!result.rows[0]) return c.json({ error: "skill_not_found" }, 404);
      return c.json({ skill: result.rows[0] }, id === null ? 201 : 200);
    } catch (error) {
      if (postgresCode(error) === "42501") return c.json({ error: "forbidden" }, 403);
      if (postgresCode(error) === "23514") return c.json({ error: "invalid_skill" }, 400);
      if (postgresCode(error) === "23505") return c.json({ error: "skill_already_exists" }, 409);
      throw error;
    }
  }
  routes.post("/skills", (c) => saveSkill(c, null));
  routes.patch("/skills/:id", (c) => saveSkill(c, c.req.param("id")));
  return routes;
}
