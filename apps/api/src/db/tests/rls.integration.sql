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

INSERT INTO jobs (id, client_profile_id, title, description, status) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
   'Published test job', 'A sufficiently detailed test job description.', 'published'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   'Draft test job', 'A sufficiently detailed draft job description.', 'draft');

SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);
SELECT set_config('app.is_admin', 'true', true);
SELECT set_config('app.is_service', 'true', true);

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
  SELECT count(*) INTO visible_jobs FROM jobs;
  IF visible_jobs <> 1 THEN
    RAISE EXCEPTION 'freelancer should see only published jobs, saw %', visible_jobs;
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
SET LOCAL ROLE freelance_service;
DO $$
BEGIN
  IF NOT app_is_service() THEN
    RAISE EXCEPTION 'dedicated service role was not recognized';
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
END
$$;

ROLLBACK;
