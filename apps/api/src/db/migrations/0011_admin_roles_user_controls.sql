-- T-15: tiered administrator access, safe account enforcement, and audited user controls.
BEGIN;

CREATE TABLE app_admin_roles (
  user_id uuid PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  role varchar(24) NOT NULL CHECK (role IN ('moderator', 'admin', 'super_admin')),
  assigned_by uuid REFERENCES "user"("id") ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_admin_roles (user_id, role)
SELECT user_id, 'moderator' FROM app_admin_users
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE app_user_controls (
  user_id uuid PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  suspended boolean NOT NULL DEFAULT false,
  reason varchar(500),
  updated_by uuid REFERENCES "user"("id") ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (suspended OR reason IS NULL)
);
ALTER TABLE app_admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_user_controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_admin_roles, app_user_controls FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM app_admin_roles WHERE user_id = app_current_user_id()) $$;

CREATE OR REPLACE FUNCTION app_is_admin_manager() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM app_admin_roles WHERE user_id = app_current_user_id() AND role IN ('admin', 'super_admin')) $$;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM app_admin_roles WHERE user_id = app_current_user_id() AND role = 'super_admin') $$;

CREATE OR REPLACE FUNCTION app_is_user_suspended() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT COALESCE((SELECT suspended FROM app_user_controls WHERE user_id = app_current_user_id()), false) $$;

CREATE OR REPLACE FUNCTION app_admin_list_users(p_search text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  user_id uuid, email text, name text, profile_id uuid, display_name varchar(80),
  profile_kind profile_kind, visibility profile_visibility, admin_role varchar(24),
  suspended boolean, suspension_reason varchar(500), joined_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000 OR length(COALESCE(p_search, '')) > 100 THEN
    RAISE EXCEPTION 'invalid user search bounds' USING ERRCODE = 'check_violation';
  END IF;
  RETURN QUERY
  SELECT u.id, u.email, u.name, p.id, p.display_name, p.kind, p.visibility,
         ar.role, COALESCE(uc.suspended, false), uc.reason, u."createdAt"
  FROM "user" u
  LEFT JOIN profiles p ON p.user_id = u.id
  LEFT JOIN app_admin_roles ar ON ar.user_id = u.id
  LEFT JOIN app_user_controls uc ON uc.user_id = u.id
  WHERE COALESCE(p_search, '') = '' OR u.email ILIKE '%' || p_search || '%'
     OR u.name ILIKE '%' || p_search || '%' OR p.display_name ILIKE '%' || p_search || '%'
  ORDER BY u."createdAt" DESC, u.id LIMIT p_limit OFFSET p_offset;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_set_user_suspension(p_target_user_id uuid, p_suspended boolean, p_reason text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_actor uuid := app_current_user_id();
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_actor THEN RAISE EXCEPTION 'cannot suspend own account' USING ERRCODE = 'check_violation'; END IF;
  IF p_suspended IS NULL OR length(COALESCE(p_reason, '')) > 500
     OR (p_suspended AND NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL) THEN RAISE EXCEPTION 'invalid suspension details' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "user" WHERE id = p_target_user_id) THEN RETURN false; END IF;
  IF p_suspended AND EXISTS (SELECT 1 FROM app_admin_roles WHERE user_id = p_target_user_id AND role = 'super_admin') THEN
    RAISE EXCEPTION 'super administrators cannot be suspended by this action' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO app_user_controls (user_id, suspended, reason, updated_by, updated_at)
  VALUES (p_target_user_id, p_suspended, CASE WHEN p_suspended THEN NULLIF(btrim(p_reason), '') ELSE NULL END, v_actor, now())
  ON CONFLICT (user_id) DO UPDATE SET suspended = EXCLUDED.suspended, reason = EXCLUDED.reason,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_suspended THEN 'user.suspended' ELSE 'user.reactivated' END, 'user', p_target_user_id,
    jsonb_build_object('reason', CASE WHEN p_suspended THEN NULLIF(btrim(p_reason), '') ELSE NULL END));
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_set_role(p_target_user_id uuid, p_role text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_actor uuid := app_current_user_id(); v_previous_role text;
BEGIN
  IF NOT app_is_super_admin() THEN RAISE EXCEPTION 'super administrator access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_actor THEN RAISE EXCEPTION 'cannot change own administrator role' USING ERRCODE = 'check_violation'; END IF;
  IF p_role IS NOT NULL AND p_role NOT IN ('moderator', 'admin', 'super_admin') THEN RAISE EXCEPTION 'invalid administrator role' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "user" WHERE id = p_target_user_id) THEN RETURN false; END IF;
  SELECT role INTO v_previous_role FROM app_admin_roles WHERE user_id = p_target_user_id FOR UPDATE;
  IF v_previous_role = 'super_admin' AND p_role IS DISTINCT FROM 'super_admin'
     AND (SELECT count(*) FROM app_admin_roles WHERE role = 'super_admin') <= 1 THEN
    RAISE EXCEPTION 'cannot remove the final super administrator' USING ERRCODE = 'check_violation';
  END IF;
  IF p_role IS NULL THEN
    DELETE FROM app_admin_roles WHERE user_id = p_target_user_id;
    DELETE FROM app_admin_users WHERE user_id = p_target_user_id;
  ELSE
    INSERT INTO app_admin_roles (user_id, role, assigned_by) VALUES (p_target_user_id, p_role, v_actor)
    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, assigned_by = EXCLUDED.assigned_by, updated_at = now();
    INSERT INTO app_admin_users (user_id) VALUES (p_target_user_id) ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'admin.role_changed', 'user', p_target_user_id,
    jsonb_build_object('previous_role', v_previous_role, 'new_role', p_role));
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION app_is_admin_manager() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_is_super_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_is_user_suspended() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_list_users(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_set_user_suspension(uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_set_role(uuid, text) FROM PUBLIC;
COMMENT ON TABLE app_admin_roles IS 'Tiered admin authorization; role changes are super-admin-only and audited.';
COMMENT ON TABLE app_user_controls IS 'Private account enforcement state, not writable by ordinary runtime SQL.';
COMMENT ON FUNCTION app_admin_list_users(text, integer, integer) IS 'Bounded admin search projection; excludes authentication credentials and tokens.';
COMMIT;
