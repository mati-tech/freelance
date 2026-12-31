import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

type ContractRow = Record<string, unknown>;
function codeOf(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : null;
}
function actionError(error: unknown): { error: string; status: ContentfulStatusCode } | null {
  const code = codeOf(error);
  if (code === "23505") return { error: "contract_already_exists", status: 409 };
  if (code === "42501") return { error: "not_authorized", status: 403 };
  if (code === "P0002") return { error: "contract_not_found", status: 404 };
  if (code === "23514") return { error: "invalid_contract_state", status: 409 };
  return null;
}
export function createContractRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();
  routes.get("/mine", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const contracts = await withUserTransaction(pool, userId, async (client) => {
      const result = await client.query(
        `SELECT c.id, c.job_id, c.proposal_id, c.client_profile_id, c.freelancer_profile_id,
          c.status, c.agreed_amount_minor, c.currency, c.started_at, c.completed_at,
          c.freelancer_accepted_at, c.client_completed_at, c.freelancer_completed_at,
          c.created_at, j.title AS job_title, cp.display_name AS client_name,
          fp.display_name AS freelancer_name,
          (SELECT count(*)::int FROM reviews r WHERE r.contract_id = c.id
            AND r.reviewer_profile_id = app_current_profile_id()) AS my_review_count
         FROM contracts c JOIN jobs j ON j.id = c.job_id
         JOIN profiles cp ON cp.id = c.client_profile_id
         JOIN profiles fp ON fp.id = c.freelancer_profile_id
         WHERE c.client_profile_id = app_current_profile_id()
            OR c.freelancer_profile_id = app_current_profile_id()
         ORDER BY c.created_at DESC LIMIT 100`,
      );
      return result.rows;
    });
    return context.json({ contracts });
  });
  routes.post("/from-proposal/:proposalId", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const proposalId = context.req.param("proposalId");
    if (!isUuid(proposalId)) return context.json({ error: "invalid_proposal_id" }, 400);
    try {
      const contract = await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(
          "WITH created AS MATERIALIZED (SELECT create_contract_from_accepted_proposal($1) AS contract_row) SELECT (contract_row).* FROM created",
          [proposalId],
        );
        return result.rows[0] as ContractRow;
      });
      return context.json({ contract }, 201);
    } catch (error) {
      const mapped = actionError(error);
      if (mapped) return context.json({ error: mapped.error }, mapped.status);
      throw error;
    }
  });
  routes.post("/:id/accept", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const id = context.req.param("id");
    if (!isUuid(id)) return context.json({ error: "invalid_contract_id" }, 400);
    try {
      const contract = await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(
          "WITH changed AS MATERIALIZED (SELECT accept_contract($1) AS contract_row) SELECT (contract_row).* FROM changed",
          [id],
        );
        return result.rows[0] as ContractRow;
      });
      return context.json({ contract });
    } catch (error) {
      const mapped = actionError(error);
      if (mapped) return context.json({ error: mapped.error }, mapped.status);
      throw error;
    }
  });
  routes.post("/:id/confirm-completion", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const id = context.req.param("id");
    if (!isUuid(id)) return context.json({ error: "invalid_contract_id" }, 400);
    try {
      const contract = await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(
          "WITH changed AS MATERIALIZED (SELECT confirm_contract_completion($1) AS contract_row) SELECT (contract_row).* FROM changed",
          [id],
        );
        return result.rows[0] as ContractRow;
      });
      return context.json({ contract });
    } catch (error) {
      const mapped = actionError(error);
      if (mapped) return context.json({ error: mapped.error }, mapped.status);
      throw error;
    }
  });
  routes.post("/:id/reviews", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const id = context.req.param("id");
    if (!isUuid(id)) return context.json({ error: "invalid_contract_id" }, 400);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).some((key) => !["rating", "comment"].includes(key))
      || !Number.isInteger(body.rating) || Number(body.rating) < 1 || Number(body.rating) > 5
      || (body.comment !== undefined && body.comment !== null
        && (typeof body.comment !== "string" || body.comment.trim().length > 2000))) {
      return context.json({ error: "invalid_review" }, 400);
    }
    try {
      const review = await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(
          "WITH created AS MATERIALIZED (SELECT create_contract_review($1, $2::smallint, $3) AS review_row) SELECT (review_row).* FROM created",
          [id, body.rating, body.comment ?? null],
        );
        return result.rows[0] as Record<string, unknown>;
      });
      return context.json({ review }, 201);
    } catch (error) {
      if (codeOf(error) === "23505") return context.json({ error: "review_already_submitted" }, 409);
      const mapped = actionError(error);
      if (mapped) return context.json({ error: mapped.error }, mapped.status);
      throw error;
    }
  });
  return routes;
}
