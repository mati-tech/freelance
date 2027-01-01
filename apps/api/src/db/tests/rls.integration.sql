-- Behavioral RLS smoke tests. Run only against disposable PostgreSQL.
-- The CI role setup script creates restricted non-owner roles and least-privilege grants.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'freelance_app_runtime' AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'runtime role must be non-superuser and must not bypass RLS';
  END IF;
  IF pg_has_role('freelance_app_runtime', 'freelance_service', 'MEMBER') THEN
    RAISE EXCEPTION 'runtime role must not be a member of the service role';
  END IF;
END
$$;

INSERT INTO "user" ("id", "name", "email", "emailVerified") VALUES
  ('20000000-0000-4000-8000-000000000001', 'Test client', 'client@example.test', false),
  ('20000000-0000-4000-8000-000000000002', 'Private freelancer', 'freelancer@example.test', false),
  ('20000000-0000-4000-8000-000000000003', 'Test admin', 'admin@example.test', true),
  ('20000000-0000-4000-8000-000000000004', 'Second freelancer', 'freelancer2@example.test', false);

INSERT INTO profiles (id, user_id, kind, visibility, display_name) VALUES
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'client', 'public', 'Test client'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'freelancer', 'private', 'Private freelancer'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 'client', 'public', 'Test admin'),
  ('10000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 'freelancer', 'private', 'Second freelancer');

INSERT INTO app_admin_users (user_id)
VALUES ('20000000-0000-4000-8000-000000000003');
INSERT INTO app_admin_roles (user_id, role) VALUES ('20000000-0000-4000-8000-000000000003', 'super_admin');
INSERT INTO app_user_controls (user_id, suspended, reason) VALUES ('20000000-0000-4000-8000-000000000002', true, 'CI suspension fixture');

-- Disposable CI fixture only; production allowlist remains empty until owner approval.
INSERT INTO fee_asset_allowlist (
  network, network_environment, token_symbol, token_contract, token_decimals, enabled
) VALUES ('tron', 'nile', 'TESTUSDT', 'TTestTokenContractAddress', 6, true);

INSERT INTO jobs (id, client_profile_id, title, description, status) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
   'Published test job', 'A sufficiently detailed test job description.', 'published'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   'Draft test job', 'A sufficiently detailed draft job description.', 'draft');

-- Admin-only dashboard functions return aggregates and a minimal audit projection.
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000003', true);
DO $admin_dashboard$
DECLARE
  overview jsonb;
BEGIN
  overview := app_admin_dashboard_overview();
  IF (overview ->> 'members')::integer <> 4 THEN
    RAISE EXCEPTION 'admin dashboard should count all four profiles';
  END IF;
  PERFORM * FROM app_admin_recent_audit_events(10);
  IF NOT app_is_super_admin() THEN RAISE EXCEPTION 'fixture should be super admin'; END IF;
  IF (SELECT count(*) FROM app_admin_list_users('', 50, 0)) <> 4 THEN RAISE EXCEPTION 'admin user list should contain four users'; END IF;
  IF (SELECT count(*) FROM app_admin_list_profiles('', 50, 0)) <> 4 THEN RAISE EXCEPTION 'admin profile oversight should include private profiles'; END IF;
  IF (SELECT count(*) FROM app_admin_list_jobs('', '', 50, 0)) <> 2 THEN RAISE EXCEPTION 'admin job oversight should include draft and published jobs'; END IF;
  IF (SELECT count(*) FROM app_admin_list_proposals('', '', 50, 0)) <> 0 THEN RAISE EXCEPTION 'proposal oversight should initially be empty'; END IF;
  IF (SELECT count(*) FROM app_admin_list_contracts('', '', 50, 0)) <> 0 THEN RAISE EXCEPTION 'contract oversight should initially be empty'; END IF;
END
$admin_dashboard$;
RESET ROLE;

SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);
SELECT set_config('app.is_admin', 'true', true);
SELECT set_config('app.is_service', 'true', true);

INSERT INTO content_reports (id, reporter_profile_id, target_type, target_id, reason, details)
VALUES (
  '40000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'profile', '10000000-0000-4000-8000-000000000002',
  'scam', 'Test report for RLS isolation.'
);

DO $$
DECLARE
  visible_profiles integer;
  visible_jobs integer;
BEGIN
  IF app_is_admin() THEN
    RAISE EXCEPTION 'runtime role spoofed admin status with a custom GUC';
  END IF;
  IF app_is_service() THEN
    RAISE EXCEPTION 'runtime role spoofed service status with a custom GUC';
  END IF;
  BEGIN
    PERFORM app_admin_dashboard_overview();
    RAISE EXCEPTION 'non-admin read the admin dashboard';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;


  SELECT count(*) INTO visible_profiles FROM profiles;
  IF visible_profiles <> 2 THEN
    RAISE EXCEPTION 'expected own + public profiles (2), saw %', visible_profiles;
  END IF;
  IF EXISTS (
    SELECT 1 FROM profiles
    WHERE user_id = '20000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'private profile leaked across users';
  END IF;

  SELECT count(*) INTO visible_jobs FROM jobs;
  IF visible_jobs <> 2 THEN
    RAISE EXCEPTION 'client should see own draft and published jobs, saw %', visible_jobs;
  END IF;

  IF (SELECT count(*) FROM content_reports WHERE id = '40000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'reporter should see their own report';
  END IF;
  UPDATE content_reports SET status = 'resolved'
    WHERE id = '40000000-0000-4000-8000-000000000001';
  IF FOUND THEN
    RAISE EXCEPTION 'ordinary reporter modified moderation status';
  END IF;

  BEGIN
    UPDATE jobs SET status = 'filled'
    WHERE id = '30000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'client directly filled a job without proposal acceptance';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE jobs SET client_profile_id = '10000000-0000-4000-8000-000000000002'
    WHERE id = '30000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'runtime role changed job ownership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM count(*) FROM app_admin_users;
    RAISE EXCEPTION 'runtime role read the private admin allowlist directly';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO profiles (user_id, kind, display_name)
    VALUES ('20000000-0000-4000-8000-000000000002', 'client', 'Impersonated');
    RAISE EXCEPTION 'runtime role inserted a profile for another user';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE profiles SET kind = 'freelancer'
    WHERE user_id = app_current_user_id();
    RAISE EXCEPTION 'runtime role changed its profile kind';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO audit_events (actor_user_id, action, entity_type)
    VALUES ('20000000-0000-4000-8000-000000000001', 'test', 'profile');
    RAISE EXCEPTION 'runtime role wrote a service-only audit event';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);

DO $$
DECLARE
  visible_jobs integer;
BEGIN
  IF NOT app_is_user_suspended() THEN RAISE EXCEPTION 'suspended user status was not enforced'; END IF;
  SELECT count(*) INTO visible_jobs FROM jobs;
  IF visible_jobs <> 1 THEN
    RAISE EXCEPTION 'freelancer should see only published jobs, saw %', visible_jobs;
  END IF;
  IF (SELECT count(*) FROM content_reports WHERE id = '40000000-0000-4000-8000-000000000001') <> 0 THEN
    RAISE EXCEPTION 'another user saw a private report';
  END IF;

  BEGIN
    INSERT INTO jobs (client_profile_id, title, description)
    VALUES (app_current_profile_id(), 'Invalid freelancer job', 'This should not be allowed for freelancer profiles.');
    RAISE EXCEPTION 'freelancer profile created a client job';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

INSERT INTO proposals (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency)
VALUES (
  '30000000-0000-4000-8000-000000000001',
  app_current_profile_id(),
  'I have relevant experience and can deliver the requested work to a high standard.',
  120000,
  'EUR'
);

DO $$
BEGIN
  BEGIN
    INSERT INTO proposals (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency)
    VALUES (
      '30000000-0000-4000-8000-000000000002',
      app_current_profile_id(),
      'This application targets a draft job and must be denied by RLS.',
      120000,
      'EUR'
    );
    RAISE EXCEPTION 'freelancer applied to a draft job';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE proposals SET status = 'accepted'
    WHERE job_id = '30000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'freelancer accepted their own proposal';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE proposals SET freelancer_profile_id = '10000000-0000-4000-8000-000000000001'
    WHERE job_id = '30000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'runtime role changed proposal ownership';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
INSERT INTO proposals (job_id, freelancer_profile_id, cover_letter, proposed_amount_minor, currency)
VALUES (
  '30000000-0000-4000-8000-000000000001',
  app_current_profile_id(),
  'I have delivered similar work and can provide a tested, maintainable implementation.',
  118000,
  'EUR'
);

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  visible_proposals integer;
BEGIN
  SELECT count(*) INTO visible_proposals FROM proposals
  WHERE job_id = '30000000-0000-4000-8000-000000000001';
  IF visible_proposals <> 2 THEN
    RAISE EXCEPTION 'job owner should see both proposals, saw %', visible_proposals;
  END IF;
  SELECT count(*) INTO visible_proposals FROM profiles;
  IF visible_proposals <> 4 THEN
    RAISE EXCEPTION 'job owner should see private profiles of proposal parties, saw %', visible_proposals;
  END IF;
END
$$;

UPDATE proposals
SET status = 'accepted', updated_at = now()
WHERE job_id = '30000000-0000-4000-8000-000000000001'
  AND freelancer_profile_id = '10000000-0000-4000-8000-000000000002';

DO $$
DECLARE
  current_job_status text;
  current_proposal_status text;
BEGIN
  SELECT status::text INTO current_job_status FROM jobs
  WHERE id = '30000000-0000-4000-8000-000000000001';
  SELECT status::text INTO current_proposal_status FROM proposals
  WHERE id = (SELECT id FROM proposals WHERE job_id = '30000000-0000-4000-8000-000000000001' AND status = 'accepted');
  IF current_job_status <> 'filled' OR current_proposal_status <> 'accepted'
    OR (SELECT count(*) FROM proposals WHERE job_id = '30000000-0000-4000-8000-000000000001' AND status = 'rejected') <> 1 THEN
    RAISE EXCEPTION 'acceptance must fill the job, accept one proposal, and reject the other';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
DO $$
DECLARE
  visible_jobs integer;
BEGIN
  SELECT count(*) INTO visible_jobs FROM jobs
  WHERE id = '30000000-0000-4000-8000-000000000001';
  IF visible_jobs <> 1 THEN
    RAISE EXCEPTION 'freelancer should retain access to a job they applied to after it is filled';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  created_contract_id uuid;
  contract_status text;
BEGIN
  SELECT (app_create_contract_from_accepted_proposal(id)).id
    INTO created_contract_id
    FROM proposals
    WHERE job_id = '30000000-0000-4000-8000-000000000001'
      AND freelancer_profile_id = '10000000-0000-4000-8000-000000000002'
      AND status = 'accepted';

  IF created_contract_id IS NULL THEN
    RAISE EXCEPTION 'client failed to create a contract from the accepted proposal';
  END IF;
  PERFORM set_config('app.test_contract_id', created_contract_id::text, false);

  SELECT status::text INTO contract_status FROM contracts WHERE id = created_contract_id;
  IF contract_status <> 'pending' THEN
    RAISE EXCEPTION 'new contract must begin pending';
  END IF;

  BEGIN
    PERFORM app_accept_contract(created_contract_id);
    RAISE EXCEPTION 'client accepted a contract reserved for the freelancer';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE contracts SET status = 'active' WHERE id = created_contract_id;
    RAISE EXCEPTION 'runtime role directly updated contract state';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);

DO $$
DECLARE
  test_contract_id uuid := current_setting('app.test_contract_id')::uuid;
  contract_status text;
BEGIN
  PERFORM app_accept_contract(test_contract_id);
  SELECT status::text INTO contract_status FROM contracts WHERE id = test_contract_id;
  IF contract_status <> 'active' THEN
    RAISE EXCEPTION 'freelancer acceptance must activate the contract';
  END IF;

  PERFORM app_confirm_contract_completion(test_contract_id);
  SELECT status::text INTO contract_status FROM contracts WHERE id = test_contract_id;
  IF contract_status <> 'active' THEN
    RAISE EXCEPTION 'one completion confirmation must not complete the contract';
  END IF;
END
$$;
-- Fee quotes can only be created after both parties confirm contract completion.
RESET ROLE;
SET LOCAL ROLE freelance_service;
DO $block$
BEGIN
  BEGIN
    PERFORM app_create_fee_quote(
      current_setting('app.test_contract_id')::uuid, 'client'::fee_side, 120000::bigint, 3600::bigint, 2::smallint,
      'TESTUSDT'::varchar, 'TTestTokenContractAddress'::varchar, 6::smallint, 11::numeric, 10::numeric, 'test-fixture'::varchar,
      now(), 39600000::numeric, 'half_up'::varchar, 'up'::varchar, now() + interval '15 minutes'
    );
    RAISE EXCEPTION 'service created a fee quote before mutual completion';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$block$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);

DO $block$
DECLARE
  test_contract_id uuid := current_setting('app.test_contract_id')::uuid;
  contract_status text;
BEGIN
  PERFORM app_confirm_contract_completion(test_contract_id);
  SELECT status::text INTO contract_status FROM contracts WHERE id = test_contract_id;
  IF contract_status <> 'completed' THEN
    RAISE EXCEPTION 'contract should complete only after both parties confirm';
  END IF;

  BEGIN
    INSERT INTO fee_quotes (
      contract_id, payer_profile_id, side, contract_amount_minor, fee_base_minor,
      fee_rate_basis_points, fiat_fee_minor, currency, fiat_decimals,
      token_symbol, token_contract, token_decimals, rate_numerator, rate_denominator,
      rate_source, rate_observed_at, token_amount_atomic, fiat_rounding, token_rounding,
      quoted_at, expires_at
    ) VALUES (
      test_contract_id, app_current_profile_id(), 'client', 120000, 120000,
      300, 3600, 'EUR', 2, 'TESTUSDT', 'TTestTokenContractAddress', 6,
      11, 10, 'test-fixture', now(), 39600000, 'half_up', 'up',
      now(), now() + interval '15 minutes'
    );
    RAISE EXCEPTION 'runtime role directly inserted a fee quote';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$block$;

-- The trusted service persists a separate quote for each payer. Contract fiat terms are copied from the completed contract.
RESET ROLE;
SET LOCAL ROLE freelance_service;
DO $block$
DECLARE
  client_quote fee_quotes%ROWTYPE;
  freelancer_quote fee_quotes%ROWTYPE;
  target_contract uuid := current_setting('app.test_contract_id')::uuid;
BEGIN
  SELECT * INTO client_quote FROM app_create_fee_quote(
    target_contract, 'client'::fee_side, 120000::bigint, 3600::bigint, 2::smallint,
    'TESTUSDT'::varchar, 'TTestTokenContractAddress'::varchar, 6::smallint, 11::numeric, 10::numeric, 'test-fixture'::varchar,
    now(), 39600000::numeric, 'half_up'::varchar, 'up'::varchar, now() + interval '15 minutes'
  );
  SELECT * INTO freelancer_quote FROM app_create_fee_quote(
    target_contract, 'freelancer'::fee_side, 120000::bigint, 3600::bigint, 2::smallint,
    'TESTUSDT'::varchar, 'TTestTokenContractAddress'::varchar, 6::smallint, 11::numeric, 10::numeric, 'test-fixture'::varchar,
    now(), 39600000::numeric, 'half_up'::varchar, 'up'::varchar, now() + interval '15 minutes'
  );
  IF client_quote.contract_amount_minor <> 120000 OR client_quote.currency <> 'EUR'
    OR client_quote.fiat_fee_minor <> 3600 OR client_quote.token_amount_atomic <> 39600000 THEN
    RAISE EXCEPTION 'quote did not preserve fiat terms and exact token conversion';
  END IF;
  BEGIN
    PERFORM app_create_fee_quote(
      target_contract, 'client'::fee_side, 120000::bigint, 3600::bigint, 2::smallint,
      'UNLISTED'::varchar, 'TUnlistedTokenContractAddress'::varchar, 6::smallint, 11::numeric, 10::numeric, 'test-fixture'::varchar,
      now(), 39600000::numeric, 'half_up'::varchar, 'up'::varchar, now() + interval '15 minutes'
    );
    RAISE EXCEPTION 'service created a quote for a token outside the allowlist';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  PERFORM set_config('app.test_client_fee_quote_id', client_quote.id::text, false);
  PERFORM set_config('app.test_freelancer_fee_quote_id', freelancer_quote.id::text, false);
END
$block$;

-- A quote can be accepted only by its named payer. Acceptance is idempotent.
RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
DO $block$
BEGIN
  BEGIN
    PERFORM app_accept_fee_quote(current_setting('app.test_client_fee_quote_id')::uuid);
    RAISE EXCEPTION 'freelancer accepted the client fee quote';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  PERFORM app_accept_fee_quote(current_setting('app.test_freelancer_fee_quote_id')::uuid);
  PERFORM app_accept_fee_quote(current_setting('app.test_freelancer_fee_quote_id')::uuid);
END
$block$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);
DO $block$
DECLARE
  accepted fee_quotes%ROWTYPE;
  ledger_count integer;
  test_contract_id uuid := current_setting('app.test_contract_id')::uuid;
BEGIN
  SELECT * INTO accepted FROM app_accept_fee_quote(
    current_setting('app.test_client_fee_quote_id')::uuid
  );
  IF accepted.status <> 'accepted' OR accepted.accepted_at IS NULL THEN
    RAISE EXCEPTION 'client fee quote was not accepted';
  END IF;
  PERFORM app_accept_fee_quote(current_setting('app.test_client_fee_quote_id')::uuid);
  SELECT count(*) INTO ledger_count FROM fee_ledger WHERE contract_id = test_contract_id;
  IF ledger_count <> 1 THEN
    RAISE EXCEPTION 'client should see only their own due fee ledger entry, saw %', ledger_count;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM fee_ledger
    WHERE contract_id = test_contract_id
      AND quote_id = current_setting('app.test_client_fee_quote_id')::uuid
      AND status = 'due' AND fee_amount_minor = 3600
  ) THEN
    RAISE EXCEPTION 'client acceptance must create a linked fiat-denominated due ledger entry';
  END IF;

  INSERT INTO reviews (contract_id, reviewer_profile_id, reviewee_profile_id, rating, comment)
  VALUES (test_contract_id, app_current_profile_id(), '10000000-0000-4000-8000-000000000002', 5,
          'Clear communication and excellent delivery.');

  BEGIN
    INSERT INTO reviews (contract_id, reviewer_profile_id, reviewee_profile_id, rating)
    VALUES (test_contract_id, app_current_profile_id(), '10000000-0000-4000-8000-000000000002', 4);
    RAISE EXCEPTION 'reviewer submitted a second review for the same contract';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO reviews (contract_id, reviewer_profile_id, reviewee_profile_id, rating)
    VALUES (test_contract_id, app_current_profile_id(), app_current_profile_id(), 5);
    RAISE EXCEPTION 'reviewer reviewed their own profile';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$block$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);

DO $$
DECLARE
  test_contract_id uuid := current_setting('app.test_contract_id')::uuid;
  visible_contracts integer;
  visible_reviews integer;
BEGIN
  SELECT count(*) INTO visible_contracts FROM contracts WHERE id = test_contract_id;
  IF visible_contracts <> 1 THEN
    RAISE EXCEPTION 'freelancer should be able to read their contract';
  END IF;

  INSERT INTO reviews (contract_id, reviewer_profile_id, reviewee_profile_id, rating, comment)
  VALUES (test_contract_id, app_current_profile_id(), '10000000-0000-4000-8000-000000000001', 5,
          'Professional client and clear project scope.');

  SELECT count(*) INTO visible_reviews FROM reviews r WHERE r.contract_id = test_contract_id;
  IF visible_reviews <> 2 THEN
    RAISE EXCEPTION 'both contract parties should be able to read the public reviews';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);

DO $$
DECLARE
  test_contract_id uuid := current_setting('app.test_contract_id')::uuid;
  visible_contracts integer;
  visible_reviews integer;
BEGIN
  SELECT count(*) INTO visible_contracts FROM contracts WHERE id = test_contract_id;
  IF visible_contracts <> 0 THEN
    RAISE EXCEPTION 'unrelated freelancer must not see the contract';
  END IF;
  SELECT count(*) INTO visible_reviews FROM reviews r WHERE r.contract_id = test_contract_id;
  IF visible_reviews <> 2 THEN
    RAISE EXCEPTION 'reviews should remain publicly readable';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_service;
DO $$
DECLARE
  ledger_count integer;
BEGIN
  IF NOT app_is_service() THEN
    RAISE EXCEPTION 'dedicated service role was not recognized';
  END IF;
  SELECT count(*) INTO ledger_count
  FROM fee_ledger
  WHERE contract_id = current_setting('app.test_contract_id')::uuid;
  IF ledger_count <> 2 THEN
    RAISE EXCEPTION 'service should see one due fee ledger entry per accepted side, saw %', ledger_count;
  END IF;
END
$$;
INSERT INTO audit_events (actor_user_id, action, entity_type)
VALUES ('20000000-0000-4000-8000-000000000001', 'test', 'profile');

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000003', true);
DO $$
DECLARE
  visible_profiles integer;
BEGIN
  IF NOT app_is_admin() THEN
    RAISE EXCEPTION 'admin allowlist entry was not recognized';
  END IF;
  SELECT count(*) INTO visible_profiles FROM profiles;
  IF visible_profiles <> 4 THEN
    RAISE EXCEPTION 'admin should see all profiles, saw %', visible_profiles;
  END IF;
  IF (SELECT count(*) FROM content_reports WHERE id = '40000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'admin should see the moderation queue';
  END IF;
  IF (SELECT count(*) FROM app_admin_list_fees('', '', 50, 0)) <> 2 THEN
    RAISE EXCEPTION 'admin fee oversight should include both accepted payer-side fee records';
  END IF;
  IF (SELECT count(*) FROM app_admin_list_skills('', true, 100, 0)) < 1 THEN
    RAISE EXCEPTION 'admin manager should see active skill catalog entries';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app_admin_save_skill(NULL, 'CI-managed skill', 'ci-managed-skill', true)) THEN
    RAISE EXCEPTION 'admin manager should create a skill catalog entry';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM audit_events WHERE action IN ('admin.skills_viewed', 'admin.skill_saved')) THEN
    RAISE EXCEPTION 'skill catalog access and changes should be audited';
  END IF;
  UPDATE content_reports
    SET status = 'resolved', moderator_note = 'Reviewed in CI.',
        reviewed_by_profile_id = app_current_profile_id(), updated_at = now()
    WHERE id = '40000000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'allowlisted admin could not moderate a report';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id)
  VALUES (app_current_user_id(), 'content_report.moderated', 'content_report',
          '40000000-0000-4000-8000-000000000001');
END
$$;

-- Portfolio items are public only while the freelancer profile is public; owners retain access.
RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
DO $$
DECLARE item_id uuid;
BEGIN
  INSERT INTO portfolio_items (profile_id, title, description, project_url, sort_order)
  VALUES ('10000000-0000-4000-8000-000000000002', 'Brand refresh',
          'A sample portfolio project.', 'https://example.test/case-study', 0)
  RETURNING id INTO item_id;
  UPDATE profiles SET visibility = 'public' WHERE id = '10000000-0000-4000-8000-000000000002';
  PERFORM set_config('app.test_portfolio_item_id', item_id::text, false);
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM portfolio_items WHERE id = current_setting('app.test_portfolio_item_id')::uuid) <> 1 THEN
    RAISE EXCEPTION 'unrelated user should see a portfolio item on a public freelancer profile';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
UPDATE profiles SET visibility = 'private' WHERE id = '10000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF (SELECT count(*) FROM portfolio_items WHERE id = current_setting('app.test_portfolio_item_id')::uuid) <> 1 THEN
    RAISE EXCEPTION 'owner should retain access to portfolio items while profile is private';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM portfolio_items WHERE id = current_setting('app.test_portfolio_item_id')::uuid) <> 0 THEN
    RAISE EXCEPTION 'unrelated user must not see a private portfolio item';
  END IF;
  BEGIN
    INSERT INTO portfolio_items (profile_id, title)
    VALUES ('10000000-0000-4000-8000-000000000002', 'Unauthorized edit');
    RAISE EXCEPTION 'unrelated user inserted a portfolio item for another profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$$;

-- Profile skills are public only for public freelancer profiles and editable only by the owner.
RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
DO $$
DECLARE skill_id uuid;
BEGIN
  SELECT id INTO skill_id FROM skills WHERE slug = 'graphic-design';
  INSERT INTO profile_skills (profile_id, skill_id)
  VALUES (app_current_profile_id(), skill_id);
  UPDATE profiles SET visibility = 'public' WHERE id = app_current_profile_id();
  PERFORM set_config('app.test_skill_id', skill_id::text, false);
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM profile_skills
      WHERE profile_id = '10000000-0000-4000-8000-000000000002'
        AND skill_id = current_setting('app.test_skill_id')::uuid) <> 1 THEN
    RAISE EXCEPTION 'public freelancer skills should be visible to other users';
  END IF;
END
$$;

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000002', true);
UPDATE profiles SET visibility = 'private' WHERE id = app_current_profile_id();

RESET ROLE;
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM profile_skills
      WHERE profile_id = '10000000-0000-4000-8000-000000000002') <> 0 THEN
    RAISE EXCEPTION 'private freelancer skills must not be visible to other users';
  END IF;
  BEGIN
    INSERT INTO profile_skills (profile_id, skill_id)
    VALUES ('10000000-0000-4000-8000-000000000002', current_setting('app.test_skill_id')::uuid);
    RAISE EXCEPTION 'unrelated user inserted a skill for another profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$$;

RESET ROLE;
INSERT INTO app_admin_users (user_id) VALUES ('20000000-0000-4000-8000-000000000004');
INSERT INTO app_admin_roles (user_id, role) VALUES ('20000000-0000-4000-8000-000000000004', 'moderator');
SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000004', true);
DO $moderator_tier$
BEGIN
  IF NOT app_is_admin() THEN RAISE EXCEPTION 'moderator should be an admin for moderation'; END IF;
  IF app_is_admin_manager() THEN RAISE EXCEPTION 'moderator must not have account-management permissions'; END IF;
  BEGIN
    PERFORM * FROM app_admin_list_jobs('', '', 50, 0);
    RAISE EXCEPTION 'moderator accessed private operational data';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM app_admin_list_fees('', '', 50, 0);
    RAISE EXCEPTION 'moderator accessed fee and payment oversight';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM app_admin_list_users('', 50, 0);
    RAISE EXCEPTION 'moderator listed private member data';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM app_admin_list_skills('', true, 50, 0);
    RAISE EXCEPTION 'moderator accessed the manager skill catalog';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM app_admin_save_skill(NULL, 'Forbidden skill', 'forbidden-skill', true);
    RAISE EXCEPTION 'moderator changed the skill catalog';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$moderator_tier$;
ROLLBACK;
