import { betterAuth } from "better-auth";
import type { Pool } from "pg";

export interface AuthEnvironment {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  FRONTEND_ORIGIN?: string;
  FRONTEND_ORIGINS?: string;
}

export function parseTrustedOrigins(env: AuthEnvironment): string[] {
  const configured = env.FRONTEND_ORIGINS?.trim()
    || env.FRONTEND_ORIGIN
    || "http://localhost:3000";
  return configured.split(",").map((origin) => origin.trim()).filter(Boolean);
}

export function createAuth(pool: Pool, env: AuthEnvironment) {
  const secret = env.BETTER_AUTH_SECRET?.trim();
  const baseURL = env.BETTER_AUTH_URL?.trim();

  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be configured with at least 32 characters");
  }
  if (!baseURL) {
    throw new Error("BETTER_AUTH_URL must be configured when DATABASE_URL is set");
  }

  return betterAuth({
    appName: "Freelance",
    baseURL,
    secret,
    database: pool,
    trustedOrigins: parseTrustedOrigins(env),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    advanced: {
      database: {
        generateId: "uuid",
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
  });
}
