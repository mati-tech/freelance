-- T-07: persist completed-contract fee quotes and explicit payer acceptance.
BEGIN;

CREATE TYPE fee_quote_status AS ENUM ('offered', 'accepted', 'expired');

-- Deliberately empty by default. Only reviewed token contracts can be enabled by a migration/owner operation.
CREATE TABLE fee_asset_allowlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  network varchar(24) NOT NULL CHECK (network = 'tron'),
  network_environment varchar(16) NOT NULL CHECK (network_environment IN ('nile', 'mainnet')),
  token_symbol varchar(16) NOT NULL CHECK (token_symbol ~ '^[A-Z0-9]{2,16}
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
  payer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  side fee_side NOT NULL,
  network varchar(24) NOT NULL DEFAULT 'tron' CHECK (network = 'tron'),
  network_environment varchar(16) NOT NULL DEFAULT 'nile' CHECK (network_environment = 'nile'),
  contract_amount_minor bigint NOT NULL CHECK (contract_amount_minor > 0),
  fee_base_minor bigint NOT NULL CHECK (fee_base_minor > 0),
  fee_rate_basis_points integer NOT NULL CHECK (fee_rate_basis_points = 300),
  fiat_fee_minor bigint NOT NULL CHECK (fiat_fee_minor > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  fiat_decimals smallint NOT NULL CHECK (fiat_decimals BETWEEN 0 AND 6),
  token_symbol varchar(16) NOT NULL CHECK (token_symbol ~ '^[A-Z0-9]{2,16}$'),
  token_contract varchar(64) NOT NULL CHECK (length(trim(token_contract)) > 0),
  token_decimals smallint NOT NULL CHECK (token_decimals BETWEEN 0 AND 36),
  rate_numerator numeric(78, 0) NOT NULL CHECK (rate_numerator > 0),
  rate_denominator numeric(78, 0) NOT NULL CHECK (rate_denominator > 0),
  rate_source varchar(128) NOT NULL CHECK (length(trim(rate_source)) > 0),
  rate_observed_at timestamptz NOT NULL,
  token_amount_atomic numeric(78, 0) NOT NULL CHECK (token_amount_atomic > 0),
  fiat_rounding varchar(8) NOT NULL CHECK (fiat_rounding IN ('down', 'up', 'half_up')),
  token_rounding varchar(8) NOT NULL CHECK (token_rounding IN ('down', 'up', 'half_up')),
  quoted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  status fee_quote_status NOT NULL DEFAULT 'offered',
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fee_base_minor <= contract_amount_minor),
  CHECK (rate_observed_at <= quoted_at),
  CHECK (expires_at > quoted_at),
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);

CREATE INDEX fee_quotes_payer_status_idx ON fee_quotes (payer_profile_id, status, created_at DESC);
CREATE INDEX fee_quotes_contract_idx ON fee_quotes (contract_id, side, created_at DESC);
CREATE UNIQUE INDEX fee_quotes_one_live_per_side_idx
  ON fee_quotes (contract_id, side)
  WHERE status IN ('offered', 'accepted');

ALTER TABLE fee_ledger
  ADD COLUMN quote_id uuid UNIQUE REFERENCES fee_quotes(id) ON DELETE RESTRICT;

ALTER TABLE fee_quotes ENABLE ROW LEVEL SECURITY;

CREATE POLICY fee_quotes_read_payer ON fee_quotes FOR SELECT
  USING (payer_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY fee_quotes_service_write ON fee_quotes FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE FUNCTION app_create_fee_quote(
  target_contract uuid,
  target_side fee_side,
  target_fee_base_minor bigint,
  target_fiat_fee_minor bigint,
  target_fiat_decimals smallint,
  target_token_symbol varchar,
  target_token_contract varchar,
  target_token_decimals smallint,
  target_rate_numerator numeric,
  target_rate_denominator numeric,
  target_rate_source varchar,
  target_rate_observed_at timestamptz,
  target_token_amount_atomic numeric,
  target_fiat_rounding varchar,
  target_token_rounding varchar,
  target_expires_at timestamptz
) RETURNS fee_quotes
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  contract_row contracts%ROWTYPE;
  payer_id uuid;
  quote_row fee_quotes%ROWTYPE;
  quote_time timestamptz := clock_timestamp();
BEGIN
  IF NOT app_is_service() THEN
    RAISE EXCEPTION 'fee quote creation requires the dedicated service role'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO contract_row
  FROM contracts
  WHERE id = target_contract
  FOR UPDATE;

  IF NOT FOUND OR contract_row.status <> 'completed' THEN
    RAISE EXCEPTION 'fee quotes require a completed contract'
      USING ERRCODE = 'check_violation';
  END IF;

  IF target_side = 'client' THEN
    payer_id := contract_row.client_profile_id;
  ELSE
    payer_id := contract_row.freelancer_profile_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM fee_asset_allowlist
    WHERE network = 'tron'
      AND network_environment = 'nile'
      AND token_symbol = target_token_symbol
      AND token_contract = target_token_contract
      AND token_decimals = target_token_decimals
      AND enabled
  ) THEN
    RAISE EXCEPTION 'fee token is not allowlisted for TRON Nile'
      USING ERRCODE = 'check_violation';
  END IF;

  IF target_fee_base_minor IS NULL OR target_fee_base_minor <= 0
    OR target_fee_base_minor > contract_row.agreed_amount_minor
    OR target_fiat_fee_minor IS NULL OR target_fiat_fee_minor <= 0
    OR target_fiat_decimals NOT BETWEEN 0 AND 6
    OR target_token_symbol !~ '^[A-Z0-9]{2,16}$'
    OR target_token_contract IS NULL OR length(trim(target_token_contract)) = 0
    OR target_token_decimals NOT BETWEEN 0 AND 36
    OR target_rate_numerator IS NULL OR target_rate_numerator <= 0 OR target_rate_numerator <> trunc(target_rate_numerator)
    OR target_rate_denominator IS NULL OR target_rate_denominator <= 0 OR target_rate_denominator <> trunc(target_rate_denominator)
    OR target_rate_source IS NULL OR length(trim(target_rate_source)) = 0
    OR target_rate_observed_at IS NULL OR target_rate_observed_at > quote_time
    OR target_token_amount_atomic IS NULL OR target_token_amount_atomic <= 0
    OR target_token_amount_atomic <> trunc(target_token_amount_atomic)
    OR target_fiat_rounding NOT IN ('down', 'up', 'half_up')
    OR target_token_rounding NOT IN ('down', 'up', 'half_up')
    OR target_expires_at IS NULL OR target_expires_at <= quote_time THEN
    RAISE EXCEPTION 'invalid fee quote inputs'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE fee_quotes
  SET status = 'expired'
  WHERE contract_id = target_contract
    AND side = target_side
    AND status = 'offered'
    AND expires_at <= quote_time;

  INSERT INTO fee_quotes (
    contract_id, payer_profile_id, side,
    contract_amount_minor, fee_base_minor, fee_rate_basis_points,
    fiat_fee_minor, currency, fiat_decimals,
    token_symbol, token_contract, token_decimals,
    rate_numerator, rate_denominator, rate_source, rate_observed_at,
    token_amount_atomic, fiat_rounding, token_rounding,
    quoted_at, expires_at
  ) VALUES (
    target_contract, payer_id, target_side,
    contract_row.agreed_amount_minor, target_fee_base_minor, 300,
    target_fiat_fee_minor, contract_row.currency, target_fiat_decimals,
    target_token_symbol, target_token_contract, target_token_decimals,
    target_rate_numerator, target_rate_denominator, target_rate_source, target_rate_observed_at,
    target_token_amount_atomic, target_fiat_rounding, target_token_rounding,
    quote_time, target_expires_at
  )
  RETURNING * INTO quote_row;

  RETURN quote_row;
END
$$;

CREATE FUNCTION app_accept_fee_quote(target_quote uuid)
RETURNS fee_quotes
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid := app_current_profile_id();
  quote_row fee_quotes%ROWTYPE;
  current_contract_status contract_status;
  accepted_row fee_quotes%ROWTYPE;
  ledger_row_id uuid;
BEGIN
  IF actor_profile IS NULL THEN
    RAISE EXCEPTION 'authenticated profile required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO quote_row
  FROM fee_quotes
  WHERE id = target_quote
  FOR UPDATE;

  IF NOT FOUND OR quote_row.payer_profile_id IS DISTINCT FROM actor_profile THEN
    RAISE EXCEPTION 'fee quote not found'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF quote_row.status = 'accepted' THEN
    RETURN quote_row;
  END IF;

  SELECT status INTO current_contract_status
  FROM contracts
  WHERE id = quote_row.contract_id;

  IF current_contract_status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'fee quote contract is no longer completed'
      USING ERRCODE = 'check_violation';
  END IF;

  IF quote_row.status <> 'offered' OR quote_row.expires_at <= clock_timestamp() THEN
    IF quote_row.status = 'offered' AND quote_row.expires_at <= clock_timestamp() THEN
      UPDATE fee_quotes SET status = 'expired' WHERE id = target_quote;
    END IF;
    RAISE EXCEPTION 'fee quote is expired or unavailable'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE fee_quotes
  SET status = 'accepted', accepted_at = clock_timestamp()
  WHERE id = target_quote
  RETURNING * INTO accepted_row;

  INSERT INTO fee_ledger (
    contract_id, payer_profile_id, side, fee_rate_basis_points,
    basis_amount_minor, fee_amount_minor, currency, status, quote_id
  ) VALUES (
    accepted_row.contract_id, accepted_row.payer_profile_id, accepted_row.side,
    accepted_row.fee_rate_basis_points, accepted_row.fee_base_minor,
    accepted_row.fiat_fee_minor, accepted_row.currency, 'due', accepted_row.id
  )
  ON CONFLICT (contract_id, side) DO UPDATE
    SET quote_id = EXCLUDED.quote_id
    WHERE fee_ledger.quote_id = EXCLUDED.quote_id
  RETURNING id INTO ledger_row_id;

  IF ledger_row_id IS NULL THEN
    RAISE EXCEPTION 'fee ledger already exists for a different quote'
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN accepted_row;
END
$$;

REVOKE ALL ON FUNCTION app_create_fee_quote(
  uuid, fee_side, bigint, bigint, smallint, varchar, varchar, smallint,
  numeric, numeric, varchar, timestamptz, numeric, varchar, varchar, timestamptz
) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_accept_fee_quote(uuid) FROM PUBLIC;

COMMENT ON TABLE fee_quotes IS
  'Immutable exchange-rate and token amount snapshot offered only after both contract parties confirm completion.';
COMMENT ON FUNCTION app_create_fee_quote(
  uuid, fee_side, bigint, bigint, smallint, varchar, varchar, smallint,
  numeric, numeric, varchar, timestamptz, numeric, varchar, varchar, timestamptz
) IS 'Service-only fee quote creation. Copies fiat contract amount/currency and requires a completed contract.';
COMMENT ON FUNCTION app_accept_fee_quote(uuid) IS
  'Allows only the quoted payer to accept an unexpired quote; acceptance creates the fiat-denominated due fee ledger entry.';

COMMIT;
),
  token_contract varchar(64) NOT NULL CHECK (length(trim(token_contract)) > 0),
  token_decimals smallint NOT NULL CHECK (token_decimals BETWEEN 0 AND 36),
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (network, network_environment, token_contract)
);
ALTER TABLE fee_asset_allowlist ENABLE ROW LEVEL SECURITY;
CREATE POLICY fee_asset_allowlist_service_read ON fee_asset_allowlist FOR SELECT
  USING (app_is_service());

CREATE TABLE fee_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
  payer_profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  side fee_side NOT NULL,
  contract_amount_minor bigint NOT NULL CHECK (contract_amount_minor > 0),
  fee_base_minor bigint NOT NULL CHECK (fee_base_minor > 0),
  fee_rate_basis_points integer NOT NULL CHECK (fee_rate_basis_points = 300),
  fiat_fee_minor bigint NOT NULL CHECK (fiat_fee_minor > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  fiat_decimals smallint NOT NULL CHECK (fiat_decimals BETWEEN 0 AND 6),
  token_symbol varchar(16) NOT NULL CHECK (token_symbol ~ '^[A-Z0-9]{2,16}$'),
  token_contract varchar(64) NOT NULL CHECK (length(trim(token_contract)) > 0),
  token_decimals smallint NOT NULL CHECK (token_decimals BETWEEN 0 AND 36),
  rate_numerator numeric(78, 0) NOT NULL CHECK (rate_numerator > 0),
  rate_denominator numeric(78, 0) NOT NULL CHECK (rate_denominator > 0),
  rate_source varchar(128) NOT NULL CHECK (length(trim(rate_source)) > 0),
  rate_observed_at timestamptz NOT NULL,
  token_amount_atomic numeric(78, 0) NOT NULL CHECK (token_amount_atomic > 0),
  fiat_rounding varchar(8) NOT NULL CHECK (fiat_rounding IN ('down', 'up', 'half_up')),
  token_rounding varchar(8) NOT NULL CHECK (token_rounding IN ('down', 'up', 'half_up')),
  quoted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  status fee_quote_status NOT NULL DEFAULT 'offered',
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fee_base_minor <= contract_amount_minor),
  CHECK (rate_observed_at <= quoted_at),
  CHECK (expires_at > quoted_at),
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);

CREATE INDEX fee_quotes_payer_status_idx ON fee_quotes (payer_profile_id, status, created_at DESC);
CREATE INDEX fee_quotes_contract_idx ON fee_quotes (contract_id, side, created_at DESC);
CREATE UNIQUE INDEX fee_quotes_one_live_per_side_idx
  ON fee_quotes (contract_id, side)
  WHERE status IN ('offered', 'accepted');

ALTER TABLE fee_ledger
  ADD COLUMN quote_id uuid UNIQUE REFERENCES fee_quotes(id) ON DELETE RESTRICT;

ALTER TABLE fee_quotes ENABLE ROW LEVEL SECURITY;

CREATE POLICY fee_quotes_read_payer ON fee_quotes FOR SELECT
  USING (payer_profile_id = app_current_profile_id() OR app_is_admin());
CREATE POLICY fee_quotes_service_write ON fee_quotes FOR ALL
  USING (app_is_service() OR app_is_admin())
  WITH CHECK (app_is_service() OR app_is_admin());

CREATE FUNCTION app_create_fee_quote(
  target_contract uuid,
  target_side fee_side,
  target_fee_base_minor bigint,
  target_fiat_fee_minor bigint,
  target_fiat_decimals smallint,
  target_token_symbol varchar,
  target_token_contract varchar,
  target_token_decimals smallint,
  target_rate_numerator numeric,
  target_rate_denominator numeric,
  target_rate_source varchar,
  target_rate_observed_at timestamptz,
  target_token_amount_atomic numeric,
  target_fiat_rounding varchar,
  target_token_rounding varchar,
  target_expires_at timestamptz
) RETURNS fee_quotes
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  contract_row contracts%ROWTYPE;
  payer_id uuid;
  quote_row fee_quotes%ROWTYPE;
  quote_time timestamptz := clock_timestamp();
BEGIN
  IF NOT app_is_service() THEN
    RAISE EXCEPTION 'fee quote creation requires the dedicated service role'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO contract_row
  FROM contracts
  WHERE id = target_contract
  FOR UPDATE;

  IF NOT FOUND OR contract_row.status <> 'completed' THEN
    RAISE EXCEPTION 'fee quotes require a completed contract'
      USING ERRCODE = 'check_violation';
  END IF;

  IF target_side = 'client' THEN
    payer_id := contract_row.client_profile_id;
  ELSE
    payer_id := contract_row.freelancer_profile_id;
  END IF;

  IF target_fee_base_minor IS NULL OR target_fee_base_minor <= 0
    OR target_fee_base_minor > contract_row.agreed_amount_minor
    OR target_fiat_fee_minor IS NULL OR target_fiat_fee_minor <= 0
    OR target_fiat_decimals NOT BETWEEN 0 AND 6
    OR target_token_symbol !~ '^[A-Z0-9]{2,16}$'
    OR target_token_contract IS NULL OR length(trim(target_token_contract)) = 0
    OR target_token_decimals NOT BETWEEN 0 AND 36
    OR target_rate_numerator IS NULL OR target_rate_numerator <= 0
    OR target_rate_denominator IS NULL OR target_rate_denominator <= 0
    OR target_rate_source IS NULL OR length(trim(target_rate_source)) = 0
    OR target_rate_observed_at IS NULL OR target_rate_observed_at > quote_time
    OR target_token_amount_atomic IS NULL OR target_token_amount_atomic <= 0
    OR target_fiat_rounding NOT IN ('down', 'up', 'half_up')
    OR target_token_rounding NOT IN ('down', 'up', 'half_up')
    OR target_expires_at IS NULL OR target_expires_at <= quote_time THEN
    RAISE EXCEPTION 'invalid fee quote inputs'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE fee_quotes
  SET status = 'expired'
  WHERE contract_id = target_contract
    AND side = target_side
    AND status = 'offered'
    AND expires_at <= quote_time;

  INSERT INTO fee_quotes (
    contract_id, payer_profile_id, side,
    contract_amount_minor, fee_base_minor, fee_rate_basis_points,
    fiat_fee_minor, currency, fiat_decimals,
    token_symbol, token_contract, token_decimals,
    rate_numerator, rate_denominator, rate_source, rate_observed_at,
    token_amount_atomic, fiat_rounding, token_rounding,
    quoted_at, expires_at
  ) VALUES (
    target_contract, payer_id, target_side,
    contract_row.agreed_amount_minor, target_fee_base_minor, 300,
    target_fiat_fee_minor, contract_row.currency, target_fiat_decimals,
    target_token_symbol, target_token_contract, target_token_decimals,
    target_rate_numerator, target_rate_denominator, target_rate_source, target_rate_observed_at,
    target_token_amount_atomic, target_fiat_rounding, target_token_rounding,
    quote_time, target_expires_at
  )
  RETURNING * INTO quote_row;

  RETURN quote_row;
END
$$;

CREATE FUNCTION app_accept_fee_quote(target_quote uuid)
RETURNS fee_quotes
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_profile uuid := app_current_profile_id();
  quote_row fee_quotes%ROWTYPE;
  current_contract_status contract_status;
  accepted_row fee_quotes%ROWTYPE;
  ledger_row_id uuid;
BEGIN
  IF actor_profile IS NULL THEN
    RAISE EXCEPTION 'authenticated profile required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO quote_row
  FROM fee_quotes
  WHERE id = target_quote
  FOR UPDATE;

  IF NOT FOUND OR quote_row.payer_profile_id IS DISTINCT FROM actor_profile THEN
    RAISE EXCEPTION 'fee quote not found'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF quote_row.status = 'accepted' THEN
    RETURN quote_row;
  END IF;

  SELECT status INTO current_contract_status
  FROM contracts
  WHERE id = quote_row.contract_id;

  IF current_contract_status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'fee quote contract is no longer completed'
      USING ERRCODE = 'check_violation';
  END IF;

  IF quote_row.status <> 'offered' OR quote_row.expires_at <= clock_timestamp() THEN
    IF quote_row.status = 'offered' AND quote_row.expires_at <= clock_timestamp() THEN
      UPDATE fee_quotes SET status = 'expired' WHERE id = target_quote;
    END IF;
    RAISE EXCEPTION 'fee quote is expired or unavailable'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE fee_quotes
  SET status = 'accepted', accepted_at = clock_timestamp()
  WHERE id = target_quote
  RETURNING * INTO accepted_row;

  INSERT INTO fee_ledger (
    contract_id, payer_profile_id, side, fee_rate_basis_points,
    basis_amount_minor, fee_amount_minor, currency, status, quote_id
  ) VALUES (
    accepted_row.contract_id, accepted_row.payer_profile_id, accepted_row.side,
    accepted_row.fee_rate_basis_points, accepted_row.fee_base_minor,
    accepted_row.fiat_fee_minor, accepted_row.currency, 'due', accepted_row.id
  )
  ON CONFLICT (contract_id, side) DO UPDATE
    SET quote_id = EXCLUDED.quote_id
    WHERE fee_ledger.quote_id = EXCLUDED.quote_id
  RETURNING id INTO ledger_row_id;

  IF ledger_row_id IS NULL THEN
    RAISE EXCEPTION 'fee ledger already exists for a different quote'
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN accepted_row;
END
$$;

REVOKE ALL ON FUNCTION app_create_fee_quote(
  uuid, fee_side, bigint, bigint, smallint, varchar, varchar, smallint,
  numeric, numeric, varchar, timestamptz, numeric, varchar, varchar, timestamptz
) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_accept_fee_quote(uuid) FROM PUBLIC;

COMMENT ON TABLE fee_quotes IS
  'Immutable exchange-rate and token amount snapshot offered only after both contract parties confirm completion.';
COMMENT ON FUNCTION app_create_fee_quote(
  uuid, fee_side, bigint, bigint, smallint, varchar, varchar, smallint,
  numeric, numeric, varchar, timestamptz, numeric, varchar, varchar, timestamptz
) IS 'Service-only fee quote creation. Copies fiat contract amount/currency and requires a completed contract.';
COMMENT ON FUNCTION app_accept_fee_quote(uuid) IS
  'Allows only the quoted payer to accept an unexpired quote; acceptance creates the fiat-denominated due fee ledger entry.';

COMMIT;
