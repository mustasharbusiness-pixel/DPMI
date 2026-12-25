-- Add immutable audit trail entries to administrator deposit decisions.
-- Investor capital ledger credits remain separate from fund custody movements.
CREATE OR REPLACE FUNCTION public.approve_deposit_request(p_deposit_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_investor_id uuid; v_asset_code text; v_amount numeric; v_reference text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Only an authenticated administrator can approve deposits'; END IF;
  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fund control lock is missing'; END IF;
  SELECT investor_id, asset_code, amount, reference INTO v_investor_id, v_asset_code, v_amount, v_reference
  FROM public.deposit_requests WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit request not found'; END IF;
  UPDATE public.deposit_requests SET status = 'approved', processed_at = now()
  WHERE id = p_deposit_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only pending deposit requests can be approved'; END IF;
  INSERT INTO public.investor_asset_ledger (investor_id, asset_code, amount, entry_type, direction, balance_category, description, created_at, created_by)
  VALUES (v_investor_id, v_asset_code, v_amount, 'deposit', 'increase', 'capital', format('Deposit approved (reference: %s)', v_reference), now(), auth.uid());
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
  VALUES (auth.uid(), 'approve_deposit_request', 'deposit_requests', p_deposit_id,
    jsonb_build_object('investor_id',v_investor_id,'asset_code',v_asset_code,'amount',v_amount,'reference',v_reference));
END;
$function$;

CREATE OR REPLACE FUNCTION public.reject_deposit_request(p_deposit_id uuid, p_admin_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_investor_id uuid; v_asset_code text; v_amount numeric; v_reference text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Only an authenticated administrator can reject deposits'; END IF;
  SELECT investor_id, asset_code, amount, reference INTO v_investor_id, v_asset_code, v_amount, v_reference
  FROM public.deposit_requests WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit request not found'; END IF;
  UPDATE public.deposit_requests SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
  WHERE id = p_deposit_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only pending deposit requests can be rejected'; END IF;
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
  VALUES (auth.uid(), 'reject_deposit_request', 'deposit_requests', p_deposit_id,
    jsonb_build_object('investor_id',v_investor_id,'asset_code',v_asset_code,'amount',v_amount,'reference',v_reference,'admin_note',p_admin_note));
END;
$function$;

REVOKE ALL ON FUNCTION public.approve_deposit_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_deposit_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_deposit_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_deposit_request(uuid, text) TO authenticated;
