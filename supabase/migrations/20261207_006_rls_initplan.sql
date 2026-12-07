-- Performance (advisor 0003): evaluate auth.uid()/is_admin() once per query, not per row.
-- Same rules as before; only the policy expressions are wrapped in (select ...).
alter policy completions_read on public.completions using (user_id = (select auth.uid()) or (select public.is_admin()));
alter policy profiles_read on public.profiles using (id = (select auth.uid()) or (select public.is_admin()));
