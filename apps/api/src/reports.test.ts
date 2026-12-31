import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createReportRoutes } from "./reports.js";

const userId = "20000000-0000-4000-8000-000000000001";
const targetId = "10000000-0000-4000-8000-000000000002";

function harness(handler: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }>, authenticated = true) {
  const client = {
    query: vi.fn((sql: string, values?: unknown[]) => handler(sql, values)),
    release: vi.fn(),
  };
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
  const auth = {
    api: { getSession: vi.fn().mockResolvedValue(authenticated ? { user: { id: userId } } : null) },
  } as unknown as Auth;
  return { routes: createReportRoutes(pool, auth), client };
}

describe("content reports", () => {
  it("requires authentication to submit a report", async () => {
    const { routes } = harness(async () => ({ rows: [] }), false);
    const response = await routes.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "profile", targetId, reason: "spam" }),
    });
    expect(response.status).toBe(401);
  });

  it("validates report targets, reasons, and unknown fields", async () => {
    const { routes, client } = harness(async () => ({ rows: [] }));
    const response = await routes.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "wallet", targetId, reason: "spam", extra: true }),
    });
    expect(response.status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });

  it("creates a report inside the authenticated user transaction", async () => {
    const row = { id: "30000000-0000-4000-8000-000000000001", target_type: "profile", target_id: targetId, status: "open" };
    const { routes, client } = harness(async (sql) => ({ rows: sql.includes("INSERT INTO content_reports") ? [row] : [] }));
    const response = await routes.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "profile", targetId, reason: "scam", details: "This profile is impersonating another professional." }),
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ report: row });
    expect(client.query.mock.calls.some(([sql]) => sql === "BEGIN")).toBe(true);
    expect(client.query.mock.calls.some(([sql]) => sql.includes("app_current_profile_id()"))).toBe(true);
  });

  it("returns only the caller's reports", async () => {
    const { routes, client } = harness(async (sql) => ({ rows: sql.includes("FROM content_reports") ? [{ id: "report-1" }] : [] }));
    const response = await routes.request("/mine");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ reports: [{ id: "report-1" }] });
    expect(client.query.mock.calls.some(([sql]) => sql.includes("reporter_profile_id = app_current_profile_id()"))).toBe(true);
  });

  it("returns an admin moderation queue with the reported content context", async () => {
    const row = { id: "report-1", target_type: "profile", target_summary: "Taylor", target_context: "Product designer" };
    const { routes, client } = harness(async (sql) => ({
      rows: sql.includes("SELECT app_is_admin()") ? [{ is_admin: true }]
        : sql.includes("FROM content_reports r") ? [row] : [],
    }));
    const response = await routes.request("/admin?status=open");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ reports: [row] });
    const queueQuery = client.query.mock.calls.find(([sql]) => sql.includes("FROM content_reports r"))?.[0];
    expect(queueQuery).toContain("LEFT JOIN jobs reported_job");
    expect(queueQuery).toContain("LEFT JOIN reviews reported_review");
    expect(queueQuery).toContain("target_summary");
  });

  it("denies moderation access to non-admin users", async () => {
    const { routes } = harness(async (sql) => ({ rows: sql.includes("app_is_admin()") ? [{ is_admin: false }] : [] }));
    const response = await routes.request("/admin");
    expect(response.status).toBe(403);
  });

  it("lets an allowlisted admin update a report and writes an audit event", async () => {
    const updated = { id: targetId, status: "resolved", moderator_note: "Reviewed and actioned." };
    const { routes, client } = harness(async (sql) => ({
      rows: sql.includes("app_is_admin()") ? [{ is_admin: true }]
        : sql.includes("UPDATE content_reports") ? [updated] : [],
    }));
    const response = await routes.request(`/admin/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved", moderatorNote: "Reviewed and actioned." }),
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ report: updated });
    expect(client.query.mock.calls.some(([sql]) => sql.includes("INSERT INTO audit_events"))).toBe(true);
  });
});
