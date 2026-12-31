-- T-04 prerequisite: make trusted service/admin checks non-spoofable via custom GUCs.
BEGIN;

CREATE TABLE app_admin_users (
  user_id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_admin_users FROM PUBLIC;

-- Admin status is looked up in a private table, not a caller-controlled setting.
CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM app_admin_users
    WHERE user_id = app_current_user_id()
  )
$$;

-- A custom GUC can be set by any database role. Trusted writes therefore
-- require a dedicated database role selected by server-controlled code.
CREATE OR REPLACE FUNCTION app_is_service() RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT current_user = 'freelance_service' $$;

COMMENT ON TABLE app_admin_users IS
  'Private admin allowlist. Manage only through reviewed privileged operations.';
COMMENT ON FUNCTION app_is_service() IS
  'True only when the effective PostgreSQL role is freelance_service; never use a client-set GUC.';

COMMIT;
