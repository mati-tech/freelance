-- CI-only least-privilege roles for API integration and RLS tests.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'freelance_app_runtime') THEN
    EXECUTE 'CREATE ROLE freelance_app_runtime LOGIN PASSWORD ''runtime-test'' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'freelance_auth') THEN
    EXECUTE 'CREATE ROLE freelance_auth LOGIN PASSWORD ''auth-test'' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'freelance_service') THEN
    EXECUTE 'CREATE ROLE freelance_service NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS';
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO freelance_app_runtime, freelance_auth, freelance_service;
GRANT SELECT, INSERT ON profiles TO freelance_app_runtime;
GRANT UPDATE (display_name, visibility, headline, bio, country_code, timezone, hourly_rate_minor, currency, updated_at) ON profiles TO freelance_app_runtime;
GRANT REFERENCES ON "user" TO freelance_app_runtime;
GRANT SELECT ON jobs, proposals, contracts, reviews TO freelance_app_runtime;
GRANT INSERT (client_profile_id, title, description, budget_min_minor, budget_max_minor, currency) ON jobs TO freelance_app_runtime;
GRANT INSERT (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency) ON proposals TO freelance_app_runtime;
GRANT UPDATE (title, description, budget_min_minor, budget_max_minor, currency, status, updated_at) ON jobs TO freelance_app_runtime;
GRANT UPDATE (status, updated_at) ON proposals TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION create_contract_from_accepted_proposal(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION accept_contract(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION confirm_contract_completion(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION create_contract_review(uuid, smallint, text) TO freelance_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification" TO freelance_auth;
GRANT REFERENCES ON "user" TO freelance_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON contracts, payment_intents, chain_transactions, fee_ledger, audit_events TO freelance_service;
