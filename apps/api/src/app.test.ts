import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("API", () => {
  it("returns a healthy response", async () => {
    const response = await createApp().request("/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("allows configured frontend origins with credentials", async () => {
    const response = await createApp({
      FRONTEND_ORIGINS: "https://freelance.example, https://preview.example",
    }).request("/health", {
      headers: { Origin: "https://freelance.example" },
    });

    expect(response.headers.get("access-control-allow-origin")).toBe("https://freelance.example");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("does not grant CORS access to unknown origins", async () => {
    const response = await createApp({
      FRONTEND_ORIGIN: "https://freelance.example",
    }).request("/health", {
      headers: { Origin: "https://attacker.example" },
    });

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("keeps authentication disabled when no database is configured", async () => {
    const app = createApp();
    const authResponse = await app.request("/api/auth/get-session");
    const profileResponse = await app.request("/api/profiles/me");

    expect(authResponse.status).toBe(503);
    expect(profileResponse.status).toBe(503);
    await expect(authResponse.json()).resolves.toEqual({ error: "auth_not_configured" });
  });

  it("requires a separate auth database connection in production", () => {
    expect(() => createApp({
      DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://api.freelance.example",
    })).toThrow("AUTH_DATABASE_URL must be a separate restricted auth-role connection in production");
  });

  it("requires an explicit Better Auth secret and base URL", () => {
    expect(() => createApp({
      DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      AUTH_DATABASE_URL: "postgresql://auth:secret@localhost/app",
    })).toThrow("BETTER_AUTH_SECRET must be configured");
  });
});
