import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("API", () => {
  it("returns a healthy response", async () => {
    const response = await createApp({}).request("/health");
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
    const app = createApp({});
    const authResponse = await app.request("/api/auth/get-session");
    const profileResponse = await app.request("/api/profiles/me");
    const jobsResponse = await app.request("/api/jobs");
    const proposalsResponse = await app.request("/api/proposals/mine");
    const contractsResponse = await app.request("/api/contracts/mine");

    expect(authResponse.status).toBe(503);
    expect(profileResponse.status).toBe(503);
    expect(jobsResponse.status).toBe(503);
    expect(proposalsResponse.status).toBe(503);
    expect(contractsResponse.status).toBe(503);
    await expect(authResponse.json()).resolves.toEqual({ error: "auth_not_configured" });
    await app.close();
  });

  it("requires a separate auth database connection and same-site HTTPS origins in production", () => {
    expect(() => createApp({
      DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      AUTH_DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://api.freelance.example",
      FRONTEND_ORIGINS: "https://app.freelance.example",
      PUBLIC_SITE_DOMAIN: "freelance.example",
      NODE_ENV: "production",
    })).toThrow("AUTH_DATABASE_URL must use a separate restricted auth-role connection");
  });

  it("keeps production auth disabled until email verification and recovery delivery exist", () => {
    expect(() => createApp({
      DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      AUTH_DATABASE_URL: "postgresql://auth:secret@localhost/app",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://api.freelance.example",
      FRONTEND_ORIGINS: "https://app.freelance.example",
      PUBLIC_SITE_DOMAIN: "freelance.example",
      NODE_ENV: "production",
    })).toThrow("Production authentication is disabled until email verification and recovery delivery are implemented");
  });

  it("rejects production auth on GitHub Pages and Render default hostnames", () => {
    expect(() => createApp({
      DATABASE_URL: "postgresql://runtime:secret@localhost/app",
      AUTH_DATABASE_URL: "postgresql://auth:secret@localhost/app",
      BETTER_AUTH_SECRET: "a".repeat(32),
      BETTER_AUTH_URL: "https://freelance-api.onrender.com",
      FRONTEND_ORIGINS: "https://mati-tech.github.io",
      PUBLIC_SITE_DOMAIN: "example.com",
      NODE_ENV: "production",
    })).toThrow("Production frontend and API origins must use HTTPS subdomains");
  });
});
