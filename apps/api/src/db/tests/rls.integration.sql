-- Behavioral RLS smoke tests. Run only against disposable PostgreSQL.
-- The CI postgres superuser creates test roles/fixtures, then exercises policies
-- as non-owner roles. Roles are disposable with the CI database.
CREATE ROLE freelance_app_runtime NOLOGIN;
CREATE ROLE freelance_service NOLOGIN;

BEGIN;

GRANT USAGE ON SCHEMA public TO freelance_app_runtime, freelance_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO freelance_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO freelance_service;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO freelance_app_runtime, freelance_service;

INSERT INTO "user" ("id", "name", "email", "emailVerified") VALUES
  ('20000000-0000-4000-8000-000000000001', 'Test client', 'client@example.test', false),
  ('20000000-0000-4000-8000-000000000002', 'Private freelancer', 'freelancer@example.test', false),
  ('20000000-0000-4000-8000-000000000003', 'Test admin', 'admin@example.test', true);

INSERT INTO profiles (id, user_id, kind, visibility, display_name) VALUES
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'client', 'public', 'Test client'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'freelancer', 'private', 'Private freelancer'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 'client', 'public', 'Test admin');

INSERT INTO app_admin_users (user_id)
VALUES ('20000000-0000-4000-8000-000000000003');

SET LOCAL ROLE freelance_app_runtime;
SELECT set_config('app.user_id', '20000000-0000-4000-8000-000000000001', true);
-- These flags are intentionally spoofed. They must not grant privilege.
SELECT set_config('app.is_admin', 'true', true);
SELECT set_config('app.is_service', 'true', true);

DO $$
DECLARE
  visible_profiles integer;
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

  IF (SELECT count(*) FROM app_admin_users) <> 0 THEN
    RAISE EXCEPTION 'runtime role read the private admin allowlist directly';
  END IF;

  BEGIN
    INSERT INTO profiles (user_id, kind, display_name)
    VALUES ('20000000-0000-4000-8000-000000000002', 'client', 'Impersonated');
    RAISE EXCEPTION 'runtime role inserted a profile for another user';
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
  IF visible_profiles <> 3 THEN
    RAISE EXCEPTION 'admin should see all profiles, saw %', visible_profiles;
  END IF;
END
$$;

ROLLBACK;
