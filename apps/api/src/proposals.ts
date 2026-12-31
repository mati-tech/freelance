import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, lockJobForMutation, withUserTransaction, type Auth } from "./request-context.js";

type ProposalPatchResult = { proposal: Record<string, unknown> } | { error: "proposal_not_found" | "invalid_proposal_status_transition" | "job_not_open_for_decisions" };

export function createProposalRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();

  routes.get("/mine", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const result = await withUserTransaction(pool, userId, async (client) => {
      const profile = await client.query(
        "SELECT kind FROM profiles WHERE user_id = app_current_user_id() LIMIT 1",
      );
      if (!profile.rows[0] || !["freelancer", "both"].includes(profile.rows[0].kind)) {
        return { forbidden: true, proposals: [] };
      }
      const proposals = await client.query(
        `SELECT p.id, p.job_id, p.freelancer_profile_id, p.cover_letter,
                p.proposed_amount_minor, p.currency, p.status, p.created_at, p.updated_at,
                j.title AS job_title, j.status AS job_status
         FROM proposals p
         JOIN jobs j ON j.id = p.job_id
         WHERE p.freelancer_profile_id = app_current_profile_id()
         ORDER BY p.created_at DESC
         LIMIT 100`,
      );
      return { forbidden: false, proposals: proposals.rows };
    });

    if (result.forbidden) return context.json({ error: "freelancer_profile_required" }, 403);
    return context.json({ proposals: result.proposals });
  });

  routes.patch("/:id", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const proposalId = context.req.param("id");
    if (!isUuid(proposalId)) return context.json({ error: "invalid_proposal_id" }, 400);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)
      || Object.keys(body).length !== 1
      || Object.keys(body)[0] !== "status"
      || typeof body.status !== "string"
      || !["shortlisted", "accepted", "rejected", "withdrawn"].includes(body.status)) {
      return context.json({ error: "invalid_proposal_status" }, 400);
    }
    const nextStatus = body.status;

    let result: ProposalPatchResult;
    try {
      result = await withUserTransaction<ProposalPatchResult>(pool, userId, async (client) => {
        // Read the proposal to identify its job, then lock the job before the proposal.
        // This serializes decisions for a job and avoids competing acceptances deadlocking.
        const reference = await client.query(
          "SELECT job_id FROM proposals WHERE id = $1",
          [proposalId],
        );
        if (!reference.rows[0]) return { error: "proposal_not_found" as const };

        await lockJobForMutation(client, reference.rows[0].job_id);
        const job = await client.query(
          `SELECT id, client_profile_id, status::text AS job_status
           FROM jobs WHERE id = $1`,
          [reference.rows[0].job_id],
        );
        if (!job.rows[0]) return { error: "proposal_not_found" as const };

        const current = await client.query(
          `SELECT id, job_id, freelancer_profile_id, status::text AS status
           FROM proposals WHERE id = $1 FOR UPDATE`,
          [proposalId],
        );
        const row = current.rows[0];
        if (!row) return { error: "proposal_not_found" as const };

        const actor = await client.query("SELECT app_current_profile_id() AS current_profile_id");
        const currentProfileId = actor.rows[0]?.current_profile_id;
        const isClient = currentProfileId === job.rows[0].client_profile_id;
        const isFreelancer = currentProfileId === row.freelancer_profile_id;

        if (isClient) {
          if (!["submitted", "shortlisted"].includes(row.status)
            || !["shortlisted", "accepted", "rejected"].includes(nextStatus)) {
            return { error: "invalid_proposal_status_transition" as const };
          }
          if (nextStatus !== "rejected" && job.rows[0].job_status !== "published") {
            return { error: "job_not_open_for_decisions" as const };
          }
        } else if (isFreelancer) {
          if (!["submitted", "shortlisted"].includes(row.status) || nextStatus !== "withdrawn") {
            return { error: "invalid_proposal_status_transition" as const };
          }
        } else {
          return { error: "proposal_not_found" as const };
        }

        const updated = await client.query(
          `UPDATE proposals SET status = $1, updated_at = now()
           WHERE id = $2
           RETURNING id, job_id, freelancer_profile_id, cover_letter,
                     proposed_amount_minor, currency, status, created_at, updated_at`,
          [nextStatus, proposalId],
        );
        return { proposal: updated.rows[0] };
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error
        && (error.code === "23505" || error.code === "23514")) {
        return context.json({ error: "invalid_proposal_status_transition" }, 409);
      }
      throw error;
    }

    if ("error" in result) {
      const status = result.error === "proposal_not_found" ? 404 : 409;
      return context.json({ error: result.error }, status);
    }
    return context.json({ proposal: result.proposal });
  });

  return routes;
}
