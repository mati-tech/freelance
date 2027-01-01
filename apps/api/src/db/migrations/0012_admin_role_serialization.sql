-- T-15 hardening: serialize administrator-role changes to preserve the final Super Admin.
BEGIN;
CREATE OR REPLACE FUNCTION app_admin_set_role(p_target_user_id uuid, p_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_actor uuid := app_current_user_id(); v_previous_role text;
BEGIN
  IF NOT app_is_super_admin() THEN RAISE EXCEPTION 'super administrator access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = v_actor THEN RAISE EXCEPTION 'cannot change own administrator role' USING ERRCODE = 'check_violation'; END IF;
  IF p_role IS NOT NULL AND p_role NOT IN ('moderator', 'admin', 'super_admin') THEN RAISE EXCEPTION 'invalid administrator role' USING ERRCODE = 'check_violation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "user" WHERE id = p_target_user_id) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin-role-management', 0));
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
  VALUES (v_actor, 'admin.role_changed', 'user', p_target_user_id, jsonb_build_object('previous_role', v_previous_role, 'new_role', p_role));
  RETURN true;
END
$$;
COMMIT;
