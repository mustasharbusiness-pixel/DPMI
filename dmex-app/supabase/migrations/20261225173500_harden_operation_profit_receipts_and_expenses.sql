-- Harden operation profit receipt and expense accounting.
-- A receipt may be recorded only once, after all investor allocations are approved
-- and all operation asset transfers have been returned.

CREATE OR REPLACE FUNCTION public.record_operation_profit(
    p_operation_id uuid,
    p_reference_number text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_gross numeric;
    v_outstanding numeric;
    v_id uuid;
    v_allocation_count integer;
    v_all_approved boolean;
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator only';
    END IF;

    PERFORM 1 FROM public.fund_control WHERE id = 1 FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Fund control lock is missing';
    END IF;

    PERFORM 1 FROM public.operations
    WHERE id = p_operation_id AND status = 'closed'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Operation must be closed';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.fund_asset_ledger
        WHERE operation_id = p_operation_id
          AND asset_code = 'USD'
          AND entry_type = 'deposit'
          AND description = 'Confirmed operation profit received'
    ) THEN
        RAISE EXCEPTION 'Operation profit receipt has already been recorded';
    END IF;

    SELECT COALESCE(SUM(CASE
        WHEN entry_type = 'operation' AND direction = 'decrease' THEN amount
        WHEN entry_type = 'operation_return' AND direction = 'increase' THEN -amount
        ELSE 0 END), 0)
    INTO v_outstanding
    FROM public.fund_asset_ledger
    WHERE operation_id = p_operation_id;

    IF v_outstanding <> 0 THEN
        RAISE EXCEPTION 'Not fully returned. Outstanding: %', v_outstanding;
    END IF;

    SELECT COUNT(*), COALESCE(BOOL_AND(approved), false)
    INTO v_allocation_count, v_all_approved
    FROM public.profit_allocations
    WHERE operation_id = p_operation_id;

    IF v_allocation_count = 0 OR NOT v_all_approved THEN
        RAISE EXCEPTION 'All investor profit/loss allocations must be approved before recording the receipt';
    END IF;

    SELECT ROUND(
        COALESCE((SELECT SUM(profit_usd) FROM public.profit_allocations
                  WHERE operation_id = p_operation_id), 0)
      + COALESCE((SELECT SUM(amount_usd) FROM public.operation_expenses
                  WHERE operation_id = p_operation_id), 0), 2)
    INTO v_gross;

    IF v_gross <= 0 THEN
        RAISE EXCEPTION 'No USD profit to receive';
    END IF;

    INSERT INTO public.fund_asset_ledger (
        asset_code, amount, entry_type, direction, operation_id,
        description, reference_number, created_by
    )
    VALUES (
        'USD', v_gross, 'deposit', 'increase', p_operation_id,
        'Confirmed operation profit received',
        NULLIF(BTRIM(p_reference_number), ''), auth.uid()
    )
    RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (user_id, action, table_name, record_id, details)
    VALUES (auth.uid(), 'record_operation_profit', 'fund_asset_ledger', v_id,
            jsonb_build_object('operation_id', p_operation_id, 'amount', v_gross));

    RETURN v_id;
END;
$function$;

CREATE UNIQUE INDEX IF NOT EXISTS fund_operation_profit_receipt_once
ON public.fund_asset_ledger (operation_id)
WHERE operation_id IS NOT NULL
  AND asset_code = 'USD'
  AND entry_type = 'deposit'
  AND description = 'Confirmed operation profit received';

ALTER TABLE public.operation_expenses
    ALTER COLUMN amount_usd SET NOT NULL;

REVOKE EXECUTE ON FUNCTION public.record_operation_profit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_operation_profit(uuid, text) TO authenticated;
