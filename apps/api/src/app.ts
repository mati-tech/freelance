import { Hono } from "hono";
import { cors } from "hono/cors";

export interface AppEnvironment {
  FRONTEND_ORIGIN?: string;
  FRONTEND_ORIGINS?: string;
}

export function createApp(
  env: AppEnvironment = {
    FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN,
    FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS,
  },
) {
  const configuredOrigins = env.FRONTEND_ORIGINS?.trim() || env.FRONTEND_ORIGIN || "http://localhost:3000";
  const allowedOrigins = configuredOrigins.split(",").map((origin) => origin.trim()).filter(Boolean);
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
  return app;
}
