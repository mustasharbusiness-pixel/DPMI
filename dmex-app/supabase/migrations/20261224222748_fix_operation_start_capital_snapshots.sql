-- Correct operation-start eligibility snapshots and serialize balance-affecting requests.
-- Snapshots capture capital in the operation's sole eligible asset only.
-- Pending/approved capital withdrawals are reserved and excluded.

CREATE OR REPLACE FUNCTION public.start_operation(p_operation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_status text;
  v_asset_code text;
  v_unit_price_usd numeric;
  v_asset_count integer;
  v_started_at timestamptz := clock_timestamp();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can start operations';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  SELECT status INTO v_status
  FROM public.operations
  WHERE id = p_operation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Operation not found';
  END IF;

  IF v_status NOT IN ('draft', 'planned') THEN
    RAISE EXCEPTION 'Only draft or planned operations can be started';
  END IF;

  SELECT count(*), min(asset_code), min(unit_price_usd)
  INTO v_asset_count, v_asset_code, v_unit_price_usd
  FROM public.operation_assets
  WHERE operation_id = p_operation_id;

  IF v_asset_count <> 1 THEN
    RAISE EXCEPTION 'An operation must have exactly one eligible asset before it can start';
  END IF;

  IF v_unit_price_usd IS NOT NULL AND v_unit_price_usd <= 0 THEN
    RAISE EXCEPTION 'The operation asset valuation price must be positive';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.operation_balance_snapshots
    WHERE operation_id = p_operation_id
  ) THEN
    RAISE EXCEPTION 'Operation snapshots already exist; this operation cannot be started again';
  END IF;

  INSERT INTO public.operation_balance_snapshots (
    operation_id, investor_id, asset_code, eligible_balance,
    valuation_price_usd, eligible_value_usd, captured_at
  )
  SELECT
    p_operation_id,
    balances.investor_id,
    v_asset_code,
    balances.ledger_balance - COALESCE(reserved.amount, 0),
    v_unit_price_usd,
    CASE
      WHEN v_unit_price_usd IS NOT NULL
      THEN (balances.ledger_balance - COALESCE(reserved.amount, 0)) * v_unit_price_usd
      ELSE NULL
    END,
    v_started_at
  FROM (
    SELECT
      l.investor_id,
      SUM(CASE
        WHEN l.direction = 'increase' THEN l.amount
        WHEN l.direction = 'decrease' THEN -l.amount
        ELSE 0
      END) AS ledger_balance
    FROM public.investor_asset_ledger l
    WHERE l.asset_code = v_asset_code
      AND l.balance_category = 'capital'
    GROUP BY l.investor_id
  ) balances
  LEFT JOIN (
    SELECT w.investor_id, SUM(w.amount) AS amount
    FROM public.withdrawal_requests w
    WHERE w.asset_code = v_asset_code
      AND w.request_type = 'capital'
      AND w.status IN ('pending', 'approved')
    GROUP BY w.investor_id
  ) reserved ON reserved.investor_id = balances.investor_id
  WHERE balances.ledger_balance - COALESCE(reserved.amount, 0) > 0;

  UPDATE public.operations
  SET status = 'active', started_at = v_started_at
  WHERE id = p_operation_id;
END;
$function$;

-- Serialize deposit approvals with operation starts.
CREATE OR REPLACE FUNCTION public.approve_deposit_request(p_deposit_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_investor_id uuid;
  v_asset_code text;
  v_amount numeric;
  v_reference text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can approve deposits';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  SELECT investor_id, asset_code, amount, reference
  INTO v_investor_id, v_asset_code, v_amount, v_reference
  FROM public.deposit_requests
  WHERE id = p_deposit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deposit request not found';
  END IF;

  UPDATE public.deposit_requests
  SET status = 'approved', processed_at = now()
  WHERE id = p_deposit_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only pending deposit requests can be approved';
  END IF;

  INSERT INTO public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction, balance_category,
    description, created_at, created_by
  )
  VALUES (
    v_investor_id, v_asset_code, v_amount, 'deposit', 'increase', 'capital',
    format('Deposit approved (reference: %s)', v_reference),
    now(), auth.uid()
  );
END;
$function$;

-- Serialize withdrawal request creation with operation starts, and validate request shape.
CREATE OR REPLACE FUNCTION public.submit_withdrawal_request(
  p_asset_code text, p_amount numeric, p_request_type text, p_investor_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_investor_id uuid := auth.uid();
BEGIN
  IF v_investor_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to submit a withdrawal request';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Withdrawal amount must be positive';
  END IF;
  IF p_request_type NOT IN ('capital', 'profit') THEN
    RAISE EXCEPTION 'Invalid withdrawal request type';
  END IF;
  IF p_asset_code IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.assets WHERE code = p_asset_code AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Invalid or inactive asset';
  END IF;
  IF p_request_type = 'profit' AND p_asset_code <> 'USD' THEN
    RAISE EXCEPTION 'Profit withdrawals must be in USD';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  INSERT INTO public.withdrawal_requests (
    investor_id, asset_code, amount, request_type, status, investor_note, created_at
  )
  VALUES (
    v_investor_id, p_asset_code, p_amount, p_request_type, 'pending',
    p_investor_note, now()
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.start_operation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_operation(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.approve_deposit_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_deposit_request(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) TO authenticated;
