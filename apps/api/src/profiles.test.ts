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

    const response = await routes.request("/?q=designer&country=NL&page=2");
    const body = await response.json() as { profiles: typeof rows; page: number; pageSize: number };

    expect(response.status).toBe(200);
    expect(body.profiles).toEqual(rows);
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(20);
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("p.visibility = 'public'");
    expect(sql).toContain("p.kind IN ('freelancer', 'both')");
    expect(values).toEqual(["designer", "NL", 20]);
  });

  it("rejects malformed search filters before querying the database", async () => {
    const query = vi.fn();
    const routes = createProfileRoutes({ query } as unknown as Pool, {} as Auth);

    const response = await routes.request("/?country=Netherlands&page=0");
    expect(response.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });
});
