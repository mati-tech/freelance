-- T-17: audited, read-only fee and payment oversight for admin managers.
BEGIN;
CREATE OR REPLACE FUNCTION app_admin_list_fees(
  p_search text DEFAULT '', p_status text DEFAULT '', p_limit integer DEFAULT 50, p_offset integer DEFAULT 0
)
RETURNS TABLE (
  fee_id uuid, contract_id uuid, job_id uuid, job_title varchar(140),
  payer_profile_id uuid, payer_name varchar(80), side fee_side,
  fee_rate_basis_points integer, basis_amount_minor bigint, fee_amount_minor bigint,
  currency char(3), fee_status fee_status, fee_created_at timestamptz,
  quote_id uuid, token_symbol varchar(16), token_contract varchar(64), token_decimals smallint,
  token_amount_atomic numeric(78, 0), quote_status fee_quote_status, quoted_at timestamptz, quote_expires_at timestamptz,
  payment_intent_id uuid, payment_status payment_intent_status, network varchar(24), asset_code varchar(24),
  intent_amount_atomic numeric(78, 0), destination_address varchar(64),
  transaction_hash varchar(128), chain_status chain_transaction_status, confirmations integer, transaction_observed_at timestamptz
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_is_admin_manager() THEN RAISE EXCEPTION 'admin manager access required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_limit < 1 OR p_limit > 100 OR p_offset < 0 OR p_offset > 10000
    OR length(COALESCE(p_search, '')) > 100
    OR (p_status <> '' AND p_status NOT IN ('due', 'paid', 'waived', 'refunded')) THEN
    RAISE EXCEPTION 'invalid fee search bounds' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO audit_events (actor_user_id, action, entity_type)
  VALUES (app_current_user_id(), 'admin.fees_viewed', 'fee_ledger');
  RETURN QUERY
    SELECT fl.id, fl.contract_id, c.job_id, j.title, fl.payer_profile_id, payer.display_name, fl.side,
      fl.fee_rate_basis_points, fl.basis_amount_minor, fl.fee_amount_minor, fl.currency, fl.status, fl.created_at,
      q.id, q.token_symbol, q.token_contract, q.token_decimals, q.token_amount_atomic, q.status, q.quoted_at, q.expires_at,
      pi.id, pi.status, pi.network, pi.asset_code, pi.amount_atomic, pi.destination_address,
      tx.transaction_hash, tx.status, tx.confirmations, tx.observed_at
    FROM fee_ledger fl
    JOIN contracts c ON c.id = fl.contract_id
    JOIN jobs j ON j.id = c.job_id
    JOIN profiles payer ON payer.id = fl.payer_profile_id
    LEFT JOIN fee_quotes q ON q.id = fl.quote_id
    LEFT JOIN payment_intents pi ON pi.contract_id = fl.contract_id AND pi.side = fl.side
    LEFT JOIN LATERAL (
      SELECT ct.transaction_hash, ct.status, ct.confirmations, ct.observed_at
      FROM chain_transactions ct WHERE ct.payment_intent_id = pi.id
      ORDER BY ct.observed_at DESC, ct.id DESC LIMIT 1
    ) tx ON true
    WHERE (COALESCE(p_search, '') = '' OR j.title ILIKE '%' || p_search || '%'
      OR payer.display_name ILIKE '%' || p_search || '%'
      OR fl.contract_id::text ILIKE '%' || p_search || '%'
      OR COALESCE(tx.transaction_hash, '') ILIKE '%' || p_search || '%')
      AND (COALESCE(p_status, '') = '' OR fl.status::text = p_status)
    ORDER BY fl.created_at DESC, fl.id LIMIT p_limit OFFSET p_offset;
END
$$;
REVOKE ALL ON FUNCTION app_admin_list_fees(text, text, integer, integer) FROM PUBLIC;
COMMENT ON FUNCTION app_admin_list_fees(text, text, integer, integer) IS
  'Bounded manager-only fee, quote, payment-intent, and latest chain-transaction projection; read-only and audited.';
COMMIT;
