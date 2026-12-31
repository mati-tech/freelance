import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import type { Auth } from "./request-context.js";
import { createProfileRoutes } from "./profiles.js";

describe("public professional directory", () => {
  it("returns public freelancer search results with rating summaries", async () => {
    const rows = [{
      id: "10000000-0000-4000-8000-000000000001",
      display_name: "Taylor",
      headline: "Product designer",
      average_rating: "4.90",
      review_count: 8,
    }];
    const query = vi.fn().mockResolvedValue({ rows });
    const pool = { query } as unknown as Pool;
    const routes = createProfileRoutes(pool, {} as Auth);

    const response = await routes.request("/?q=designer&country=NL&skill=ui-ux-design&page=2");
    const body = await response.json() as { profiles: typeof rows; page: number; pageSize: number };

    expect(response.status).toBe(200);
    expect(body.profiles).toEqual(rows);
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(20);
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("p.visibility = 'public'");
    expect(sql).toContain("p.kind IN ('freelancer', 'both')");
    expect(sql).toContain("s.slug = $3");
    expect(sql).toContain("s.slug = $3");
    expect(values).toEqual(["designer", "NL", "ui-ux-design", 20]);
  });

  it("returns an individual public freelancer profile with its rating summary", async () => {
    const profile = {
      id: "10000000-0000-4000-8000-000000000001",
      display_name: "Taylor",
      headline: "Product designer",
      bio: "I design useful digital products.",
      country_code: "NL",
      average_rating: "4.90",
      review_count: 8,
    };
    const query = vi.fn().mockResolvedValue({ rows: [profile] });
    const routes = createProfileRoutes({ query } as unknown as Pool, {} as Auth);

    const response = await routes.request(`/${profile.id}`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ profile });
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("p.visibility = 'public'");
    expect(sql).toContain("p.kind IN ('freelancer', 'both')");
    expect(values).toEqual([profile.id]);
  });

  it("rejects invalid IDs and hides private or client-only profiles", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const routes = createProfileRoutes({ query } as unknown as Pool, {} as Auth);
    const invalid = await routes.request("/not-a-uuid");
    const hidden = await routes.request("/10000000-0000-4000-8000-000000000001");
    expect(invalid.status).toBe(400);
    expect(hidden.status).toBe(404);
    expect(query).toHaveBeenCalledOnce();
  });

  it("returns reviews only for public freelancer profiles and masks private reviewer names", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "review-1", reviewer_name: "Verified marketplace member" }] });
    const routes = createProfileRoutes({ query } as unknown as Pool, {} as Auth);
    const response = await routes.request("/10000000-0000-4000-8000-000000000001/reviews");
    expect(response.status).toBe(200);
    expect(query).toHaveBeenCalledOnce();
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain("target.visibility = 'public'");
    expect(sql).toContain("ELSE 'Verified marketplace member'");
  });

  it("rejects malformed search filters before querying the database", async () => {
    const query = vi.fn();
    const routes = createProfileRoutes({ query } as unknown as Pool, {} as Auth);

    const response = await routes.request("/?country=Netherlands&page=0");
    expect(response.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
});
