-- Step 3: make operation profit posting USD-denominated and idempotent.
-- A profit allocation is posted once per investor per operation.
CREATE UNIQUE INDEX IF NOT EXISTS investor_profit_operation_once
ON public.investor_asset_ledger (operation_id, investor_id)
WHERE operation_id IS NOT NULL
  AND balance_category = 'profit'
  AND entry_type IN ('profit', 'loss');

CREATE OR REPLACE FUNCTION public.approve_operation_profits(p_operation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_status text;
  v_allocation_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can approve operation profits';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  SELECT status INTO v_status
  FROM public.operations
  WHERE id = p_operation_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'closed' THEN
    RAISE EXCEPTION 'Operation must be closed before profit approval';
  END IF;

  SELECT count(*) INTO v_allocation_count
  FROM public.profit_allocations
  WHERE operation_id = p_operation_id;

  IF v_allocation_count = 0 THEN
    RAISE EXCEPTION 'No profit allocations exist for this operation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.investor_asset_ledger
    WHERE operation_id = p_operation_id
      AND balance_category = 'profit'
      AND entry_type IN ('profit', 'loss')
  ) THEN
    RAISE EXCEPTION 'Profit allocations for this operation have already been posted';
  END IF;

  UPDATE public.profit_allocations
  SET approved = true
  WHERE operation_id = p_operation_id;

  INSERT INTO public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction,
    balance_category, operation_id, description, created_by, created_at
  )
  SELECT
    a.investor_id, 'USD', abs(a.profit_usd),
    CASE WHEN a.profit_usd >= 0 THEN 'profit' ELSE 'loss' END,
    CASE WHEN a.profit_usd >= 0 THEN 'increase' ELSE 'decrease' END,
    'profit', a.operation_id,
    format('Operation #%s profit allocation', o.operation_number),
    auth.uid(), now()
  FROM public.profit_allocations a
  JOIN public.operations o ON o.id = a.operation_id
  WHERE a.operation_id = p_operation_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.approve_operation_profits(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_operation_profits(uuid) TO authenticated;
