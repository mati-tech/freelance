-- T-10: authenticated users can report marketplace content; only allowlisted admins can moderate.
BEGIN;

CREATE TYPE content_report_target AS ENUM ('profile', 'job', 'review');
CREATE TYPE content_report_reason AS ENUM ('spam', 'scam', 'harassment', 'inappropriate', 'impersonation', 'other');
CREATE TYPE content_report_status AS ENUM ('open', 'reviewing', 'resolved', 'dismissed');

CREATE TABLE content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  target_type content_report_target NOT NULL,
  target_id uuid NOT NULL,
  reason content_report_reason NOT NULL,
  details varchar(2000),
  status content_report_status NOT NULL DEFAULT 'open',
  moderator_note varchar(2000),
  reviewed_by_profile_id uuid REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_type <> 'profile' OR target_id <> reporter_profile_id),
  CHECK ((status IN ('open', 'reviewing') AND reviewed_by_profile_id IS NULL)
      OR (status IN ('resolved', 'dismissed') AND reviewed_by_profile_id IS NOT NULL))
);

CREATE INDEX content_reports_queue_idx ON content_reports (status, created_at ASC);
CREATE INDEX content_reports_reporter_idx ON content_reports (reporter_profile_id, created_at DESC);
CREATE UNIQUE INDEX content_reports_one_active_per_target_idx
  ON content_reports (reporter_profile_id, target_type, target_id)
  WHERE status IN ('open', 'reviewing');

ALTER TABLE content_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY content_reports_read_own_or_admin ON content_reports FOR SELECT
  USING (reporter_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY content_reports_insert_own ON content_reports FOR INSERT
  WITH CHECK (
    reporter_profile_id = app_current_profile_id()
    AND status = 'open'
    AND moderator_note IS NULL
    AND reviewed_by_profile_id IS NULL
  );
CREATE POLICY content_reports_update_admin ON content_reports FOR UPDATE
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

CREATE OR REPLACE FUNCTION validate_content_report_target() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (NEW.target_type = 'profile' AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = NEW.target_id))
    OR (NEW.target_type = 'job' AND NOT EXISTS (SELECT 1 FROM jobs WHERE id = NEW.target_id))
    OR (NEW.target_type = 'review' AND NOT EXISTS (SELECT 1 FROM reviews WHERE id = NEW.target_id)) THEN
    RAISE EXCEPTION 'reported content does not exist' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER content_reports_validate_target
  BEFORE INSERT ON content_reports
  FOR EACH ROW EXECUTE FUNCTION validate_content_report_target();

REVOKE ALL ON FUNCTION validate_content_report_target() FROM PUBLIC;

COMMENT ON TABLE content_reports IS
  'User-submitted abuse reports. Reporter can read own reports; only app_admin_users allowlisted admins can review or update.';
COMMIT;
