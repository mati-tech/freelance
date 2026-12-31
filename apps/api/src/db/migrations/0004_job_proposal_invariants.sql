-- T-05: enforce proposal decisions and one accepted proposal per job.
BEGIN;

CREATE OR REPLACE FUNCTION app_is_profile_party(target_profile uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM proposals p
    JOIN jobs j ON j.id = p.job_id
    WHERE (p.freelancer_profile_id = target_profile AND j.client_profile_id = app_current_profile_id())
       OR (j.client_profile_id = target_profile AND p.freelancer_profile_id = app_current_profile_id())
  )
  OR EXISTS (
    SELECT 1
    FROM contracts c
    WHERE (c.freelancer_profile_id = target_profile AND c.client_profile_id = app_current_profile_id())
       OR (c.client_profile_id = target_profile AND c.freelancer_profile_id = app_current_profile_id())
  );
$$;

CREATE OR REPLACE FUNCTION app_has_proposal_for_job(target_job uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM proposals p
    WHERE p.job_id = target_job
      AND p.freelancer_profile_id = app_current_profile_id()
  );
$$;

DROP POLICY IF EXISTS profiles_read ON profiles;
CREATE POLICY profiles_read ON profiles FOR SELECT
  USING (
    visibility = 'public'
    OR user_id = app_current_user_id()
    OR app_is_admin()
    OR app_is_profile_party(id)
  );

DROP POLICY IF EXISTS jobs_read ON jobs;
CREATE POLICY jobs_read ON jobs FOR SELECT
  USING (
    status = 'published'
    OR client_profile_id = app_current_profile_id()
    OR app_is_admin()
    OR app_has_proposal_for_job(id)
  );

COMMENT ON FUNCTION app_is_profile_party(uuid) IS
  'Allows the client and freelancer in an existing proposal or contract to view each other’s profiles.';
COMMENT ON FUNCTION app_has_proposal_for_job(uuid) IS
  'Allows a freelancer to continue viewing a job they have applied to, including after it is filled or paused.';

CREATE UNIQUE INDEX proposals_one_accepted_per_job_idx
  ON proposals (job_id)
  WHERE status = 'accepted';

CREATE OR REPLACE FUNCTION enforce_job_status_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_profile uuid;
BEGIN
  IF app_is_admin() THEN
    RETURN NEW;
  END IF;

  current_profile := app_current_profile_id();
  IF current_profile IS DISTINCT FROM OLD.client_profile_id THEN
    RAISE EXCEPTION 'only the owning client may change job status'
      USING ERRCODE = 'check_violation';
  END IF;

  -- The proposal-acceptance trigger is the only path that may fill a job.
  IF NEW.status = 'filled' AND pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF (OLD.status = 'draft' AND NEW.status IN ('published', 'cancelled'))
    OR (OLD.status = 'published' AND NEW.status IN ('paused', 'cancelled'))
    OR (OLD.status = 'paused' AND NEW.status IN ('published', 'cancelled')) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid job status transition'
    USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER jobs_status_transition
  BEFORE UPDATE OF status ON jobs
  FOR EACH ROW
  EXECUTE FUNCTION enforce_job_status_transition();

CREATE OR REPLACE FUNCTION enforce_proposal_status_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_profile uuid;
  job_client_profile uuid;
BEGIN
  IF app_is_admin() THEN
    RETURN NEW;
  END IF;

  current_profile := app_current_profile_id();
  SELECT client_profile_id
    INTO job_client_profile
    FROM jobs
    WHERE id = OLD.job_id;

  IF current_profile = OLD.freelancer_profile_id THEN
    IF OLD.status IN ('submitted', 'shortlisted') AND NEW.status = 'withdrawn' THEN
      RETURN NEW;
    END IF;
  ELSIF current_profile = job_client_profile THEN
    IF OLD.status IN ('submitted', 'shortlisted')
      AND NEW.status IN ('shortlisted', 'accepted', 'rejected') THEN
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'invalid proposal status transition'
    USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER proposals_status_transition
  BEFORE UPDATE OF status ON proposals
  FOR EACH ROW
  EXECUTE FUNCTION enforce_proposal_status_transition();

CREATE OR REPLACE FUNCTION close_job_after_proposal_acceptance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status <> 'accepted' THEN
    UPDATE proposals
      SET status = 'rejected', updated_at = now()
      WHERE job_id = NEW.job_id
        AND id <> NEW.id
        AND status IN ('submitted', 'shortlisted');

    UPDATE jobs
      SET status = 'filled', updated_at = now()
      WHERE id = NEW.job_id;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER proposals_acceptance_side_effects
  AFTER UPDATE OF status ON proposals
  FOR EACH ROW
  EXECUTE FUNCTION close_job_after_proposal_acceptance();

COMMENT ON INDEX proposals_one_accepted_per_job_idx IS
  'At most one accepted proposal per job; acceptance closes the job and rejects remaining open proposals.';
COMMENT ON FUNCTION enforce_job_status_transition() IS
  'Only the owning client may publish, pause, or cancel a job; filling is reserved for proposal acceptance.';
COMMENT ON FUNCTION enforce_proposal_status_transition() IS
  'Freelancers may withdraw their own open proposals; job owners may shortlist, accept, or reject open proposals.';
COMMENT ON FUNCTION close_job_after_proposal_acceptance() IS
  'Accepting a proposal atomically rejects other open proposals and marks the job filled.';

COMMIT;
