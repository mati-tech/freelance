import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const databaseConfigured = Boolean(process.env.TEST_DATABASE_URL);
const testSecret = "ci-only-secret-for-tests-32-characters-min";
const frontendOrigin = "http://localhost:3000";

describe.skipIf(!databaseConfigured)("Better Auth and profile integration", () => {
  const email = `test-${randomUUID()}@example.test`;
  const password = "Freelance-Test-Password-123!";
  const app = createApp({
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_DATABASE_URL: process.env.AUTH_DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || testSecret,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL || "http://localhost:4000",
    FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS || frontendOrigin,
  });

  beforeAll(async () => {
    const health = await app.request("/health");
    expect(health.status).toBe(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it("signs up, creates a protected profile, rejects role tampering, updates and signs out", async () => {
    const signup = await app.request("http://localhost:4000/api/auth/sign-up/email", {
      method: "POST",
      headers: {
        Origin: frontendOrigin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Integration User", email, password }),
    });

    expect(signup.status).toBe(200);
    const headersWithCookies = signup.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = headersWithCookies.getSetCookie?.() ?? [signup.headers.get("set-cookie") ?? ""];
    const sessionCookie = setCookies
      .map((value) => value.split(";")[0])
      .find((value) => value.includes("session_token="));
    expect(sessionCookie).toBeTruthy();

    const cookieHeaders = {
      Origin: frontendOrigin,
      Cookie: sessionCookie ?? "",
      "Content-Type": "application/json",
    };

    const created = await app.request("http://localhost:4000/api/profiles/", {
      method: "POST",
      headers: cookieHeaders,
      body: JSON.stringify({ kind: "freelancer", displayName: "Integration User" }),
    });
    expect(created.status).toBe(201);

    const tamper = await app.request("http://localhost:4000/api/profiles/me", {
      method: "PATCH",
      headers: cookieHeaders,
      body: JSON.stringify({ kind: "client" }),
    });
    expect(tamper.status).toBe(400);

    const updated = await app.request("http://localhost:4000/api/profiles/me", {
      method: "PATCH",
      headers: cookieHeaders,
      body: JSON.stringify({
        displayName: "Updated Integration User",
        headline: "Independent engineer",
        hourlyRateMinor: 8500,
        currency: "EUR",
      }),
    });
    expect(updated.status).toBe(200);
    const updatedBody = await updated.json() as { profile: { display_name: string; kind: string } };
    expect(updatedBody.profile.display_name).toBe("Updated Integration User");
    expect(updatedBody.profile.kind).toBe("freelancer");

    const signout = await app.request("http://localhost:4000/api/auth/sign-out", {
      method: "POST",
      headers: cookieHeaders,
    });
    expect(signout.status).toBe(200);

    const afterSignout = await app.request("http://localhost:4000/api/profiles/me", {
      headers: cookieHeaders,
    });
    expect(afterSignout.status).toBe(401);
  });
});
