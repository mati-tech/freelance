-- T-14: expose narrowly scoped, read-only admin dashboard data.
BEGIN;

CREATE OR REPLACE FUNCTION app_admin_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin() THEN
    RAISE EXCEPTION 'admin access required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN jsonb_build_object(
    'members', (SELECT count(*) FROM profiles),
    'freelancers', (SELECT count(*) FROM profiles WHERE kind IN ('freelancer', 'both')),
    'clients', (SELECT count(*) FROM profiles WHERE kind IN ('client', 'both')),
    'jobs_total', (SELECT count(*) FROM jobs),
    'jobs_published', (SELECT count(*) FROM jobs WHERE status = 'published'),
    'proposals_total', (SELECT count(*) FROM proposals),
    'contracts_total', (SELECT count(*) FROM contracts),
    'contracts_completed', (SELECT count(*) FROM contracts WHERE status = 'completed'),
    'reviews_total', (SELECT count(*) FROM reviews),
    'reports_open', (SELECT count(*) FROM content_reports WHERE status = 'open'),
    'reports_reviewing', (SELECT count(*) FROM content_reports WHERE status = 'reviewing'),
    'fees_due', (SELECT count(*) FROM fee_ledger WHERE status = 'due'),
    'fees_paid', (SELECT count(*) FROM fee_ledger WHERE status = 'paid')
  );
END
$$;

CREATE OR REPLACE FUNCTION app_admin_recent_audit_events(p_limit integer DEFAULT 25)
RETURNS TABLE (
  id uuid,
  actor_user_id uuid,
  action varchar(96),
  entity_type varchar(64),
  entity_id uuid,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin() THEN
    RAISE EXCEPTION 'admin access required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'invalid audit page size' USING ERRCODE = 'check_violation';
  END IF;

  RETURN QUERY
    SELECT e.id, e.actor_user_id, e.action, e.entity_type, e.entity_id, e.created_at
    FROM audit_events e
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT p_limit;
END
$$;

REVOKE ALL ON FUNCTION app_admin_dashboard_overview() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_admin_recent_audit_events(integer) FROM PUBLIC;

COMMENT ON FUNCTION app_admin_dashboard_overview() IS
  'Read-only aggregate counts for authenticated admins; returns no member-level personal data.';
COMMENT ON FUNCTION app_admin_recent_audit_events(integer) IS
  'Read-only audit event metadata for admins; intentionally excludes event metadata payloads.';

COMMIT;
