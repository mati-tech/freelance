import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const migration = readFileSync(new URL("./migrations/0001_initial_schema.sql", import.meta.url), "utf8");
const authMigration = readFileSync(new URL("./migrations/0003_better_auth.sql", import.meta.url), "utf8");
const jobsMigration = readFileSync(new URL("./migrations/0004_job_proposal_invariants.sql", import.meta.url), "utf8");
const contractsMigration = readFileSync(new URL("./migrations/0005_contracts_reviews.sql", import.meta.url), "utf8");
describe("database migrations", () => {
  it("creates marketplace and ledger tables with RLS", () => {
    for (const table of ["profiles", "skills", "profile_skills", "jobs", "proposals", "contracts", "payment_intents", "chain_transactions", "fee_ledger", "reviews", "audit_events"]) {
      expect(migration).toContain(`CREATE TABLE ${table} (`);
      expect(migration).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  });
  it("keeps payment and ledger writes behind trusted service operations", () => {
    for (const table of ["contracts", "payment_intents", "chain_transactions", "fee_ledger"]) expect(migration).toContain(`${table}_service_write`);
    expect(migration).toContain("app_is_service()");
    expect(migration).toContain("UNIQUE (network, transaction_hash, event_index)");
    expect(migration).toContain("UNIQUE (contract_id, side)");
  });
  it("enforces core marketplace invariants", () => {
    expect(migration).toContain("UNIQUE (job_id, freelancer_profile_id)");
    expect(migration).toContain("CHECK (rating BETWEEN 1 AND 5)");
    expect(migration).toContain("fee_rate_basis_points integer NOT NULL DEFAULT 300");
    expect(migration).toContain("CHECK (fee_rate_basis_points BETWEEN 0 AND 10000)");
    expect(migration).toContain("CHECK (client_profile_id <> freelancer_profile_id)");
  });
  it("creates UUID-backed Better Auth tables", () => {
    for (const table of ['"user"', '"session"', '"account"', '"verification"']) expect(authMigration).toContain(`CREATE TABLE ${table}`);
    expect(authMigration).toContain('"id" uuid PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(authMigration).toContain('ADD CONSTRAINT profiles_user_id_fkey');
  });
  it("enforces job and proposal lifecycle invariants", () => {
    for (const invariant of ["proposals_one_accepted_per_job_idx", "enforce_job_status_transition", "app_is_profile_party", "app_has_proposal_for_job", "enforce_proposal_status_transition", "close_job_after_proposal_acceptance"]) expect(jobsMigration).toContain(invariant);
  });
  it("restricts contract lifecycle and reviews to database-verified party actions", () => {
    for (const invariant of ["create_contract_from_accepted_proposal", "accept_contract", "confirm_contract_completion", "create_contract_review", "freelancer_accepted_at", "client_completed_at", "freelancer_completed_at", "REVOKE ALL ON FUNCTION"]) expect(contractsMigration).toContain(invariant);
    expect(contractsMigration).toContain("GRANT EXECUTE ON FUNCTION accept_contract(uuid) TO freelance_app_runtime");
  });
});
