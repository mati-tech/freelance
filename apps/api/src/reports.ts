import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

const targetTypes = new Set(["profile", "job", "review"]);
const reasons = new Set(["spam", "scam", "harassment", "inappropriate", "impersonation", "other"]);
const statuses = new Set(["open", "reviewing", "resolved", "dismissed"]);

function postgresCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}

export function createReportRoutes(pool: Pool, auth: Auth): Hono {
  const routes = new Hono();

  routes.post("/", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)
      || Object.keys(body).some((key) => !["targetType", "targetId", "reason", "details"].includes(key))
      || typeof body.targetType !== "string" || !targetTypes.has(body.targetType)
      || typeof body.targetId !== "string" || !isUuid(body.targetId)
      || typeof body.reason !== "string" || !reasons.has(body.reason)
      || (body.details !== undefined && body.details !== null
        && (typeof body.details !== "string" || body.details.trim().length > 2000))) {
      return context.json({ error: "invalid_report" }, 400);
    }

    try {
      const report = await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(
          `INSERT INTO content_reports (reporter_profile_id, target_type, target_id, reason, details)
           VALUES (app_current_profile_id(), $1::content_report_target, $2, $3::content_report_reason, $4)
           RETURNING id, target_type, target_id, reason, details, status, created_at`,
          [body.targetType, body.targetId, body.reason, typeof body.details === "string" ? body.details.trim() || null : null],
        );
        return result.rows[0];
      });
      return context.json({ report }, 201);
    } catch (error) {
      if (postgresCode(error) === "23505") return context.json({ error: "report_already_open" }, 409);
      if (postgresCode(error) === "23514") return context.json({ error: "reported_content_unavailable" }, 404);
      throw error;
    }
  });

  routes.get("/mine", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const result = await withUserTransaction(pool, userId, async (client) => client.query(
      `SELECT id, target_type, target_id, reason, details, status, moderator_note, created_at, updated_at
       FROM content_reports
       WHERE reporter_profile_id = app_current_profile_id()
       ORDER BY created_at DESC LIMIT 50`,
    ));
    return context.json({ reports: result.rows });
  });

  routes.get("/admin", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const status = context.req.query("status") ?? "";
    if (status && !statuses.has(status)) return context.json({ error: "invalid_status" }, 400);
    const result = await withUserTransaction(pool, userId, async (client) => {
      const admin = await client.query("SELECT app_is_admin() AS is_admin");
      if (!admin.rows[0]?.is_admin) return { forbidden: true, reports: [] };
      const reports = await client.query(
        `SELECT r.id, r.reporter_profile_id, reporter.display_name AS reporter_name,
                r.target_type, r.target_id, r.reason, r.details, r.status, r.moderator_note,
                r.reviewed_by_profile_id, r.created_at, r.updated_at,
                CASE r.target_type
                  WHEN 'profile' THEN reported_profile.display_name
                  WHEN 'job' THEN reported_job.title
                  WHEN 'review' THEN 'Review of ' || COALESCE(reviewee.display_name, 'marketplace member')
                END AS target_summary,
                CASE r.target_type
                  WHEN 'profile' THEN reported_profile.headline
                  WHEN 'job' THEN left(reported_job.description, 240)
                  WHEN 'review' THEN concat(reported_review.rating, ' stars — ', COALESCE(reported_review.comment, ''))
                END AS target_context
         FROM content_reports r
         JOIN profiles reporter ON reporter.id = r.reporter_profile_id
         LEFT JOIN profiles reported_profile ON r.target_type = 'profile' AND reported_profile.id = r.target_id
         LEFT JOIN jobs reported_job ON r.target_type = 'job' AND reported_job.id = r.target_id
         LEFT JOIN reviews reported_review ON r.target_type = 'review' AND reported_review.id = r.target_id
         LEFT JOIN profiles reviewee ON reviewee.id = reported_review.reviewee_profile_id
         WHERE ($1::text = '' OR r.status::text = $1)
         ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
                  r.created_at ASC
         LIMIT 100`,
        [status],
      );
      return { forbidden: false, reports: reports.rows };
    });
    if (result.forbidden) return context.json({ error: "forbidden" }, 403);
    return context.json({ reports: result.reports });
  });

  routes.patch("/admin/:id", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const reportId = context.req.param("id");
    if (!isUuid(reportId)) return context.json({ error: "invalid_report_id" }, 400);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)
      || Object.keys(body).some((key) => !["status", "moderatorNote"].includes(key))
      || typeof body.status !== "string"
      || !["reviewing", "resolved", "dismissed"].includes(body.status)
      || (body.moderatorNote !== undefined && body.moderatorNote !== null
        && (typeof body.moderatorNote !== "string" || body.moderatorNote.trim().length > 2000))) {
      return context.json({ error: "invalid_moderation_update" }, 400);
    }

    const result = await withUserTransaction(pool, userId, async (client) => {
      const admin = await client.query("SELECT app_is_admin() AS is_admin");
      if (!admin.rows[0]?.is_admin) return { forbidden: true, report: null };
      const updated = await client.query(
        `UPDATE content_reports
         SET status = $2::content_report_status,
             moderator_note = $3,
             reviewed_by_profile_id = CASE WHEN $2 IN ('resolved', 'dismissed')
               THEN app_current_profile_id() ELSE NULL END,
             updated_at = now()
         WHERE id = $1 AND status IN ('open', 'reviewing')
         RETURNING id, status, moderator_note, reviewed_by_profile_id, updated_at`,
        [reportId, body.status, typeof body.moderatorNote === "string" ? body.moderatorNote.trim() || null : null],
      );
      if (!updated.rows[0]) return { forbidden: false, report: null };
      await client.query(
        `INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, 'content_report.moderated', 'content_report', $2, jsonb_build_object('status', $3))`,
        [userId, reportId, body.status],
      );
      return { forbidden: false, report: updated.rows[0] };
    });
    if (result.forbidden) return context.json({ error: "forbidden" }, 403);
    if (!result.report) return context.json({ error: "report_not_found_or_closed" }, 404);
    return context.json({ report: result.report });
  });

  return routes;
}
