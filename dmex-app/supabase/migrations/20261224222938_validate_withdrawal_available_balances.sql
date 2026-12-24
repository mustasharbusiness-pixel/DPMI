-- Validate withdrawal requests against available ledger balances and active reservations.
-- All balance-affecting RPCs serialize through fund_control(id=1).

CREATE OR REPLACE FUNCTION public.submit_withdrawal_request(
  p_asset_code text, p_amount numeric, p_request_type text, p_investor_note text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_investor_id uuid := auth.uid();
  v_balance_category text;
  v_balance numeric;
  v_reserved numeric;
  v_is_active boolean;
  v_role text;
BEGIN
  IF v_investor_id IS NULL THEN RAISE EXCEPTION 'You must be signed in to submit a withdrawal request'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Withdrawal amount must be positive'; END IF;
  IF p_request_type NOT IN ('capital', 'profit') THEN RAISE EXCEPTION 'Invalid withdrawal request type'; END IF;

  SELECT is_active, role INTO v_is_active, v_role FROM public.profiles WHERE id = v_investor_id;
  IF NOT FOUND OR v_is_active IS DISTINCT FROM true OR v_role <> 'investor' THEN
    RAISE EXCEPTION 'Only an active investor can request a withdrawal';
  END IF;

  IF p_asset_code IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.assets WHERE code = p_asset_code AND is_active = true
  ) THEN RAISE EXCEPTION 'Invalid or inactive asset'; END IF;

  IF p_request_type = 'profit' THEN
    IF p_asset_code <> 'USD' THEN RAISE EXCEPTION 'Profit withdrawals must be in USD'; END IF;
    v_balance_category := 'profit';
  ELSE
    v_balance_category := 'capital';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fund control lock is missing'; END IF;

  SELECT COALESCE(SUM(CASE WHEN l.direction = 'increase' THEN l.amount ELSE -l.amount END), 0)
  INTO v_balance FROM public.investor_asset_ledger l
  WHERE l.investor_id = v_investor_id AND l.asset_code = p_asset_code
    AND l.balance_category = v_balance_category;

  SELECT COALESCE(SUM(w.amount), 0) INTO v_reserved
  FROM public.withdrawal_requests w
  WHERE w.investor_id = v_investor_id AND w.asset_code = p_asset_code
    AND w.request_type = p_request_type AND w.status IN ('pending', 'approved');

  IF p_amount > v_balance - v_reserved THEN
    RAISE EXCEPTION 'Insufficient available balance. Balance: %, reserved: %, available: %',
      v_balance, v_reserved, GREATEST(v_balance - v_reserved, 0);
  END IF;

  INSERT INTO public.withdrawal_requests (
    investor_id, asset_code, amount, request_type, status, investor_note, created_at
  ) VALUES (v_investor_id, p_asset_code, p_amount, p_request_type, 'pending', p_investor_note, now());
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_withdrawal_request(
  p_request_id uuid, p_decision text, p_admin_note text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can review withdrawal requests';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN RAISE EXCEPTION 'Decision must be approved or rejected'; END IF;
  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fund control lock is missing'; END IF;

  SELECT status INTO v_status FROM public.withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal request not found'; END IF;
  IF v_status <> 'pending' THEN RAISE EXCEPTION 'Only pending requests can be reviewed'; END IF;

  UPDATE public.withdrawal_requests
  SET status = p_decision, admin_note = p_admin_note, reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
  SELECT auth.uid(), 'review_withdrawal_request', 'withdrawal_requests', w.id,
    jsonb_build_object('investor_id', w.investor_id, 'asset_code', w.asset_code,
      'amount', w.amount, 'request_type', w.request_type,
      'decision', p_decision, 'admin_note', p_admin_note)
  FROM public.withdrawal_requests w WHERE w.id = p_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pay_withdrawal_request(p_request_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_investor_id uuid; v_asset_code text; v_amount numeric; v_request_type text;
  v_status text; v_balance_category text; v_balance numeric; v_other_reserved numeric; v_ledger_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can process withdrawal payments';
  END IF;
  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fund control lock is missing'; END IF;

  SELECT investor_id, asset_code, amount, request_type, status
  INTO v_investor_id, v_asset_code, v_amount, v_request_type, v_status
  FROM public.withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal request not found'; END IF;
  IF v_status <> 'approved' THEN RAISE EXCEPTION 'Only approved requests can be paid'; END IF;

  IF v_request_type = 'capital' THEN v_balance_category := 'capital';
  ELSIF v_request_type = 'profit' AND v_asset_code = 'USD' THEN v_balance_category := 'profit';
  ELSE RAISE EXCEPTION 'Invalid withdrawal request configuration'; END IF;

  IF EXISTS (SELECT 1 FROM public.investor_asset_ledger WHERE withdrawal_request_id = p_request_id) THEN
    RAISE EXCEPTION 'This withdrawal has already been recorded in the ledger';
  END IF;

  SELECT COALESCE(SUM(CASE WHEN l.direction = 'increase' THEN l.amount ELSE -l.amount END), 0)
  INTO v_balance FROM public.investor_asset_ledger l
  WHERE l.investor_id = v_investor_id AND l.asset_code = v_asset_code
    AND l.balance_category = v_balance_category;

  SELECT COALESCE(SUM(w.amount), 0) INTO v_other_reserved
  FROM public.withdrawal_requests w
  WHERE w.investor_id = v_investor_id AND w.asset_code = v_asset_code
    AND w.request_type = v_request_type AND w.status IN ('pending', 'approved')
    AND w.id <> p_request_id;

  IF v_amount > v_balance - v_other_reserved THEN
    RAISE EXCEPTION 'Cannot pay withdrawal: available balance after other reservations is insufficient. Balance: %, other reservations: %, requested: %',
      v_balance, v_other_reserved, v_amount;
  END IF;

  INSERT INTO public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction, balance_category,
    withdrawal_request_id, description, created_by
  ) VALUES (
    v_investor_id, v_asset_code, v_amount, 'withdrawal', 'decrease',
    v_balance_category, p_request_id, 'Administrator-confirmed withdrawal payment', auth.uid()
  ) RETURNING id INTO v_ledger_id;

  UPDATE public.withdrawal_requests SET status = 'paid' WHERE id = p_request_id;
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
  VALUES (auth.uid(), 'pay_withdrawal_request', 'withdrawal_requests', p_request_id,
    jsonb_build_object('investor_id', v_investor_id, 'asset_code', v_asset_code,
      'amount', v_amount, 'request_type', v_request_type,
      'balance_category', v_balance_category, 'ledger_entry_id', v_ledger_id));
  RETURN v_ledger_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.review_withdrawal_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_withdrawal_request(uuid, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.pay_withdrawal_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_withdrawal_request(uuid) TO authenticated;
