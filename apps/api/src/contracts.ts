import { Hono, type Context } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, withUserTransaction, type Auth } from "./request-context.js";

type Contract = Record<string, unknown>;
function postgresCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : undefined;
}

export function createContractRoutes(pool: Pool, auth: Auth): Hono {
  const routes = new Hono();

  routes.get("/mine", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const result = await withUserTransaction(pool, userId, async (client) => client.query(
      `SELECT c.id, c.job_id, c.proposal_id, c.client_profile_id, c.freelancer_profile_id,
              c.status::text AS status, c.agreed_amount_minor, c.currency, c.started_at,
              c.completed_at, c.client_completed_at, c.freelancer_completed_at, c.created_at,
              j.title AS job_title, client.display_name AS client_name,
              freelancer.display_name AS freelancer_name,
              CASE WHEN c.client_profile_id = app_current_profile_id()
                THEN 'client' ELSE 'freelancer' END AS viewer_role,
              EXISTS (
                SELECT 1 FROM reviews r
                WHERE r.contract_id = c.id
                  AND r.reviewer_profile_id = app_current_profile_id()
              ) AS has_review
       FROM contracts c
       JOIN jobs j ON j.id = c.job_id
       LEFT JOIN profiles client ON client.id = c.client_profile_id
       LEFT JOIN profiles freelancer ON freelancer.id = c.freelancer_profile_id
       WHERE c.client_profile_id = app_current_profile_id()
          OR c.freelancer_profile_id = app_current_profile_id()
       ORDER BY c.created_at DESC
       LIMIT 100`,
    ));
    if ("error" in result) return context.json({ error: result.error }, 503);
    return context.json({ contracts: result.rows });
  });

  routes.post("/", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || typeof body.proposalId !== "string" || !isUuid(body.proposalId)) {
      return context.json({ error: "invalid_request" }, 400);
    }
    const proposalId = body.proposalId;

    try {
      const result = await withUserTransaction(pool, userId, async (client) => {
        const proposal = await client.query(
          `SELECT p.id
           FROM proposals p
           JOIN jobs j ON j.id = p.job_id
           WHERE p.id = $1 AND j.client_profile_id = app_current_profile_id()`,
          [proposalId],
        );
        if (!proposal.rows[0]) return { error: "proposal_not_found" as const };
        const created = await client.query(
          "SELECT created.* FROM app_create_contract_from_accepted_proposal($1) AS created",
          [proposalId],
        );
        return { contract: created.rows[0] as Contract };
      });
      if ("error" in result) return context.json({ error: result.error }, 404);
      return context.json({ contract: result.contract }, 201);
    } catch (error) {
      if (postgresCode(error) === "23505") {
        return context.json({ error: "contract_already_exists_for_job" }, 409);
      }
      if (postgresCode(error) === "23514") {
        return context.json({ error: "proposal_not_ready_for_contract" }, 409);
      }
      throw error;
    }
  });

  routes.get("/:id/fee-quotes", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const contractId = context.req.param("id");
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);

    const result = await withUserTransaction(pool, userId, async (client) => client.query(
      `SELECT id, contract_id, payer_profile_id, side, network, network_environment, contract_amount_minor,
              fee_base_minor, fee_rate_basis_points, fiat_fee_minor, currency,
              fiat_decimals, token_symbol, token_contract, token_decimals,
              rate_numerator::text AS rate_numerator,
              rate_denominator::text AS rate_denominator,
              rate_source, rate_observed_at,
              token_amount_atomic::text AS token_amount_atomic,
              fiat_rounding, token_rounding, quoted_at, expires_at,
              status::text AS status, accepted_at, created_at
       FROM fee_quotes
       WHERE contract_id = $1 AND payer_profile_id = app_current_profile_id()
       ORDER BY created_at DESC
       LIMIT 20`,
      [contractId],
    ));
    if ("error" in result) return context.json({ error: result.error }, 503);
    return context.json({ feeQuotes: result.rows });
  });

  routes.post("/:id/fee-quotes/:quoteId/accept", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const contractId = context.req.param("id");
    const quoteId = context.req.param("quoteId");
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);
    if (!isUuid(quoteId)) return context.json({ error: "invalid_fee_quote_id" }, 400);

    try {
      const result = await withUserTransaction(pool, userId, async (client) => {
        const visible = await client.query(
          `SELECT id FROM fee_quotes
           WHERE id = $1 AND contract_id = $2
             AND payer_profile_id = app_current_profile_id()`,
          [quoteId, contractId],
        );
        if (!visible.rows[0]) return { error: "fee_quote_not_found" as const };
        const accepted = await client.query(
          "SELECT accepted.* FROM app_accept_fee_quote($1) AS accepted",
          [quoteId],
        );
        return { feeQuote: accepted.rows[0] as Contract };
      });
      if ("error" in result) return context.json({ error: result.error }, 404);
      return context.json({ feeQuote: result.feeQuote });
    } catch (error) {
      if (postgresCode(error) === "23514") {
        return context.json({ error: "fee_quote_expired_or_unavailable" }, 409);
      }
      if (postgresCode(error) === "23505") {
        return context.json({ error: "fee_ledger_already_exists" }, 409);
      }
      if (postgresCode(error) === "42501") {
        return context.json({ error: "fee_quote_not_found" }, 404);
      }
      throw error;
    }
  });

  routes.get("/:id/reviews", async (context) => {
    const contractId = context.req.param("id");
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);
    const result = await pool.query(
      `SELECT r.id, r.contract_id, r.reviewer_profile_id, r.reviewee_profile_id,
              r.rating, r.comment, r.created_at, reviewer.display_name AS reviewer_name
       FROM reviews r
       LEFT JOIN profiles reviewer ON reviewer.id = r.reviewer_profile_id
       WHERE r.contract_id = $1
       ORDER BY r.created_at ASC`,
      [contractId],
    );
    return context.json({ reviews: result.rows });
  });

  routes.get("/:id", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const contractId = context.req.param("id");
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);

    const result = await withUserTransaction(pool, userId, async (client) => client.query(
      `SELECT c.id, c.job_id, c.proposal_id, c.client_profile_id, c.freelancer_profile_id,
              c.status::text AS status, c.agreed_amount_minor, c.currency, c.started_at,
              c.completed_at, c.client_completed_at, c.freelancer_completed_at, c.created_at,
              j.title AS job_title, client.display_name AS client_name,
              freelancer.display_name AS freelancer_name,
              CASE WHEN c.client_profile_id = app_current_profile_id()
                THEN 'client' ELSE 'freelancer' END AS viewer_role,
              EXISTS (
                SELECT 1 FROM reviews r
                WHERE r.contract_id = c.id
                  AND r.reviewer_profile_id = app_current_profile_id()
              ) AS has_review
       FROM contracts c
       JOIN jobs j ON j.id = c.job_id
       LEFT JOIN profiles client ON client.id = c.client_profile_id
       LEFT JOIN profiles freelancer ON freelancer.id = c.freelancer_profile_id
       WHERE c.id = $1
         AND (c.client_profile_id = app_current_profile_id()
           OR c.freelancer_profile_id = app_current_profile_id())`,
      [contractId],
    ));
    if ("error" in result) return context.json({ error: result.error }, 503);
    if (!result.rows[0]) return context.json({ error: "contract_not_found" }, 404);
    return context.json({ contract: result.rows[0] });
  });

  async function callContractFunction(
    context: Context,
    contractId: string,
    functionName: "app_accept_contract" | "app_cancel_pending_contract" | "app_confirm_contract_completion",
  ) {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);

    try {
      const result = await withUserTransaction(pool, userId, async (client) => {
        const visible = await client.query("SELECT id FROM contracts WHERE id = $1", [contractId]);
        if (!visible.rows[0]) return { error: "contract_not_found" as const };
        const updated = await client.query(
          `SELECT updated.* FROM ${functionName}($1) AS updated`,
          [contractId],
        );
        return { contract: updated.rows[0] as Contract };
      });
      if ("error" in result) return context.json({ error: result.error }, 404);
      return context.json({ contract: result.contract });
    } catch (error) {
      if (postgresCode(error) === "23514") {
        return context.json({ error: "invalid_contract_transition" }, 409);
      }
      throw error;
    }
  }

  routes.post("/:id/accept", (context) =>
    callContractFunction(context, context.req.param("id"), "app_accept_contract"));
  routes.post("/:id/cancel", (context) =>
    callContractFunction(context, context.req.param("id"), "app_cancel_pending_contract"));
  routes.post("/:id/complete", (context) =>
    callContractFunction(context, context.req.param("id"), "app_confirm_contract_completion"));

  routes.post("/:id/reviews", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const contractId = context.req.param("id");
    if (!isUuid(contractId)) return context.json({ error: "invalid_contract_id" }, 400);
    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || typeof body.rating !== "number" || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5
      || (body.comment !== undefined && body.comment !== null
        && (typeof body.comment !== "string" || body.comment.length > 2000))) {
      return context.json({ error: "invalid_review" }, 400);
    }

    try {
      const result = await withUserTransaction(pool, userId, async (client) => {
        const contract = await client.query(
          `SELECT id, status::text AS status, client_profile_id, freelancer_profile_id
           FROM contracts
           WHERE id = $1
             AND (client_profile_id = app_current_profile_id()
               OR freelancer_profile_id = app_current_profile_id())`,
          [contractId],
        );
        const row = contract.rows[0];
        if (!row) return { error: "contract_not_found" as const };
        if (row.status !== "completed") return { error: "contract_not_completed" as const };

        const actor = await client.query("SELECT app_current_profile_id() AS profile_id");
        const reviewerId = actor.rows[0]?.profile_id as string | undefined;
        const revieweeId = reviewerId === row.client_profile_id
          ? row.freelancer_profile_id
          : reviewerId === row.freelancer_profile_id ? row.client_profile_id : null;
        if (!reviewerId || !revieweeId) return { error: "contract_not_found" as const };

        const inserted = await client.query(
          `INSERT INTO reviews (
             contract_id, reviewer_profile_id, reviewee_profile_id, rating, comment
           ) VALUES ($1, $2, $3, $4, $5)
           RETURNING id, contract_id, reviewer_profile_id, reviewee_profile_id,
                     rating, comment, created_at`,
          [contractId, reviewerId, revieweeId, body.rating, typeof body.comment === "string" ? body.comment.trim() || null : null],
        );
        return { review: inserted.rows[0] as Contract };
      });
      if ("error" in result) {
        if (result.error === "contract_not_found") return context.json({ error: result.error }, 404);
        return context.json({ error: result.error }, 409);
      }
      return context.json({ review: result.review }, 201);
    } catch (error) {
      if (postgresCode(error) === "23505") {
        return context.json({ error: "review_already_submitted" }, 409);
      }
      throw error;
    }
  });

  return routes;
}
