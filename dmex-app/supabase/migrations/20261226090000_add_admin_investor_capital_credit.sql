-- Allow administrators to directly credit an investor's capital balance,
-- without routing through the investor-submitted deposit_requests flow.
-- Used for initial funding, corrections, etc. Serialized through
-- fund_control(id=1) like every other balance-affecting RPC, and audited.

CREATE OR REPLACE FUNCTION public.admin_add_investor_capital(
  p_investor_id uuid,
  p_asset_code text,
  p_amount numeric,
  p_description text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_investor_active boolean;
  v_investor_role text;
  v_ledger_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can add investor capital';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  IF p_asset_code IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.assets WHERE code = p_asset_code AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Invalid or inactive asset';
  END IF;

  SELECT is_active, role INTO v_investor_active, v_investor_role
  FROM public.profiles WHERE id = p_investor_id;

  IF NOT FOUND OR v_investor_role <> 'investor' OR v_investor_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Target must be an active investor account';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  INSERT INTO public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction, balance_category,
    description, created_by, created_at
  ) VALUES (
    p_investor_id, p_asset_code, p_amount, 'admin_capital_adjustment', 'increase', 'capital',
    COALESCE(NULLIF(BTRIM(p_description), ''), 'Capital added by administrator'),
    auth.uid(), now()
  ) RETURNING id INTO v_ledger_id;

  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
  VALUES (auth.uid(), 'admin_add_investor_capital', 'investor_asset_ledger', v_ledger_id,
    jsonb_build_object('investor_id', p_investor_id, 'asset_code', p_asset_code,
      'amount', p_amount, 'description', p_description));

  RETURN v_ledger_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_add_investor_capital(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_investor_capital(uuid, text, numeric, text) TO authenticated;
