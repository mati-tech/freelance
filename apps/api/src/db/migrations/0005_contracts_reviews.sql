-- T-06: contracts require freelancer acceptance; completion is mutual; reviews are one-per-party.
BEGIN;

ALTER TABLE contracts
  ADD COLUMN freelancer_accepted_at timestamptz,
  ADD COLUMN client_completed_at timestamptz,
  ADD COLUMN freelancer_completed_at timestamptz;

ALTER TABLE contracts
  ADD CONSTRAINT contracts_acceptance_state_check CHECK (
    (status = 'pending' AND freelancer_accepted_at IS NULL
      AND started_at IS NULL AND client_completed_at IS NULL AND freelancer_completed_at IS NULL)
    OR
    (status = 'active' AND freelancer_accepted_at IS NOT NULL
      AND started_at IS NOT NULL AND completed_at IS NULL)
    OR
    (status = 'completed' AND freelancer_accepted_at IS NOT NULL
      AND started_at IS NOT NULL AND client_completed_at IS NOT NULL
      AND freelancer_completed_at IS NOT NULL AND completed_at IS NOT NULL)
    OR (status = 'cancelled')
  );

CREATE INDEX contracts_status_created_idx ON contracts (status, created_at DESC);

CREATE OR REPLACE FUNCTION create_contract_from_accepted_proposal(target_proposal uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  selected_proposal proposals%ROWTYPE;
  selected_job jobs%ROWTYPE;
  created_contract contracts%ROWTYPE;
  actor_profile uuid;
BEGIN
  actor_profile := app_current_profile_id();
  IF actor_profile IS NULL THEN
    RAISE EXCEPTION 'profile required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO selected_proposal FROM proposals WHERE id = target_proposal FOR UPDATE;
  IF NOT FOUND OR selected_proposal.status <> 'accepted' THEN
    RAISE EXCEPTION 'accepted proposal not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO selected_job FROM jobs WHERE id = selected_proposal.job_id FOR UPDATE;
  IF NOT FOUND OR selected_job.client_profile_id <> actor_profile THEN
    RAISE EXCEPTION 'only the owning client can create a contract' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF EXISTS (SELECT 1 FROM contracts WHERE proposal_id = target_proposal) THEN
    RAISE EXCEPTION 'contract already exists for proposal' USING ERRCODE = '23505';
  END IF;
  INSERT INTO contracts (
    job_id, proposal_id, client_profile_id, freelancer_profile_id,
    status, agreed_amount_minor, currency
  ) VALUES (
    selected_job.id, selected_proposal.id, selected_job.client_profile_id,
    selected_proposal.freelancer_profile_id, 'pending',
    selected_proposal.proposed_amount_minor, selected_proposal.currency
  ) RETURNING * INTO created_contract;
  RETURN created_contract;
END
$$;

CREATE OR REPLACE FUNCTION accept_contract(target_contract uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE selected contracts%ROWTYPE; actor_profile uuid;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO selected FROM contracts WHERE id = target_contract FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract not found' USING ERRCODE = 'P0002'; END IF;
  IF actor_profile IS DISTINCT FROM selected.freelancer_profile_id THEN
    RAISE EXCEPTION 'only the freelancer can accept' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF selected.status <> 'pending' THEN
    RAISE EXCEPTION 'contract is not pending' USING ERRCODE = '23514';
  END IF;
  UPDATE contracts SET status = 'active', freelancer_accepted_at = now(), started_at = now()
   WHERE id = target_contract RETURNING * INTO selected;
  RETURN selected;
END
$$;

CREATE OR REPLACE FUNCTION confirm_contract_completion(target_contract uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE selected contracts%ROWTYPE; actor_profile uuid;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO selected FROM contracts WHERE id = target_contract FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'contract not found' USING ERRCODE = 'P0002'; END IF;
  IF actor_profile IS DISTINCT FROM selected.client_profile_id
     AND actor_profile IS DISTINCT FROM selected.freelancer_profile_id THEN
    RAISE EXCEPTION 'only a contract party can confirm completion' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF selected.status <> 'active' THEN
    RAISE EXCEPTION 'contract is not active' USING ERRCODE = '23514';
  END IF;
  IF actor_profile = selected.client_profile_id THEN
    UPDATE contracts SET client_completed_at = coalesce(client_completed_at, now())
     WHERE id = target_contract RETURNING * INTO selected;
  ELSE
    UPDATE contracts SET freelancer_completed_at = coalesce(freelancer_completed_at, now())
     WHERE id = target_contract RETURNING * INTO selected;
  END IF;
  IF selected.client_completed_at IS NOT NULL AND selected.freelancer_completed_at IS NOT NULL THEN
    UPDATE contracts SET status = 'completed', completed_at = now()
     WHERE id = target_contract RETURNING * INTO selected;
  END IF;
  RETURN selected;
END
$$;

CREATE OR REPLACE FUNCTION create_contract_review(target_contract uuid, target_rating smallint, target_comment text)
RETURNS reviews
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE selected contracts%ROWTYPE; actor_profile uuid; target_reviewee uuid; created_review reviews%ROWTYPE;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO selected FROM contracts WHERE id = target_contract;
  IF NOT FOUND OR selected.status <> 'completed' THEN
    RAISE EXCEPTION 'completed contract not found' USING ERRCODE = 'P0002';
  END IF;
  IF actor_profile = selected.client_profile_id THEN
    target_reviewee := selected.freelancer_profile_id;
  ELSIF actor_profile = selected.freelancer_profile_id THEN
    target_reviewee := selected.client_profile_id;
  ELSE
    RAISE EXCEPTION 'only a contract party can review' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO reviews (contract_id, reviewer_profile_id, reviewee_profile_id, rating, comment)
  VALUES (target_contract, actor_profile, target_reviewee, target_rating, nullif(btrim(target_comment), ''))
  RETURNING * INTO created_review;
  RETURN created_review;
END
$$;

REVOKE ALL ON FUNCTION create_contract_from_accepted_proposal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION accept_contract(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirm_contract_completion(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION create_contract_review(uuid, smallint, text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'freelance_app_runtime') THEN
    GRANT EXECUTE ON FUNCTION create_contract_from_accepted_proposal(uuid) TO freelance_app_runtime;
    GRANT EXECUTE ON FUNCTION accept_contract(uuid) TO freelance_app_runtime;
    GRANT EXECUTE ON FUNCTION confirm_contract_completion(uuid) TO freelance_app_runtime;
    GRANT EXECUTE ON FUNCTION create_contract_review(uuid, smallint, text) TO freelance_app_runtime;
  END IF;
END
$$;

COMMIT;
