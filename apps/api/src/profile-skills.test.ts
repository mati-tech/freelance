import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createProfileRoutes } from "./profiles.js";

const profileId = "10000000-0000-4000-8000-000000000002";
const userId = "20000000-0000-4000-8000-000000000002";
function authFor(user: string | null): Auth {
  return { api: { getSession: vi.fn().mockResolvedValue(user ? { user: { id: user } } : null) } } as unknown as Auth;
}

describe("professional skills", () => {
  it("returns the curated skill catalog", async () => {
    const rows = [{ id: "skill-1", name: "Product design", slug: "product-design" }];
    const query = vi.fn().mockResolvedValue({ rows });
    const routes = createProfileRoutes({ query } as unknown as Pool, authFor(null));
    const response = await routes.request("/skills");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ skills: rows });
    expect(query.mock.calls[0]?.[0]).toContain("FROM skills ORDER BY name");
  });
  it("returns skills only for public freelancer profiles", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "skill-1", name: "Product design", slug: "product-design" }] });
    const routes = createProfileRoutes({ query } as unknown as Pool, authFor(null));
    const response = await routes.request(`/${profileId}/skills`);
    expect(response.status).toBe(200);
    const sql = query.mock.calls[0]?.[0] as string;
    expect(sql).toContain("p.visibility = 'public'");
    expect(sql).toContain("p.kind IN ('freelancer', 'both')");
  });
  it("requires valid unique skill IDs when saving", async () => {
    const connect = vi.fn();
    const routes = createProfileRoutes({ connect } as unknown as Pool, authFor(userId));
    const invalid = await routes.request("/me/skills", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skillIds: ["not-a-uuid"] }) });
    const duplicate = await routes.request("/me/skills", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skillIds: [profileId, profileId] }) });
    expect(invalid.status).toBe(400);
    expect(duplicate.status).toBe(400);
    expect(connect).not.toHaveBeenCalled();
  });
  it("limits a profile to twenty selected skills", async () => {
    const connect = vi.fn();
    const routes = createProfileRoutes({ connect } as unknown as Pool, authFor(userId));
    const skillIds = Array.from({ length: 21 }, (_, index) =>
      `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
    const response = await routes.request("/me/skills", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skillIds }),
    });
    expect(response.status).toBe(400);
    expect(connect).not.toHaveBeenCalled();
  });

  it("requires authentication for profile skill management", async () => {
    const connect = vi.fn();
    const routes = createProfileRoutes({ connect } as unknown as Pool, authFor(null));
    const response = await routes.request("/me/skills");
    expect(response.status).toBe(401);
    expect(connect).not.toHaveBeenCalled();
  });
});
