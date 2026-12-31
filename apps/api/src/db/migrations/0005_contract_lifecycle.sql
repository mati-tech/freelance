-- T-06: create validated contracts from accepted proposals and require mutual completion.
BEGIN;

ALTER TABLE contracts
  ADD COLUMN client_completed_at timestamptz,
  ADD COLUMN freelancer_completed_at timestamptz;

ALTER TABLE contracts
  ADD CONSTRAINT contracts_completion_confirmations_check
    CHECK ((status = 'completed') = (client_completed_at IS NOT NULL AND freelancer_completed_at IS NOT NULL)),
  ADD CONSTRAINT contracts_active_started_check
    CHECK (status NOT IN ('active', 'completed') OR started_at IS NOT NULL),
  ADD CONSTRAINT contracts_cancelled_no_completion_check
    CHECK (status <> 'cancelled' OR (
      client_completed_at IS NULL AND freelancer_completed_at IS NULL AND completed_at IS NULL
    ));

CREATE UNIQUE INDEX contracts_one_per_job_idx ON contracts (job_id);

CREATE OR REPLACE FUNCTION enforce_contract_lifecycle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid;
  proposal_row record;
BEGIN
  actor_profile := app_current_profile_id();

  IF TG_OP = 'INSERT' THEN
    IF app_is_admin() THEN
      RETURN NEW;
    END IF;

    IF actor_profile IS DISTINCT FROM NEW.client_profile_id
      OR NEW.status <> 'pending'
      OR NEW.started_at IS NOT NULL
      OR NEW.completed_at IS NOT NULL
      OR NEW.client_completed_at IS NOT NULL
      OR NEW.freelancer_completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'contract must be created by the owning client in pending state'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT p.job_id, p.freelancer_profile_id, p.proposed_amount_minor, p.currency,
           p.status AS proposal_status, j.client_profile_id, j.status AS job_status
      INTO proposal_row
      FROM proposals p
      JOIN jobs j ON j.id = p.job_id
      WHERE p.id = NEW.proposal_id;

    IF NOT FOUND
      OR proposal_row.proposal_status <> 'accepted'
      OR proposal_row.job_status <> 'filled'
      OR NEW.job_id IS DISTINCT FROM proposal_row.job_id
      OR NEW.client_profile_id IS DISTINCT FROM proposal_row.client_profile_id
      OR NEW.freelancer_profile_id IS DISTINCT FROM proposal_row.freelancer_profile_id
      OR NEW.agreed_amount_minor IS DISTINCT FROM proposal_row.proposed_amount_minor
      OR NEW.currency IS DISTINCT FROM proposal_row.currency THEN
      RAISE EXCEPTION 'contract must exactly match an accepted proposal'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF app_is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.job_id IS DISTINCT FROM OLD.job_id
    OR NEW.proposal_id IS DISTINCT FROM OLD.proposal_id
    OR NEW.client_profile_id IS DISTINCT FROM OLD.client_profile_id
    OR NEW.freelancer_profile_id IS DISTINCT FROM OLD.freelancer_profile_id
    OR NEW.agreed_amount_minor IS DISTINCT FROM OLD.agreed_amount_minor
    OR NEW.currency IS DISTINCT FROM OLD.currency
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'contract terms and parties are immutable'
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'pending'
    AND NEW.status = 'active'
    AND actor_profile = OLD.freelancer_profile_id
    AND OLD.started_at IS NULL
    AND NEW.started_at IS NOT NULL
    AND NEW.completed_at IS NULL
    AND NEW.client_completed_at IS NULL
    AND NEW.freelancer_completed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'pending'
    AND NEW.status = 'cancelled'
    AND actor_profile = OLD.client_profile_id
    AND NEW.started_at IS NULL
    AND NEW.completed_at IS NULL
    AND NEW.client_completed_at IS NULL
    AND NEW.freelancer_completed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'active' AND NEW.status IN ('active', 'completed') THEN
    IF actor_profile = OLD.client_profile_id
      AND OLD.client_completed_at IS NULL
      AND NEW.client_completed_at IS NOT NULL
      AND NEW.freelancer_completed_at IS NOT DISTINCT FROM OLD.freelancer_completed_at THEN
      IF NEW.status = 'completed'
        AND NEW.client_completed_at IS NOT NULL
        AND NEW.freelancer_completed_at IS NOT NULL
        AND NEW.completed_at IS NOT NULL THEN
        RETURN NEW;
      ELSIF NEW.status = 'active'
        AND NEW.freelancer_completed_at IS NULL
        AND NEW.completed_at IS NULL THEN
        RETURN NEW;
      END IF;
    ELSIF actor_profile = OLD.freelancer_profile_id
      AND OLD.freelancer_completed_at IS NULL
      AND NEW.freelancer_completed_at IS NOT NULL
      AND NEW.client_completed_at IS NOT DISTINCT FROM OLD.client_completed_at THEN
      IF NEW.status = 'completed'
        AND NEW.client_completed_at IS NOT NULL
        AND NEW.freelancer_completed_at IS NOT NULL
        AND NEW.completed_at IS NOT NULL THEN
        RETURN NEW;
      ELSIF NEW.status = 'active'
        AND NEW.client_completed_at IS NULL
        AND NEW.completed_at IS NULL THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;

  RAISE EXCEPTION 'invalid contract status transition'
    USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER contracts_lifecycle_guard
  BEFORE INSERT OR UPDATE ON contracts
  FOR EACH ROW
  EXECUTE FUNCTION enforce_contract_lifecycle();

CREATE OR REPLACE FUNCTION app_create_contract_from_accepted_proposal(target_proposal uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid;
  target_job uuid;
  proposal_row record;
  created_contract contracts%ROWTYPE;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT job_id INTO target_job FROM proposals WHERE id = target_proposal;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'proposal not found' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(target_job::text, 0));

  SELECT p.job_id, p.freelancer_profile_id, p.proposed_amount_minor, p.currency,
         p.status AS proposal_status, j.client_profile_id, j.status AS job_status
    INTO proposal_row
    FROM proposals p
    JOIN jobs j ON j.id = p.job_id
    WHERE p.id = target_proposal
    FOR UPDATE OF p, j;

  IF actor_profile IS DISTINCT FROM proposal_row.client_profile_id THEN
    RAISE EXCEPTION 'only the client may create a contract' USING ERRCODE = 'check_violation';
  END IF;
  IF proposal_row.proposal_status <> 'accepted' OR proposal_row.job_status <> 'filled' THEN
    RAISE EXCEPTION 'proposal must be accepted before contract creation' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO contracts (
    job_id, proposal_id, client_profile_id, freelancer_profile_id,
    agreed_amount_minor, currency
  ) VALUES (
    proposal_row.job_id, target_proposal, proposal_row.client_profile_id,
    proposal_row.freelancer_profile_id, proposal_row.proposed_amount_minor,
    proposal_row.currency
  )
  RETURNING * INTO created_contract;

  RETURN created_contract;
END
$$;

CREATE OR REPLACE FUNCTION app_accept_contract(target_contract uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid;
  current_contract contracts%ROWTYPE;
  updated_contract contracts%ROWTYPE;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO current_contract FROM contracts WHERE id = target_contract FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'contract not found' USING ERRCODE = 'check_violation';
  END IF;
  IF actor_profile IS DISTINCT FROM current_contract.freelancer_profile_id
    OR current_contract.status <> 'pending' THEN
    RAISE EXCEPTION 'only the freelancer may accept a pending contract' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE contracts SET status = 'active', started_at = now()
  WHERE id = target_contract
  RETURNING * INTO updated_contract;
  RETURN updated_contract;
END
$$;

CREATE OR REPLACE FUNCTION app_cancel_pending_contract(target_contract uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid;
  current_contract contracts%ROWTYPE;
  updated_contract contracts%ROWTYPE;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO current_contract FROM contracts WHERE id = target_contract FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'contract not found' USING ERRCODE = 'check_violation';
  END IF;
  IF actor_profile IS DISTINCT FROM current_contract.client_profile_id
    OR current_contract.status <> 'pending' THEN
    RAISE EXCEPTION 'only the client may cancel a pending contract' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE contracts SET status = 'cancelled'
  WHERE id = target_contract
  RETURNING * INTO updated_contract;
  RETURN updated_contract;
END
$$;

CREATE OR REPLACE FUNCTION app_confirm_contract_completion(target_contract uuid)
RETURNS contracts
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid;
  current_contract contracts%ROWTYPE;
  updated_contract contracts%ROWTYPE;
BEGIN
  actor_profile := app_current_profile_id();
  SELECT * INTO current_contract FROM contracts WHERE id = target_contract FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'contract not found' USING ERRCODE = 'check_violation';
  END IF;
  IF current_contract.status <> 'active'
    OR (actor_profile IS DISTINCT FROM current_contract.client_profile_id
      AND actor_profile IS DISTINCT FROM current_contract.freelancer_profile_id) THEN
    RAISE EXCEPTION 'only an active contract party may confirm completion' USING ERRCODE = 'check_violation';
  END IF;

  IF actor_profile = current_contract.client_profile_id THEN
    IF current_contract.client_completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'client completion already confirmed' USING ERRCODE = 'check_violation';
    END IF;
    IF current_contract.freelancer_completed_at IS NOT NULL THEN
      UPDATE contracts
        SET client_completed_at = now(), status = 'completed', completed_at = now()
        WHERE id = target_contract
        RETURNING * INTO updated_contract;
    ELSE
      UPDATE contracts SET client_completed_at = now()
        WHERE id = target_contract
        RETURNING * INTO updated_contract;
    END IF;
  ELSE
    IF current_contract.freelancer_completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'freelancer completion already confirmed' USING ERRCODE = 'check_violation';
    END IF;
    IF current_contract.client_completed_at IS NOT NULL THEN
      UPDATE contracts
        SET freelancer_completed_at = now(), status = 'completed', completed_at = now()
        WHERE id = target_contract
        RETURNING * INTO updated_contract;
    ELSE
      UPDATE contracts SET freelancer_completed_at = now()
        WHERE id = target_contract
        RETURNING * INTO updated_contract;
    END IF;
  END IF;

  RETURN updated_contract;
END
$$;

REVOKE ALL ON FUNCTION app_create_contract_from_accepted_proposal(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_accept_contract(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_cancel_pending_contract(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_confirm_contract_completion(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_contract_lifecycle() FROM PUBLIC;

COMMENT ON FUNCTION app_create_contract_from_accepted_proposal(uuid) IS
  'Creates an immutable pending contract for the client from their accepted proposal.';
COMMENT ON FUNCTION app_accept_contract(uuid) IS
  'Allows only the selected freelancer to activate a pending contract.';
COMMENT ON FUNCTION app_cancel_pending_contract(uuid) IS
  'Allows only the client to cancel a pending contract before work starts.';
COMMENT ON FUNCTION app_confirm_contract_completion(uuid) IS
  'Records one party completion confirmation and completes the contract only after both parties confirm.';

COMMIT;
