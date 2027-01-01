-- T-18: audited manager controls for the curated professional skill catalog.
BEGIN;
ALTER TABLE skills ADD COLUMN is_active boolean NOT NULL DEFAULT true;
ALTER TABLE skills ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX skills_name_case_insensitive_uidx ON skills (lower(name));

CREATE OR REPLACE FUNCTION app_admin_list_skills(
  p_search text DEFAULT '', p_active boolean DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0
)
RETURNS TABLE (id uuid, name varchar(64), slug varchar(72), is_active boolean, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000 OR length(COALESCE(p_search, '')) > 100 THEN
    RAISE EXCEPTION 'invalid skill search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.skills_viewed', 'skills');
  RETURN QUERY SELECT s.id, s.name, s.slug, s.is_active, s.created_at, s.updated_at
    FROM skills s
    WHERE (COALESCE(p_search, '') = '' OR s.name ILIKE '%' || p_search || '%' OR s.slug ILIKE '%' || p_search || '%')
      AND (p_active IS NULL OR s.is_active = p_active)
    ORDER BY s.is_active DESC, s.name ASC, s.id LIMIT p_limit OFFSET p_offset;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_save_skill(p_id uuid, p_name text, p_slug text, p_active boolean)
RETURNS TABLE (id uuid, name varchar(64), slug varchar(72), is_active boolean, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_name IS NULL OR length(btrim(p_name)) < 2 OR length(btrim(p_name)) > 64
    OR p_slug IS NULL OR length(p_slug) > 72 OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    OR p_active IS NULL THEN RAISE EXCEPTION 'invalid skill catalog entry' USING ERRCODE = 'check_violation'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO skills (name, slug, is_active, updated_at)
    VALUES (btrim(p_name), p_slug, p_active, now()) RETURNING skills.id INTO v_id;
  ELSE
    UPDATE skills s SET name = btrim(p_name), slug = p_slug, is_active = p_active, updated_at = now()
      WHERE s.id = p_id RETURNING s.id INTO v_id;
    IF v_id IS NULL THEN RETURN; END IF;
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (app_current_user_id(), 'admin.skill_saved', 'skill', v_id, jsonb_build_object('active', p_active, 'slug', p_slug));
  RETURN QUERY SELECT s.id, s.name, s.slug, s.is_active, s.created_at, s.updated_at FROM skills s WHERE s.id = v_id;
END
$$;
REVOKE ALL ON FUNCTION app_admin_list_skills(text, boolean, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_save_skill(uuid, text, text, boolean) FROM PUBLIC;
COMMENT ON FUNCTION app_admin_list_skills(text, boolean, integer, integer) IS 'Bounded manager-only skill catalog projection; each view is audited.';
COMMENT ON FUNCTION app_admin_save_skill(uuid, text, text, boolean) IS 'Manager-only skill catalog insert/update; changes are audited and records are deactivated, never deleted.';
COMMIT;
