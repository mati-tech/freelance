import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("./migrations/0001_initial_schema.sql", import.meta.url),
  "utf8",
);
const authMigration = readFileSync(
  new URL("./migrations/0003_better_auth.sql", import.meta.url),
  "utf8",
);
const jobsMigration = readFileSync(
  new URL("./migrations/0004_job_proposal_invariants.sql", import.meta.url),
  "utf8",
);
const reportsMigration = readFileSync(
  new URL("./migrations/0007_content_reports.sql", import.meta.url),
  "utf8",
);
const contractsMigration = readFileSync(
  new URL("./migrations/0005_contract_lifecycle.sql", import.meta.url),
  "utf8",
);

describe("database migrations", () => {
  it("creates the marketplace domains and financial ledger tables", () => {
    for (const table of [
      "profiles", "skills", "profile_skills", "jobs", "proposals",
      "contracts", "payment_intents", "chain_transactions", "fee_ledger",
      "reviews", "audit_events",
    ]) {
      expect(migration).toContain(`CREATE TABLE ${table} (`);
    }
  });

  it("enables row-level security on every marketplace table", () => {
    for (const table of [
      "profiles", "skills", "profile_skills", "jobs", "proposals",
      "contracts", "payment_intents", "chain_transactions", "fee_ledger",
      "reviews", "audit_events",
    ]) {
      expect(migration).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  });

  it("keeps payment and ledger writes behind the trusted service context", () => {
    for (const table of ["contracts", "payment_intents", "chain_transactions", "fee_ledger"]) {
      expect(migration).toContain(`${table}_service_write`);
    }
    expect(migration).toContain("app_is_service()");
    expect(migration).toContain("UNIQUE (network, transaction_hash, event_index)");
    expect(migration).toContain("UNIQUE (contract_id, side)");
  });

  it("enforces core marketplace invariants in Postgres", () => {
    expect(migration).toContain("UNIQUE (job_id, freelancer_profile_id)");
    expect(migration).toContain("CHECK (rating BETWEEN 1 AND 5)");
    expect(migration).toContain("fee_rate_basis_points integer NOT NULL DEFAULT 300");
    expect(migration).toContain("CHECK (fee_rate_basis_points BETWEEN 0 AND 10000)");
    expect(migration).toContain("CHECK (client_profile_id <> freelancer_profile_id)");
    expect(migration).toContain("app_current_profile_kind()");
    expect(migration).toContain("app_current_profile_kind() IN ('client', 'both')");
    expect(migration).toContain("app_current_profile_kind() IN ('freelancer', 'both')");
  });

  it("creates UUID-backed Better Auth tables and links profiles to auth users", () => {
    for (const table of ['"user"', '"session"', '"account"', '"verification"']) {
      expect(authMigration).toContain(`CREATE TABLE ${table}`);
    }
    expect(authMigration).toContain('"id" uuid PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(authMigration).toContain('REFERENCES "user" ("id") ON DELETE CASCADE');
    expect(authMigration).toContain('ADD CONSTRAINT profiles_user_id_fkey');
  });
  it("enforces a single accepted proposal and server-owned status transitions", () => {
    expect(jobsMigration).toContain("proposals_one_accepted_per_job_idx");
    expect(jobsMigration).toContain("enforce_job_status_transition");
    expect(jobsMigration).toContain("app_is_profile_party");
    expect(jobsMigration).toContain("app_has_proposal_for_job");
    expect(jobsMigration).toContain("enforce_proposal_status_transition");
    expect(jobsMigration).toContain("close_job_after_proposal_acceptance");
    expect(jobsMigration).toContain("SET status = 'filled'");
  });

  it("restricts content report visibility and moderation to allowlisted admins", () => {
    expect(reportsMigration).toContain("CREATE TABLE content_reports");
    expect(reportsMigration).toContain("content_reports_read_own_or_admin");
    expect(reportsMigration).toContain("content_reports_insert_own");
    expect(reportsMigration).toContain("content_reports_update_admin");
    expect(reportsMigration).toContain("validate_content_report_target");
    expect(reportsMigration).toContain("content_reports_one_active_per_target_idx");
  });

  it("enforces contract creation, mutual completion, and one contract per job", () => {
    expect(contractsMigration).toContain("contracts_one_per_job_idx");
    expect(contractsMigration).toContain("enforce_contract_lifecycle");
    expect(contractsMigration).toContain("app_create_contract_from_accepted_proposal");
    expect(contractsMigration).toContain("app_accept_contract");
    expect(contractsMigration).toContain("app_cancel_pending_contract");
    expect(contractsMigration).toContain("app_confirm_contract_completion");
    expect(contractsMigration).toContain("client_completed_at");
    expect(contractsMigration).toContain("freelancer_completed_at");
  });
});
