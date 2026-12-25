CREATE OR REPLACE FUNCTION public.close_operation(
  p_operation_id uuid,
  p_gross_profit_usd numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_status text;
  v_total_eligible numeric;
  v_expenses_usd numeric;
  v_net_result numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an authenticated administrator can close operations';
  END IF;

  IF p_gross_profit_usd IS NULL THEN
    RAISE EXCEPTION 'Gross result in USD is required';
  END IF;

  PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund control lock is missing';
  END IF;

  SELECT status INTO v_status
  FROM public.operations
  WHERE id = p_operation_id
  FOR UPDATE;

  IF NOT FOUND OR v_status NOT IN ('active', 'closing') THEN
    RAISE EXCEPTION 'Operation not found or not in a closable state';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profit_allocations
    WHERE operation_id = p_operation_id
  ) THEN
    RAISE EXCEPTION 'Profit allocations already exist for this operation';
  END IF;

  SELECT COALESCE(SUM(eligible_balance), 0)
  INTO v_total_eligible
  FROM public.operation_balance_snapshots
  WHERE operation_id = p_operation_id;

  IF v_total_eligible <= 0 THEN
    RAISE EXCEPTION 'No eligible investor capital snapshot exists for this operation';
  END IF;

  SELECT COALESCE(SUM(amount_usd), 0)
  INTO v_expenses_usd
  FROM public.operation_expenses
  WHERE operation_id = p_operation_id;

  v_net_result := ROUND(p_gross_profit_usd - v_expenses_usd, 2);

  WITH ranked AS (
    SELECT
      s.investor_id,
      s.asset_code,
      s.eligible_balance,
      ROW_NUMBER() OVER (ORDER BY s.investor_id) AS rn,
      COUNT(*) OVER () AS cnt,
      ROUND(v_net_result * s.eligible_balance / v_total_eligible, 2) AS rounded_share
    FROM public.operation_balance_snapshots s
    WHERE s.operation_id = p_operation_id
      AND s.eligible_balance > 0
  ),
  shares AS (
    SELECT
      investor_id,
      asset_code,
      eligible_balance,
      CASE
        WHEN rn = cnt THEN
          ROUND(v_net_result - COALESCE(
            SUM(rounded_share) OVER (
              ORDER BY rn
              ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
            ), 0
          ), 2)
        ELSE rounded_share
      END AS profit_usd
    FROM ranked
  )
  INSERT INTO public.profit_allocations (
    operation_id, investor_id, eligible_asset_code,
    eligible_balance, profit_usd, approved
  )
  SELECT
    p_operation_id, investor_id, asset_code,
    eligible_balance, profit_usd, false
  FROM shares
  WHERE v_net_result <> 0;

  UPDATE public.operations
  SET status = 'closed',
      closed_at = now(),
      gross_profit_usd = p_gross_profit_usd
  WHERE id = p_operation_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_operation(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_operation(uuid, numeric) TO authenticated;
