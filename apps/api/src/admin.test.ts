import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createAdminRoutes } from "./admin.js";
const userId = "20000000-0000-4000-8000-000000000001";
const targetId = "20000000-0000-4000-8000-000000000002";
function harness(handler: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }>, authenticated = true) {
  const client = { query: vi.fn((sql: string, values?: unknown[]) => handler(sql, values)), release: vi.fn() };
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
  const auth = { api: { getSession: vi.fn().mockResolvedValue(authenticated ? { user: { id: userId } } : null) } } as unknown as Auth;
  return { routes: createAdminRoutes(pool, auth), client };
}
describe("admin control centre API", () => {
  it("requires authentication", async () => {
    const { routes } = harness(async () => ({ rows: [] }), false);
    expect((await routes.request("/overview")).status).toBe(401);
  });
  it("returns aggregate overview and recent audit events for admins", async () => {
    const overview = { members: 12, freelancers: 8, clients: 5, jobs_total: 9 };
    const events = [{ id: "event-1", action: "content_report.moderated", entity_type: "content_report" }];
    const { routes, client } = harness(async (sql) => ({ rows: sql.includes("app_admin_dashboard_overview") ? [{ overview }] : sql.includes("app_admin_recent_audit_events") ? events : [] }));
    const response = await routes.request("/overview");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ overview, recentActivity: events });
    expect(client.query.mock.calls.some(([sql]) => sql === "BEGIN")).toBe(true);
  });
  it("denies non-admin users", async () => {
    const { routes } = harness(async (sql) => { if (sql.includes("app_admin_dashboard_overview")) throw Object.assign(new Error("admin access required"), { code: "42501" }); return { rows: [] }; });
    expect((await routes.request("/overview")).status).toBe(403);
  });
  it("validates audit event page size before querying", async () => {
    const { routes, client } = harness(async () => ({ rows: [] }));
    expect((await routes.request("/audit-events?limit=1000")).status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });
  it("returns bounded audit events", async () => {
    const events = [{ id: "event-1", action: "content_report.moderated" }];
    const { routes } = harness(async (sql) => ({ rows: sql.includes("app_admin_recent_audit_events") ? events : [] }));
    const response = await routes.request("/audit-events?limit=25");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ events });
  });
  it("lists users using bounded, parameterized search", async () => {
    const users = [{ user_id: targetId, email: "member@example.test", suspended: false }];
    const { routes, client } = harness(async (sql) => ({ rows: sql.includes("app_admin_list_users") ? users : [] }));
    const response = await routes.request("/users?search=member&limit=25");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ users });
    expect(client.query.mock.calls.some(([sql, values]) => sql.includes("app_admin_list_users") && values?.[0] === "member")).toBe(true);
  });
  it("rejects oversized user search before querying", async () => {
    const { routes, client } = harness(async () => ({ rows: [] }));
    expect((await routes.request(`/users?search=${"x".repeat(101)}`)).status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });
  it("records suspension through the protected database function", async () => {
    const { routes, client } = harness(async (sql) => ({ rows: sql.includes("app_admin_set_user_suspension") ? [{ updated: true }] : [] }));
    const response = await routes.request(`/users/${targetId}/suspension`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suspended: true, reason: "Abuse reports reviewed" }) });
    expect(response.status).toBe(200);
    expect(client.query.mock.calls.some(([sql]) => sql.includes("app_admin_set_user_suspension"))).toBe(true);
  });
  it("allows only known admin role values", async () => {
    const { routes, client } = harness(async () => ({ rows: [] }));
    const response = await routes.request(`/users/${targetId}/role`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "owner" }) });
    expect(response.status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });
  it("maps super-admin authorization failures to forbidden", async () => {
    const { routes } = harness(async (sql) => { if (sql.includes("app_admin_set_role")) throw Object.assign(new Error("super administrator access required"), { code: "42501" }); return { rows: [] }; });
    const response = await routes.request(`/users/${targetId}/role`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "admin" }) });
    expect(response.status).toBe(403);
  });
});
