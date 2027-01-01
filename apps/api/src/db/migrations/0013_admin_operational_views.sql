-- T-16: audited, read-only operational views for profiles, jobs, proposals, and contracts.
BEGIN;

CREATE OR REPLACE FUNCTION app_admin_list_profiles(p_search text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  profile_id uuid, user_id uuid, display_name varchar(80), kind profile_kind,
  visibility profile_visibility, country_code char(2), headline varchar(140),
  skills_count bigint, portfolio_count bigint, created_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000 OR length(COALESCE(p_search, '')) > 100 THEN
    RAISE EXCEPTION 'invalid profile search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.profiles_viewed', 'profile');
  RETURN QUERY
    SELECT p.id, p.user_id, p.display_name, p.kind, p.visibility, p.country_code, p.headline,
      (SELECT count(*) FROM profile_skills ps WHERE ps.profile_id = p.id),
      (SELECT count(*) FROM portfolio_items pi WHERE pi.profile_id = p.id),
      p.created_at
    FROM profiles p
    WHERE COALESCE(p_search, '') = '' OR p.display_name ILIKE '%' || p_search || '%'
      OR COALESCE(p.headline, '') ILIKE '%' || p_search || '%'
    ORDER BY p.created_at DESC, p.id
    LIMIT p_limit OFFSET p_offset;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_list_jobs(p_search text DEFAULT '', p_status text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  job_id uuid, title varchar(140), description text, status job_status,
  client_profile_id uuid, client_name varchar(80), proposal_count bigint,
  budget_min_minor bigint, budget_max_minor bigint, currency char(3), created_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000
     OR length(COALESCE(p_search, '')) > 100
     OR (p_status <> '' AND p_status NOT IN ('draft','published','paused','filled','cancelled')) THEN
    RAISE EXCEPTION 'invalid job search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.jobs_viewed', 'job');
  RETURN QUERY
    SELECT j.id, j.title, j.description, j.status, j.client_profile_id, p.display_name,
      (SELECT count(*) FROM proposals pr WHERE pr.job_id = j.id),
      j.budget_min_minor, j.budget_max_minor, j.currency, j.created_at
    FROM jobs j JOIN profiles p ON p.id = j.client_profile_id
    WHERE (COALESCE(p_search, '') = '' OR j.title ILIKE '%' || p_search || '%' OR p.display_name ILIKE '%' || p_search || '%')
      AND (COALESCE(p_status, '') = '' OR j.status::text = p_status)
    ORDER BY j.created_at DESC, j.id
    LIMIT p_limit OFFSET p_offset;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_list_proposals(p_search text DEFAULT '', p_status text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  proposal_id uuid, job_id uuid, job_title varchar(140), client_name varchar(80),
  freelancer_name varchar(80), cover_letter text, proposed_amount_minor bigint,
  currency char(3), status proposal_status, created_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000
     OR length(COALESCE(p_search, '')) > 100
     OR (p_status <> '' AND p_status NOT IN ('submitted','shortlisted','accepted','rejected','withdrawn')) THEN
    RAISE EXCEPTION 'invalid proposal search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.proposals_viewed', 'proposal');
  RETURN QUERY
    SELECT pr.id, pr.job_id, j.title, cp.display_name, fp.display_name,
      pr.cover_letter, pr.proposed_amount_minor, pr.currency, pr.status, pr.created_at
    FROM proposals pr
    JOIN jobs j ON j.id = pr.job_id
    JOIN profiles cp ON cp.id = j.client_profile_id
    JOIN profiles fp ON fp.id = pr.freelancer_profile_id
    WHERE (COALESCE(p_search, '') = '' OR j.title ILIKE '%' || p_search || '%'
      OR cp.display_name ILIKE '%' || p_search || '%' OR fp.display_name ILIKE '%' || p_search || '%')
      AND (COALESCE(p_status, '') = '' OR pr.status::text = p_status)
    ORDER BY pr.created_at DESC, pr.id
    LIMIT p_limit OFFSET p_offset;
END
$$;

CREATE OR REPLACE FUNCTION app_admin_list_contracts(p_search text DEFAULT '', p_status text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  contract_id uuid, job_id uuid, job_title varchar(140), client_name varchar(80),
  freelancer_name varchar(80), status contract_status, agreed_amount_minor bigint,
  currency char(3), client_completed_at timestamptz, freelancer_completed_at timestamptz,
  completed_at timestamptz, fee_records bigint, fees_due bigint, created_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000
     OR length(COALESCE(p_search, '')) > 100
     OR (p_status <> '' AND p_status NOT IN ('pending','active','completed','cancelled')) THEN
    RAISE EXCEPTION 'invalid contract search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.contracts_viewed', 'contract');
  RETURN QUERY
    SELECT c.id, c.job_id, j.title, cp.display_name, fp.display_name, c.status,
      c.agreed_amount_minor, c.currency, c.client_completed_at, c.freelancer_completed_at,
      c.completed_at,
      (SELECT count(*) FROM fee_ledger fl WHERE fl.contract_id = c.id),
      (SELECT count(*) FROM fee_ledger fl WHERE fl.contract_id = c.id AND fl.status = 'due'),
      c.created_at
    FROM contracts c
    JOIN jobs j ON j.id = c.job_id
    JOIN profiles cp ON cp.id = c.client_profile_id
    JOIN profiles fp ON fp.id = c.freelancer_profile_id
    WHERE (COALESCE(p_search, '') = '' OR j.title ILIKE '%' || p_search || '%'
      OR cp.display_name ILIKE '%' || p_search || '%' OR fp.display_name ILIKE '%' || p_search || '%')
      AND (COALESCE(p_status, '') = '' OR c.status::text = p_status)
    ORDER BY c.created_at DESC, c.id
    LIMIT p_limit OFFSET p_offset;
END
$$;

REVOKE ALL ON FUNCTION app_admin_list_profiles(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_list_jobs(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_list_proposals(text, text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_list_contracts(text, text, integer, integer) FROM PUBLIC;

COMMENT ON FUNCTION app_admin_list_profiles(text, integer, integer) IS 'Bounded admin-manager profile projection; logs every access and excludes auth credentials.';
COMMENT ON FUNCTION app_admin_list_jobs(text, text, integer, integer) IS 'Bounded admin-manager job oversight projection; read-only and audited.';
COMMENT ON FUNCTION app_admin_list_proposals(text, text, integer, integer) IS 'Bounded admin-manager proposal oversight projection; read-only and audited.';
COMMENT ON FUNCTION app_admin_list_contracts(text, text, integer, integer) IS 'Bounded admin-manager contract and fee-status projection; read-only and audited.';

COMMIT;
