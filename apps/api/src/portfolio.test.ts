import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createPortfolioRoutes } from "./portfolio.js";

const profileId = "10000000-0000-4000-8000-000000000002";
const userId = "20000000-0000-4000-8000-000000000002";
function authFor(user: string | null): Auth {
  return { api: { getSession: vi.fn().mockResolvedValue(user ? { user: { id: user } } : null) } } as unknown as Auth;
}

describe("freelancer portfolio", () => {
  it("returns public portfolio items only through public freelancer profiles", async () => {
    const rows = [{ id: "portfolio-1", title: "Brand refresh" }];
    const query = vi.fn().mockResolvedValue({ rows });
    const routes = createPortfolioRoutes({ query } as unknown as Pool, authFor(null));
    const response = await routes.request(`/public/${profileId}`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ items: rows });
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("p.visibility = 'public'");
    expect(sql).toContain("p.kind IN ('freelancer', 'both')");
    expect(sql).toContain("LIMIT 12");
    expect(values).toEqual([profileId]);
  });
  it("rejects malformed profile IDs before querying", async () => {
    const query = vi.fn();
    const routes = createPortfolioRoutes({ query } as unknown as Pool, authFor(null));
    expect((await routes.request("/public/not-a-uuid")).status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
  it("requires authentication for owner endpoints", async () => {
    const connect = vi.fn();
    const routes = createPortfolioRoutes({ connect } as unknown as Pool, authFor(null));
    expect((await routes.request("/me")).status).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });
  it("rejects non-HTTPS project links and unknown fields", async () => {
    const connect = vi.fn();
    const routes = createPortfolioRoutes({ connect } as unknown as Pool, authFor(userId));
    const insecure = await routes.request("/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Case study", projectUrl: "http://example.com" }) });
    const unknown = await routes.request("/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Case study", isFeatured: true }) });
    expect(insecure.status).toBe(400);
    expect(unknown.status).toBe(400);
    expect(connect).not.toHaveBeenCalled();
  });
  it("rejects project links containing embedded credentials", async () => {
    const routes = createPortfolioRoutes({ connect: vi.fn() } as unknown as Pool, authFor(userId));
    const response = await routes.request("/me", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Case study", projectUrl: "https://user:pass@example.com" }) });
    expect(response.status).toBe(400);
  });
});
