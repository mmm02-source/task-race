-- Internal login identifier only: turns a typed username into the hashed placeholder address
-- (u<hash>@players.race.invalid) that Supabase Auth uses as the account key. The .invalid domain can
-- never receive mail; no e-mail is ever sent or verified. Players only ever type name + password.
create function public.login_email(p_name text) returns text
language sql immutable set search_path = '' as $$ select public.player_email(p_name) $$;
revoke all on function public.login_email(text) from public, anon, authenticated;
grant execute on function public.login_email(text) to anon, authenticated;
