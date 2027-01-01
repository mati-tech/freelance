import type { Pool, PoolClient } from "pg";
import type { createAuth } from "./auth.js";

export type Auth = ReturnType<typeof createAuth>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return uuidPattern.test(value);
}

export async function getAuthenticatedUserId(auth: Auth, headers: Headers): Promise<string | null> {
  const session = await auth.api.getSession({ headers });
  const userId = session?.user.id;
  return typeof userId === "string" && isUuid(userId) ? userId : null;
}

export async function withUserTransaction<T>(
  pool: Pool,
  userId: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const status = await client.query("SELECT app_is_user_suspended() AS suspended");
    if (status.rows[0]?.suspended) {
      throw Object.assign(new Error("This marketplace account is suspended."), { code: "ACCOUNT_SUSPENDED" });
    }
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function lockJobForMutation(client: PoolClient, jobId: string): Promise<void> {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))",
    [jobId],
  );
}
