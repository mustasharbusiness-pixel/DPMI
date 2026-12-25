-- Restrict investor deposit submissions to the authenticated investor's own account.
-- Investors may provide only the four request fields; status and processing fields
-- remain database-controlled and approval remains an administrator-only RPC.

REVOKE INSERT ON TABLE public.deposit_requests FROM anon, authenticated;
GRANT INSERT (investor_id, asset_code, amount, reference)
ON TABLE public.deposit_requests TO authenticated;

DROP POLICY IF EXISTS deposits_insert_own ON public.deposit_requests;
CREATE POLICY deposits_insert_own
ON public.deposit_requests
FOR INSERT
TO authenticated
WITH CHECK (
  investor_id = (select auth.uid())
  AND status = 'pending'
  AND admin_note IS NULL
  AND processed_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (select auth.uid())
      AND p.role = 'investor'
      AND p.is_active = true
  )
  AND EXISTS (
    SELECT 1
    FROM public.assets a
    WHERE a.code = asset_code
      AND a.is_active = true
  )
);
