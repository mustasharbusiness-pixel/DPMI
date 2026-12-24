-- Step 2: harden exposed SECURITY DEFINER RPCs.
-- Keep authenticated access only where the application needs an RPC.
-- Every privileged write RPC checks the active admin profile internally.

CREATE OR REPLACE FUNCTION public.approve_deposit_request(p_deposit_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_investor_id uuid; v_asset_code text; v_amount numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can approve deposits';
  END IF;
  SELECT investor_id, asset_code, amount INTO v_investor_id, v_asset_code, v_amount
  FROM public.deposit_requests WHERE id = p_deposit_id FOR UPDATE;
  IF v_investor_id IS NULL THEN RAISE EXCEPTION 'Deposit request not found'; END IF;
  UPDATE public.deposit_requests SET status = 'approved', processed_at = now()
  WHERE id = p_deposit_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only pending deposit requests can be approved'; END IF;
  INSERT INTO public.investor_asset_ledger
    (investor_id, asset_code, amount, entry_type, direction, balance_category, description, created_at)
  VALUES (v_investor_id, v_asset_code, v_amount, 'deposit', 'increase', 'capital',
    format('Deposit approved (reference: %s)', (SELECT reference FROM public.deposit_requests WHERE id = p_deposit_id)), now());
END;
$function$;

CREATE OR REPLACE FUNCTION public.reject_deposit_request(p_deposit_id uuid, p_admin_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can reject deposits';
  END IF;
  UPDATE public.deposit_requests SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
  WHERE id = p_deposit_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only pending deposit requests can be rejected'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.close_operation(p_operation_id uuid, p_gross_profit_usd numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can close operations';
  END IF;
  UPDATE public.operations SET status = 'closed', closed_at = now(), gross_profit_usd = p_gross_profit_usd
  WHERE id = p_operation_id AND status IN ('active', 'closing');
  IF NOT FOUND THEN RAISE EXCEPTION 'Operation not found or not in a closable state'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_operation(p_operation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_asset_code text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can start operations';
  END IF;
  SELECT asset_code INTO v_asset_code FROM public.operation_assets WHERE operation_id = p_operation_id;
  UPDATE public.operations SET status = 'active', started_at = now() WHERE id = p_operation_id;
  INSERT INTO public.operation_balance_snapshots
    (operation_id, investor_id, asset_code, balance_category, balance_amount, snapshot_type)
  SELECT p_operation_id, l.investor_id, l.asset_code, l.balance_category,
    SUM(CASE WHEN l.direction = 'increase' THEN l.amount ELSE -l.amount END), 'start'
  FROM public.investor_asset_ledger l
  WHERE l.asset_code = v_asset_code
  GROUP BY l.investor_id, l.asset_code, l.balance_category;
END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_operation_profits(p_operation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can approve operation profits';
  END IF;
  UPDATE public.profit_allocations SET approved = true
  WHERE operation_id = p_operation_id AND approved = false;
  INSERT INTO public.investor_asset_ledger
    (investor_id, asset_code, amount, entry_type, direction, balance_category, description, created_at)
  SELECT a.investor_id, a.eligible_asset_code, abs(a.profit_usd)::numeric,
    'profit_allocation', CASE WHEN a.profit_usd >= 0 THEN 'increase' ELSE 'decrease' END,
    'profit', format('Operation #%s profit allocation',
      (SELECT operation_number FROM public.operations WHERE id = p_operation_id)), now()
  FROM public.profit_allocations a WHERE a.operation_id = p_operation_id AND a.approved;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_withdrawal_request(
  p_asset_code text, p_amount numeric, p_request_type text, p_investor_note text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_investor_id uuid := auth.uid();
BEGIN
  IF v_investor_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to submit a withdrawal request';
  END IF;
  INSERT INTO public.withdrawal_requests
    (investor_id, asset_code, amount, request_type, status, investor_note, created_at)
  VALUES (v_investor_id, p_asset_code, p_amount, p_request_type, 'pending', p_investor_note, now());
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.approve_deposit_request(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reject_deposit_request(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.close_operation(uuid, numeric) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.start_operation(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.approve_operation_profits(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.approve_deposit_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_deposit_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_operation(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_operation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_operation_profits(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_withdrawal_request(text, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
