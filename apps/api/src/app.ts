import { Hono } from "hono";
import { cors } from "hono/cors";
import { Pool } from "pg";
import { createAuth, parseTrustedOrigins, type AuthEnvironment } from "./auth.js";
import { createProfileRoutes } from "./profiles.js";

export interface AppEnvironment extends AuthEnvironment {
  DATABASE_URL?: string;
  AUTH_DATABASE_URL?: string;
  NODE_ENV?: string;
}

export function createApp(
  env: AppEnvironment = {
    FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN,
    FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS,
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_DATABASE_URL: process.env.AUTH_DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    NODE_ENV: process.env.NODE_ENV,
  },
) {
  const allowedOrigins = parseTrustedOrigins(env);
  const app = new Hono();

  app.use("*", cors({
    origin: allowedOrigins,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
    maxAge: 600,
  }));

  app.get("/", (context) => context.json({ name: "freelance-api", status: "ok" }));
  app.get("/health", (context) => context.json({ status: "ok" }));

  if (env.NODE_ENV === "production" && env.DATABASE_URL && !env.AUTH_DATABASE_URL) {
    throw new Error("AUTH_DATABASE_URL must be a separate restricted auth-role connection in production");
  }

  const appPool = env.DATABASE_URL
    ? new Pool({ connectionString: env.DATABASE_URL, max: 10 })
    : null;
  const authPool = appPool
    ? new Pool({ connectionString: env.AUTH_DATABASE_URL || env.DATABASE_URL, max: 5 })
    : null;
  const auth = authPool ? createAuth(authPool, env) : null;

  app.all("/api/auth/*", (context) => auth
    ? auth.handler(context.req.raw)
    : context.json({ error: "auth_not_configured" }, 503));

  if (appPool && auth) {
    app.route("/api/profiles", createProfileRoutes(appPool, auth));
  } else {
    app.all("/api/profiles/*", (context) => context.json({ error: "database_not_configured" }, 503));
  }

  return app;
}
