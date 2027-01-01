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

-- App runtime can create rows but only update explicitly user-editable columns.
GRANT SELECT, INSERT ON profiles TO freelance_app_runtime;
GRANT UPDATE (display_name, visibility, headline, bio, country_code, timezone,
              hourly_rate_minor, currency, updated_at) ON profiles TO freelance_app_runtime;
GRANT REFERENCES ON "user" TO freelance_app_runtime;
GRANT SELECT ON skills TO freelance_app_runtime;
GRANT SELECT, INSERT, DELETE ON profile_skills TO freelance_app_runtime;

GRANT SELECT ON jobs, proposals, contracts, reviews, fee_quotes, fee_ledger, content_reports TO freelance_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON portfolio_items TO freelance_app_runtime;
GRANT INSERT ON content_reports TO freelance_app_runtime;
GRANT UPDATE (status, moderator_note, reviewed_by_profile_id, updated_at) ON content_reports TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_accept_fee_quote(uuid) TO freelance_app_runtime;
GRANT INSERT ON reviews TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_create_contract_from_accepted_proposal(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_accept_contract(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_cancel_pending_contract(uuid) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_confirm_contract_completion(uuid) TO freelance_app_runtime;
GRANT INSERT (client_profile_id, title, description, budget_min_minor, budget_max_minor, currency)
  ON jobs TO freelance_app_runtime;
GRANT INSERT (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency)
  ON proposals TO freelance_app_runtime;
GRANT UPDATE (title, description, budget_min_minor, budget_max_minor, currency, status, updated_at)
  ON jobs TO freelance_app_runtime;
GRANT UPDATE (status, updated_at) ON proposals TO freelance_app_runtime;
GRANT INSERT ON audit_events TO freelance_app_runtime;

-- Auth role can mutate only the Better Auth tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification" TO freelance_auth;
GRANT REFERENCES ON "user" TO freelance_auth;

-- Trusted service role is separate from the normal runtime login.
GRANT SELECT, INSERT, UPDATE, DELETE
  ON contracts, payment_intents, chain_transactions, fee_ledger, audit_events
  TO freelance_service;
GRANT SELECT, INSERT ON fee_quotes TO freelance_service;
GRANT UPDATE (status) ON fee_quotes TO freelance_service;
GRANT SELECT ON fee_asset_allowlist TO freelance_service;
GRANT EXECUTE ON FUNCTION app_create_fee_quote(
  uuid, fee_side, bigint, bigint, smallint, varchar, varchar, smallint,
  numeric, numeric, varchar, timestamptz, numeric, varchar, varchar, timestamptz
) TO freelance_service;

-- Read-only dashboard functions perform their own allowlist check.
GRANT EXECUTE ON FUNCTION app_admin_dashboard_overview() TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_recent_audit_events(integer) TO freelance_app_runtime;

-- T-15 admin tiers and account enforcement are mediated by SECURITY DEFINER functions.
GRANT EXECUTE ON FUNCTION app_is_user_suspended() TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_is_admin() TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_is_admin_manager() TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_is_super_admin() TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_users(text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_set_user_suspension(uuid, boolean, text) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_set_role(uuid, text) TO freelance_app_runtime;

GRANT EXECUTE ON FUNCTION app_admin_list_profiles(text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_jobs(text, text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_proposals(text, text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_contracts(text, text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_fees(text, text, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_list_skills(text, boolean, integer, integer) TO freelance_app_runtime;
GRANT EXECUTE ON FUNCTION app_admin_save_skill(uuid, text, text, boolean) TO freelance_app_runtime;
