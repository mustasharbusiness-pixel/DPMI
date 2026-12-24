-- Prevent investors from changing their own profile, role, or active status.
-- Authenticated clients retain UPDATE privilege so admins can manage profiles.
-- The existing Admin manages profiles RLS policy is the only UPDATE path.

DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;

GRANT UPDATE ON TABLE public.profiles TO authenticated;
