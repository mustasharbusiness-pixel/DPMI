-- Keep the expense write policy aligned with the operations page,
-- which permits expense entry while an operation is active or closing.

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
          AND o.status IN ('draft', 'planned', 'active', 'closing')
    )
)
WITH CHECK (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.operations o
        WHERE o.id = operation_expenses.operation_id
          AND o.status IN ('draft', 'planned', 'active', 'closing')
    )
);
