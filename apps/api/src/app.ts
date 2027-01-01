import { Hono } from "hono";
import { cors } from "hono/cors";
import { Pool } from "pg";
import { createAuth, parseTrustedOrigins, type AuthEnvironment } from "./auth.js";
import { createProfileRoutes } from "./profiles.js";
import { createContractRoutes } from "./contracts.js";
import { createJobRoutes } from "./jobs.js";
import { createProposalRoutes } from "./proposals.js";
import { createReportRoutes } from "./reports.js";
import { createPortfolioRoutes } from "./portfolio.js";
import { createAdminRoutes } from "./admin.js";

export interface AppEnvironment extends AuthEnvironment {
  DATABASE_URL?: string;
  AUTH_DATABASE_URL?: string;
  PUBLIC_SITE_DOMAIN?: string;
  NODE_ENV?: string;
}

function isWithinSiteDomain(hostname: string, siteDomain: string): boolean {
  return hostname === siteDomain || hostname.endsWith(`.${siteDomain}`);
}

function assertProductionAuthOrigins(env: AppEnvironment): void {
  if (!env.AUTH_DATABASE_URL || env.AUTH_DATABASE_URL === env.DATABASE_URL) {
    throw new Error("AUTH_DATABASE_URL must use a separate restricted auth-role connection in production");
  }

  const siteDomain = env.PUBLIC_SITE_DOMAIN?.trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (!siteDomain) {
    throw new Error("PUBLIC_SITE_DOMAIN must be configured before production authentication is enabled");
  }

  const apiUrl = new URL(env.BETTER_AUTH_URL ?? "");
  const frontendUrls = parseTrustedOrigins(env).map((origin) => new URL(origin));
  const allUrls = [apiUrl, ...frontendUrls];
  if (allUrls.some((url) => url.protocol !== "https:" || !isWithinSiteDomain(url.hostname, siteDomain))) {
    throw new Error("Production frontend and API origins must use HTTPS subdomains of PUBLIC_SITE_DOMAIN");
  }

  throw new Error("Production authentication is disabled until email verification and recovery delivery are implemented");
}

export function createApp(
  env: AppEnvironment = {
    FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN,
    FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS,
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_DATABASE_URL: process.env.AUTH_DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    PUBLIC_SITE_DOMAIN: process.env.PUBLIC_SITE_DOMAIN,
    NODE_ENV: process.env.NODE_ENV ?? "production",
  },
) {
  const allowedOrigins = parseTrustedOrigins(env);
  const app = new Hono();
  app.onError((error, context) => {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ACCOUNT_SUSPENDED") {
      return context.json({ error: "account_suspended", message: "This marketplace account is suspended. Contact support if you believe this is a mistake." }, 403);
    }
    throw error;
  });
  const pools: Pool[] = [];

  app.use("*", cors({
    origin: allowedOrigins,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
    maxAge: 600,
  }));

  app.get("/", (context) => context.json({ name: "freelance-api", status: "ok" }));
  app.get("/health", (context) => context.json({ status: "ok" }));

  if (env.NODE_ENV === "production" && env.DATABASE_URL) {
    assertProductionAuthOrigins(env);
  }

  const appPool = env.DATABASE_URL
    ? new Pool({ connectionString: env.DATABASE_URL, max: 10 })
    : null;
  if (appPool) pools.push(appPool);

  const authPool = appPool
    ? new Pool({ connectionString: env.AUTH_DATABASE_URL || env.DATABASE_URL, max: 5 })
    : null;
  if (authPool) pools.push(authPool);

  const auth = authPool ? createAuth(authPool, env) : null;

  app.all("/api/auth/*", (context) => auth
    ? auth.handler(context.req.raw)
    : context.json({ error: "auth_not_configured" }, 503));

  if (appPool && auth) {
    app.route("/api/profiles", createProfileRoutes(appPool, auth));
    app.route("/api/jobs", createJobRoutes(appPool, auth));
    app.route("/api/contracts", createContractRoutes(appPool, auth));
    app.route("/api/proposals", createProposalRoutes(appPool, auth));
    app.route("/api/reports", createReportRoutes(appPool, auth));
    app.route("/api/admin", createAdminRoutes(appPool, auth));
    app.route("/api/portfolio", createPortfolioRoutes(appPool, auth));
  } else {
    app.all("/api/profiles", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/profiles/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/jobs", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/contracts", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/jobs/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/contracts/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/proposals", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/proposals/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/reports", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/reports/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/admin", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/admin/*", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/portfolio", (context) => context.json({ error: "database_not_configured" }, 503));
    app.all("/api/portfolio/*", (context) => context.json({ error: "database_not_configured" }, 503));
  }

  return Object.assign(app, {
    close: async () => Promise.all(pools.map((pool) => pool.end())),
  });
}
