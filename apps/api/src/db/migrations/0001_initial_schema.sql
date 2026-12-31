-- T-03: initial marketplace schema. Apply only to a disposable/local development database.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE profile_kind AS ENUM ('client', 'freelancer', 'both');
CREATE TYPE profile_visibility AS ENUM ('public', 'private');
CREATE TYPE job_status AS ENUM ('draft', 'published', 'paused', 'filled', 'cancelled');
CREATE TYPE proposal_status AS ENUM ('submitted', 'shortlisted', 'accepted', 'rejected', 'withdrawn');
CREATE TYPE contract_status AS ENUM ('pending', 'active', 'completed', 'cancelled');
CREATE TYPE payment_intent_status AS ENUM ('pending', 'detected', 'confirmed', 'expired', 'cancelled', 'failed');
CREATE TYPE chain_transaction_status AS ENUM ('observed', 'confirming', 'confirmed', 'rejected');
CREATE TYPE fee_status AS ENUM ('due', 'paid', 'waived', 'refunded');
CREATE TYPE fee_side AS ENUM ('client', 'freelancer');

CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  kind profile_kind NOT NULL,
  visibility profile_visibility NOT NULL DEFAULT 'public',
  display_name varchar(80) NOT NULL,
  headline varchar(140),
  bio text,
  country_code char(2),
  timezone varchar(64),
  hourly_rate_minor bigint CHECK (hourly_rate_minor IS NULL OR hourly_rate_minor >= 0),
  currency char(3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((hourly_rate_minor IS NULL) = (currency IS NULL)),
  CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$')
);

CREATE TABLE skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(64) NOT NULL UNIQUE,
  slug varchar(72) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE profile_skills (
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, skill_id)
);

CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  title varchar(140) NOT NULL,
  description text NOT NULL,
  status job_status NOT NULL DEFAULT 'draft',
  budget_min_minor bigint,
  budget_max_minor bigint,
  currency char(3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (budget_min_minor IS NULL OR budget_min_minor >= 0),
  CHECK (budget_max_minor IS NULL OR budget_max_minor >= 0),
  CHECK (budget_min_minor IS NULL OR budget_max_minor IS NULL OR budget_min_minor <= budget_max_minor),
  CHECK ((budget_min_minor IS NULL AND budget_max_minor IS NULL AND currency IS NULL)
      OR (currency IS NOT NULL AND currency ~ '^[A-Z]{3}$'))
);

CREATE TABLE proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
  freelancer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  cover_letter text NOT NULL,
  proposed_amount_minor bigint NOT NULL CHECK (proposed_amount_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status proposal_status NOT NULL DEFAULT 'submitted',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, freelancer_profile_id)
);

CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
  proposal_id uuid NOT NULL UNIQUE REFERENCES proposals(id) ON DELETE RESTRICT,
  client_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  freelancer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  status contract_status NOT NULL DEFAULT 'pending',
  agreed_amount_minor bigint NOT NULL CHECK (agreed_amount_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (client_profile_id <> freelancer_profile_id),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

CREATE TABLE payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
  payer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  side fee_side NOT NULL,
  network varchar(24) NOT NULL CHECK (network = 'tron'),
  asset_code varchar(24) NOT NULL,
  token_contract varchar(64) NOT NULL,
  amount_atomic numeric(78, 0) NOT NULL CHECK (amount_atomic > 0),
  destination_address varchar(64) NOT NULL,
  status payment_intent_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, side)
);

CREATE TABLE chain_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_intent_id uuid NOT NULL REFERENCES payment_intents(id) ON DELETE RESTRICT,
  network varchar(24) NOT NULL CHECK (network = 'tron'),
  transaction_hash varchar(128) NOT NULL,
  event_index integer NOT NULL DEFAULT 0 CHECK (event_index >= 0),
  from_address varchar(64) NOT NULL,
  to_address varchar(64) NOT NULL,
  amount_atomic numeric(78, 0) NOT NULL CHECK (amount_atomic > 0),
  confirmations integer NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  status chain_transaction_status NOT NULL DEFAULT 'observed',
  observed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (network, transaction_hash, event_index)
);

CREATE TABLE fee_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
  payer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  side fee_side NOT NULL,
  fee_rate_basis_points integer NOT NULL DEFAULT 300 CHECK (fee_rate_basis_points BETWEEN 0 AND 10000),
  basis_amount_minor bigint NOT NULL CHECK (basis_amount_minor >= 0),
  fee_amount_minor bigint NOT NULL CHECK (fee_amount_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status fee_status NOT NULL DEFAULT 'due',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contract_id, side)
);

CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
  reviewer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  reviewee_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment varchar(2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reviewer_profile_id <> reviewee_profile_id),
  UNIQUE (contract_id, reviewer_profile_id)
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid,
  action varchar(96) NOT NULL,
  entity_type varchar(64) NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX profiles_visibility_idx ON profiles (visibility, created_at DESC);
CREATE INDEX profile_skills_skill_idx ON profile_skills (skill_id, profile_id);
CREATE INDEX jobs_public_search_idx ON jobs (status, created_at DESC);
CREATE INDEX jobs_client_idx ON jobs (client_profile_id, created_at DESC);
CREATE INDEX proposals_job_status_idx ON proposals (job_id, status, created_at DESC);
CREATE INDEX proposals_freelancer_idx ON proposals (freelancer_profile_id, created_at DESC);
CREATE INDEX contracts_client_idx ON contracts (client_profile_id, created_at DESC);
CREATE INDEX contracts_freelancer_idx ON contracts (freelancer_profile_id, created_at DESC);
CREATE INDEX payment_intents_payer_idx ON payment_intents (payer_profile_id, status);
CREATE INDEX chain_transactions_intent_idx ON chain_transactions (payment_intent_id, status);
CREATE INDEX fee_ledger_payer_idx ON fee_ledger (payer_profile_id, status);
CREATE INDEX reviews_reviewee_idx ON reviews (reviewee_profile_id, created_at DESC);
CREATE INDEX audit_events_created_idx ON audit_events (created_at DESC);

CREATE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app_is_admin() RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT coalesce(current_setting('app.is_admin', true), 'false') = 'true' $$;

CREATE FUNCTION app_is_service() RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT coalesce(current_setting('app.is_service', true), 'false') = 'true' $$;

CREATE FUNCTION app_current_profile_kind() RETURNS profile_kind
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$ SELECT kind FROM profiles WHERE user_id = app_current_user_id() LIMIT 1 $$;

-- SECURITY DEFINER avoids recursive profile RLS evaluation. The API must set
-- app.user_id only after authenticating the request; clients never connect to Postgres.
CREATE FUNCTION app_current_profile_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$ SELECT id FROM profiles WHERE user_id = app_current_user_id() LIMIT 1 $$;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE chain_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_read ON profiles FOR SELECT
  USING (visibility = 'public' OR user_id = app_current_user_id() OR app_is_admin());
CREATE POLICY profiles_insert_self ON profiles FOR INSERT
  WITH CHECK (user_id = app_current_user_id());
CREATE POLICY profiles_update_self ON profiles FOR UPDATE
  USING (user_id = app_current_user_id() OR app_is_admin())
  WITH CHECK (user_id = app_current_user_id() OR app_is_admin());

CREATE POLICY skills_read ON skills FOR SELECT USING (true);
CREATE POLICY profile_skills_read ON profile_skills FOR SELECT
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = profile_id AND (p.visibility = 'public' OR p.user_id = app_current_user_id() OR app_is_admin())));
CREATE POLICY profile_skills_insert_self ON profile_skills FOR INSERT
  WITH CHECK (profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY profile_skills_delete_self ON profile_skills FOR DELETE
  USING (profile_id = app_current_profile_id() OR app_is_admin());

CREATE POLICY jobs_read ON jobs FOR SELECT
  USING (status = 'published' OR client_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY jobs_insert_client ON jobs FOR INSERT
  WITH CHECK (
    (client_profile_id = app_current_profile_id() AND app_current_profile_kind() IN ('client', 'both'))
    OR app_is_admin()
  );
CREATE POLICY jobs_update_client ON jobs FOR UPDATE
  USING (client_profile_id = app_current_profile_id() OR app_is_admin())
  WITH CHECK (
    (client_profile_id = app_current_profile_id() AND app_current_profile_kind() IN ('client', 'both'))
    OR app_is_admin()
  );

CREATE POLICY proposals_read_parties ON proposals FOR SELECT
  USING (freelancer_profile_id = app_current_profile_id()
    OR EXISTS (SELECT 1 FROM jobs j WHERE j.id = job_id AND j.client_profile_id = app_current_profile_id())
    OR app_is_admin());
CREATE POLICY proposals_insert_freelancer ON proposals FOR INSERT
  WITH CHECK (
    freelancer_profile_id = app_current_profile_id()
    AND app_current_profile_kind() IN ('freelancer', 'both')
    AND EXISTS (SELECT 1 FROM jobs j
      WHERE j.id = job_id AND j.status = 'published'
      AND j.client_profile_id <> freelancer_profile_id)
  );
CREATE POLICY proposals_update_parties ON proposals FOR UPDATE
  USING ((freelancer_profile_id = app_current_profile_id()
      AND app_current_profile_kind() IN ('freelancer', 'both'))
    OR EXISTS (SELECT 1 FROM jobs j WHERE j.id = job_id AND j.client_profile_id = app_current_profile_id())
    OR app_is_admin())
  WITH CHECK ((freelancer_profile_id = app_current_profile_id()
      AND app_current_profile_kind() IN ('freelancer', 'both'))
    OR EXISTS (SELECT 1 FROM jobs j WHERE j.id = job_id AND j.client_profile_id = app_current_profile_id())
    OR app_is_admin());

CREATE POLICY contracts_read_parties ON contracts FOR SELECT
  USING (client_profile_id = app_current_profile_id()
    OR freelancer_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY contracts_service_write ON contracts FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE POLICY payment_intents_read_payer ON payment_intents FOR SELECT
  USING (payer_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY payment_intents_service_write ON payment_intents FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE POLICY chain_transactions_read_payer ON chain_transactions FOR SELECT
  USING (EXISTS (SELECT 1 FROM payment_intents pi WHERE pi.id = payment_intent_id
    AND pi.payer_profile_id = app_current_profile_id()) OR app_is_admin());
CREATE POLICY chain_transactions_service_write ON chain_transactions FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE POLICY fee_ledger_read_payer ON fee_ledger FOR SELECT
  USING (payer_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY fee_ledger_service_write ON fee_ledger FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE POLICY reviews_read_public ON reviews FOR SELECT USING (true);
CREATE POLICY reviews_insert_contract_party ON reviews FOR INSERT
  WITH CHECK (
    reviewer_profile_id = app_current_profile_id()
    AND EXISTS (SELECT 1 FROM contracts c
      WHERE c.id = contract_id AND c.status = 'completed'
      AND (c.client_profile_id = reviewer_profile_id OR c.freelancer_profile_id = reviewer_profile_id)
      AND (c.client_profile_id = reviewee_profile_id OR c.freelancer_profile_id = reviewee_profile_id)
    )
  );

CREATE POLICY audit_events_admin_read ON audit_events FOR SELECT USING (app_is_admin());
CREATE POLICY audit_events_service_insert ON audit_events FOR INSERT
  WITH CHECK (app_is_service() OR app_is_admin());

COMMIT;
