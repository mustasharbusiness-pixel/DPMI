-- Remove redundant permissive asset policies.
-- Keep assets_manage_admin and assets_select_active as the canonical policies.
DROP POLICY IF EXISTS "Admin manages assets" ON public.assets;
DROP POLICY IF EXISTS "Authenticated users read assets" ON public.assets;
