-- 111: the owner chose to drop the authenticator app (TOTP) for the controller.
-- In its place the controller login is not public at all:
--   • a controller's login id is a secret random identifier  c<32 random a-z2-7>@controller.race.invalid
--     (it is part of her private controller link; it cannot be derived from her name, so nobody can even
--     try to sign in as a controller without that link — through the page or directly through the API);
--   • is_admin() accepts only such accounts (a player promoted to role admin without a secret login gets nothing);
--   • the TOTP requirement (JWT aal2) is removed.
-- Setting a controller's secret login is done by an operator with SQL (see CLAUDE.md), never from the website.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.disabled)
     and coalesce(auth.jwt() ->> 'email', '') ~ '^c[a-z2-7]{32}@controller\.race\.invalid$'
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- the controller page shows its login form only for a real private link (a 160-bit random value: cannot be guessed)
create or replace function public.controller_link(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_key, '') ~ '^[a-z2-7]{32}$'
     and exists (select 1 from auth.users u join public.profiles p on p.id = u.id
                  where u.email = 'c' || p_key || '@controller.race.invalid' and p.role = 'admin' and not p.disabled)
$$;
revoke all on function public.controller_link(text) from public, anon, authenticated;
grant execute on function public.controller_link(text) to anon, authenticated;
