import { Hono } from "hono";
import type { Pool } from "pg";
import { getAuthenticatedUserId, isRecord, isUuid, lockJobForMutation, withUserTransaction, type Auth } from "./request-context.js";

const jobColumns = `
  j.id, j.client_profile_id, j.title, j.description, j.status,
  j.budget_min_minor, j.budget_max_minor, j.currency, j.created_at, j.updated_at
`;

function isNullableMinor(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function isCurrency(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && /^[A-Z]{3}$/.test(value));
}

function validBudget(min: number | null, max: number | null, currency: string | null): boolean {
  if (min !== null && max !== null && min > max) return false;
  if (min === null && max === null) return currency === null;
  return currency !== null;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function canTransitionJob(from: string, to: string): boolean {
  const transitions: Record<string, string[]> = {
    draft: ["published", "cancelled"],
    published: ["paused", "cancelled"],
    paused: ["published", "cancelled"],
  };
  return transitions[from]?.includes(to) ?? false;
}

export function createJobRoutes(pool: Pool, auth: Auth) {
  const routes = new Hono();

  routes.get("/", async (context) => {
    const query = context.req.query("q")?.trim() ?? "";
    if (query.length > 100) return context.json({ error: "search_query_too_long" }, 400);
    const requestedLimit = Number(context.req.query("limit") ?? 20);
    const limit = Number.isInteger(requestedLimit) && requestedLimit >= 1
      ? Math.min(requestedLimit, 50)
      : 20;

    const result = await pool.query(
      `SELECT ${jobColumns}, cp.display_name AS client_name
       FROM jobs j
       LEFT JOIN profiles cp ON cp.id = j.client_profile_id
       WHERE j.status = 'published'
         AND ($1 = '' OR j.title ILIKE '%' || $1 || '%' OR j.description ILIKE '%' || $1 || '%')
       ORDER BY j.created_at DESC
       LIMIT $2`,
      [query, limit],
    );
    return context.json({ jobs: result.rows });
  });

  routes.get("/mine", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const result = await withUserTransaction(pool, userId, async (client) => {
      const profile = await client.query(
        "SELECT kind FROM profiles WHERE user_id = app_current_user_id() LIMIT 1",
      );
      if (!profile.rows[0] || !["client", "both"].includes(profile.rows[0].kind)) {
        return { forbidden: true, jobs: [] };
      }
      const jobs = await client.query(
        `SELECT ${jobColumns} FROM jobs j
         WHERE j.client_profile_id = app_current_profile_id()
         ORDER BY j.created_at DESC
         LIMIT 50`,
      );
      return { forbidden: false, jobs: jobs.rows };
    });

    if (result.forbidden) return context.json({ error: "client_profile_required" }, 403);
    return context.json({ jobs: result.jobs });
  });

  routes.get("/:id/proposals", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const jobId = context.req.param("id");
    if (!isUuid(jobId)) return context.json({ error: "invalid_job_id" }, 400);

    const result = await withUserTransaction(pool, userId, async (client) => {
      const job = await client.query(
        "SELECT id FROM jobs WHERE id = $1 AND client_profile_id = app_current_profile_id()",
        [jobId],
      );
      if (!job.rows[0]) return null;
      const proposals = await client.query(
        `SELECT p.id, p.job_id, p.freelancer_profile_id, p.cover_letter,
                p.proposed_amount_minor, p.currency, p.status, p.created_at,
                fp.display_name AS freelancer_name, c.id AS contract_id
         FROM proposals p
         LEFT JOIN profiles fp ON fp.id = p.freelancer_profile_id
         LEFT JOIN contracts c ON c.proposal_id = p.id
         WHERE p.job_id = $1
         ORDER BY p.created_at DESC
         LIMIT 100`,
        [jobId],
      );
      return proposals.rows;
    });

    if (!result) return context.json({ error: "job_not_found" }, 404);
    return context.json({ proposals: result });
  });

  routes.post("/:id/proposals", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const jobId = context.req.param("id");
    if (!isUuid(jobId)) return context.json({ error: "invalid_job_id" }, 400);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)) return context.json({ error: "invalid_proposal" }, 400);
    const coverLetter = body.coverLetter;
    const amount = body.proposedAmountMinor;
    const currency = body.currency;
    if (Object.keys(body).some((key) => !["coverLetter", "proposedAmountMinor", "currency"].includes(key))
      || typeof coverLetter !== "string"
      || coverLetter.trim().length < 30
      || coverLetter.trim().length > 5000
      || typeof amount !== "number"
      || !Number.isSafeInteger(amount)
      || amount < 0
      || typeof currency !== "string"
      || !/^[A-Z]{3}$/.test(currency)) {
      return context.json({ error: "invalid_proposal" }, 400);
    }

    try {
      const proposal = await withUserTransaction(pool, userId, async (client) => {
        const profile = await client.query(
          "SELECT id, kind FROM profiles WHERE user_id = app_current_user_id() LIMIT 1",
        );
        if (!profile.rows[0] || !["freelancer", "both"].includes(profile.rows[0].kind)) {
          return { error: "freelancer_profile_required" as const };
        }

        await lockJobForMutation(client, jobId);
        const job = await client.query(
          "SELECT id, client_profile_id, currency FROM jobs WHERE id = $1 AND status = 'published'",
          [jobId],
        );
        if (!job.rows[0]) return { error: "job_not_found" as const };
        if (job.rows[0].client_profile_id === profile.rows[0].id) {
          return { error: "cannot_apply_to_own_job" as const };
        }
        const jobCurrency = typeof job.rows[0].currency === "string"
          ? job.rows[0].currency.trim()
          : null;
        if (jobCurrency && jobCurrency !== currency) {
          return { error: "proposal_currency_must_match_job" as const };
        }

        const inserted = await client.query(
          `INSERT INTO proposals
             (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency)
           VALUES ($1, app_current_profile_id(), $2, $3, $4)
           RETURNING id, job_id, freelancer_profile_id, cover_letter,
                     proposed_amount_minor, currency, status, created_at`,
          [jobId, coverLetter.trim(), amount, currency],
        );
        return { proposal: inserted.rows[0] };
      });

      if ("error" in proposal) {
        const status = proposal.error === "freelancer_profile_required" ? 403
          : proposal.error === "job_not_found" ? 404 : 400;
        return context.json({ error: proposal.error }, status);
      }
      return context.json({ proposal: proposal.proposal }, 201);
    } catch (error) {
      if (isUniqueViolation(error)) return context.json({ error: "proposal_already_submitted" }, 409);
      throw error;
    }
  });

  routes.get("/:id", async (context) => {
    const jobId = context.req.param("id");
    if (!isUuid(jobId)) return context.json({ error: "invalid_job_id" }, 400);
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);

    const sql = `SELECT ${jobColumns}, cp.display_name AS client_name
      FROM jobs j LEFT JOIN profiles cp ON cp.id = j.client_profile_id
      WHERE j.id = $1 LIMIT 1`;
    const job = userId
      ? await withUserTransaction(pool, userId, async (client) => {
        const result = await client.query(sql, [jobId]);
        return result.rows[0] ?? null;
      })
      : await pool.query(sql, [jobId]).then((result) => result.rows[0] ?? null);
    if (!job) return context.json({ error: "job_not_found" }, 404);
    return context.json({ job });
  });

  routes.post("/", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body)) return context.json({ error: "invalid_job" }, 400);
    const title = body.title;
    const description = body.description;
    const min = body.budgetMinMinor === undefined ? null : body.budgetMinMinor;
    const max = body.budgetMaxMinor === undefined ? null : body.budgetMaxMinor;
    const currency = body.currency === undefined ? null : body.currency;
    if (Object.keys(body).some((key) => !["title", "description", "budgetMinMinor", "budgetMaxMinor", "currency"].includes(key))
      || typeof title !== "string" || title.trim().length < 5 || title.trim().length > 140
      || typeof description !== "string" || description.trim().length < 30 || description.trim().length > 10000
      || !isNullableMinor(min) || !isNullableMinor(max) || !isCurrency(currency)
      || !validBudget(min, max, currency)) {
      return context.json({ error: "invalid_job" }, 400);
    }

    const result = await withUserTransaction(pool, userId, async (client) => {
      const profile = await client.query(
        "SELECT kind FROM profiles WHERE user_id = app_current_user_id() LIMIT 1",
      );
      if (!profile.rows[0] || !["client", "both"].includes(profile.rows[0].kind)) {
        return { error: "client_profile_required" as const };
      }
      const job = await client.query(
        `INSERT INTO jobs (client_profile_id, title, description, budget_min_minor, budget_max_minor, currency)
         VALUES (app_current_profile_id(), $1, $2, $3, $4, $5)
         RETURNING id, client_profile_id, title, description, status,
                   budget_min_minor, budget_max_minor, currency, created_at, updated_at`,
        [title.trim(), description.trim(), min, max, currency],
      );
      return { job: job.rows[0] };
    });

    if ("error" in result) return context.json({ error: result.error }, 403);
    return context.json({ job: result.job }, 201);
  });

  routes.patch("/:id", async (context) => {
    const userId = await getAuthenticatedUserId(auth, context.req.raw.headers);
    if (!userId) return context.json({ error: "unauthorized" }, 401);
    const jobId = context.req.param("id");
    if (!isUuid(jobId)) return context.json({ error: "invalid_job_id" }, 400);

    const body: unknown = await context.req.json().catch(() => null);
    if (!isRecord(body) || Object.keys(body).length === 0) {
      return context.json({ error: "invalid_job_update" }, 400);
    }

    const allowed: Record<string, { column: string; valid: (value: unknown) => boolean }> = {
      title: { column: "title", valid: (value) => typeof value === "string" && value.trim().length >= 5 && value.trim().length <= 140 },
      description: { column: "description", valid: (value) => typeof value === "string" && value.trim().length >= 30 && value.trim().length <= 10000 },
      budgetMinMinor: { column: "budget_min_minor", valid: isNullableMinor },
      budgetMaxMinor: { column: "budget_max_minor", valid: isNullableMinor },
      currency: { column: "currency", valid: isCurrency },
      status: { column: "status", valid: (value) => ["published", "paused", "cancelled"].includes(String(value)) },
    };
    const entries = Object.entries(body);
    if (entries.some(([key, value]) => !allowed[key] || !allowed[key].valid(value))) {
      return context.json({ error: "invalid_job_update" }, 400);
    }

    const hasBudget = ["budgetMinMinor", "budgetMaxMinor", "currency"].some((key) => Object.hasOwn(body, key));
    if (hasBudget) {
      if (!["budgetMinMinor", "budgetMaxMinor", "currency"].every((key) => Object.hasOwn(body, key))
        || !validBudget(body.budgetMinMinor as number | null, body.budgetMaxMinor as number | null, body.currency as string | null)) {
        return context.json({ error: "budget_and_currency_must_be_updated_together" }, 400);
      }
    }

    const result = await withUserTransaction(pool, userId, async (client) => {
      await lockJobForMutation(client, jobId);
      const current = await client.query(
        "SELECT id, status FROM jobs WHERE id = $1 AND client_profile_id = app_current_profile_id() FOR UPDATE",
        [jobId],
      );
      if (!current.rows[0]) return { error: "job_not_found" as const };
      const nextStatus = body.status;
      if (typeof nextStatus === "string" && !canTransitionJob(current.rows[0].status, nextStatus)) {
        return { error: "invalid_job_status_transition" as const };
      }

      const values = entries.map(([key, value]) =>
        (key === "title" || key === "description") && typeof value === "string" ? value.trim() : value,
      );
      const assignments = entries.map(([key], index) => `${allowed[key]!.column} = $${index + 1}`);
      const updated = await client.query(
        `UPDATE jobs SET ${assignments.join(", ")}, updated_at = now()
         WHERE id = $${values.length + 1}
         RETURNING id, client_profile_id, title, description, status,
                   budget_min_minor, budget_max_minor, currency, created_at, updated_at`,
        [...values, jobId],
      );
      return { job: updated.rows[0] };
    });

    if ("error" in result) {
      const status = result.error === "job_not_found" ? 404 : 409;
      return context.json({ error: result.error }, status);
    }
    return context.json({ job: result.job });
  });

  return routes;
}
