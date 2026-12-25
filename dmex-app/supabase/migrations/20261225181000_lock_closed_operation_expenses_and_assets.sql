-- Restrict edits to operation expenses and asset assignments by lifecycle state.
-- Historical records remain readable, but closed operations cannot be rewritten.

DROP POLICY IF EXISTS "Admin manages expenses" ON public.operation_expenses;
DROP POLICY IF EXISTS operation_expenses_manage_admin ON public.operation_expenses;
DROP POLICY IF EXISTS operation_expenses_write_admin ON public.operation_expenses;

CREATE POLICY operation_expenses_write_admin
ON public.operation_expenses
FOR ALL
TO authenticated
USING (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.operations o
        WHERE o.id = operation_expenses.operation_id
          AND o.status IN ('draft', 'planned', 'active')
    )
)
WITH CHECK (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.operations o
        WHERE o.id = operation_expenses.operation_id
          AND o.status IN ('draft', 'planned', 'active')
    )
);

DROP POLICY IF EXISTS "Admin manages operation assets" ON public.operation_assets;
DROP POLICY IF EXISTS operation_assets_manage_admin ON public.operation_assets;
DROP POLICY IF EXISTS operation_assets_write_admin ON public.operation_assets;

CREATE POLICY operation_assets_write_admin
ON public.operation_assets
FOR ALL
TO authenticated
USING (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.operations o
        WHERE o.id = operation_assets.operation_id
          AND o.status IN ('draft', 'planned')
    )
)
WITH CHECK (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.operations o
        WHERE o.id = operation_assets.operation_id
          AND o.status IN ('draft', 'planned')
    )
);
