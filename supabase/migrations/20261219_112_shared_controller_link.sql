-- 112: one shared controller link for all controllers; each controller signs in with their own name + password.
-- The link key (controller.html#<key>) is stored only in the database (table without API grants), never in the repo.
-- A controller's login id is c<sha256(key:name)[:32]>@controller.race.invalid, so it can only be derived with the
-- key: without the link nobody can even try a controller login, and a player name login never gives controller access.
-- Additive: no participant data is touched.

create table if not exists public.controller_gate (
  id int primary key default 1 check (id = 1),
  link_key text not null check (link_key ~ '^[a-z2-7]{32}$')
);
alter table public.controller_gate enable row level security;
revoke all on public.controller_gate from public, anon, authenticated;

create or replace function public._controller_email(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select 'c' || substr(encode(extensions.digest(convert_to(g.link_key || ':' || public.username_key(p_name), 'UTF8'), 'sha256'), 'hex'), 1, 32)
         || '@controller.race.invalid'
  from public.controller_gate g where g.id = 1
$$;
revoke all on function public._controller_email(text) from public, anon, authenticated;

create or replace function public.controller_link(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.controller_gate g where g.id = 1 and g.link_key = lower(btrim(coalesce(p_key, ''))))
$$;
revoke all on function public.controller_link(text) from public, anon, authenticated;
grant execute on function public.controller_link(text) to anon, authenticated;

-- login id for the controller form; null for a wrong link
create or replace function public.controller_login_email(p_key text, p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select case when public.controller_link(p_key) then public._controller_email(p_name) end
$$;
revoke all on function public.controller_login_email(text, text) from public, anon, authenticated;
grant execute on function public.controller_login_email(text, text) to anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.disabled
                   and coalesce(auth.jwt() ->> 'email', '') = public._controller_email(p.username))
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ── controller accounts (managed from the controller page) ──
create or replace function public.admin_controllers() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.username, 'disabled', p.disabled,
            'me', p.id = auth.uid(), 'lastActive', p.last_active, 'createdAt', p.created_at) order by p.created_at), '[]')
          from public.profiles p where p.role = 'admin');
end $$;

create or replace function public.admin_add_controller(p_name text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid(); n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g'); em text;
begin
  perform public._admin_only();
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if exists (select 1 from public.profiles where username_key = public.username_key(n)) then raise exception 'username_taken'; end if;
  em := public._controller_email(n);
  perform set_config('app.signup', '1', true);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('username', n), now(), now(),
      '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  perform set_config('app.signup', '', true);
  update public.profiles set role = 'admin' where id = uid;
  perform public._audit('add_controller', jsonb_build_object('name', n));
end $$;

create or replace function public.admin_controller_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if not exists (select 1 from public.profiles where id = p_id and role = 'admin') then raise exception 'not_found'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_id;
  if p_id <> auth.uid() then delete from auth.sessions where user_id = p_id; end if;
  perform public._audit('controller_password', jsonb_build_object('id', p_id));
end $$;

create or replace function public.admin_controller_disabled(p_id uuid, p_disabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if p_id = auth.uid() then raise exception 'not_self'; end if;
  update public.profiles set disabled = p_disabled where id = p_id and role = 'admin';
  if not found then raise exception 'not_found'; end if;
  if p_disabled then delete from auth.sessions where user_id = p_id; end if;
  perform public._audit(case when p_disabled then 'disable_controller' else 'enable_controller' end, jsonb_build_object('id', p_id));
end $$;

revoke all on function public.admin_controllers(), public.admin_add_controller(text, text),
  public.admin_controller_password(uuid, text), public.admin_controller_disabled(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_controllers(), public.admin_add_controller(text, text),
  public.admin_controller_password(uuid, text), public.admin_controller_disabled(uuid, boolean) to authenticated;

-- Setup (run once per project, not in this file, so the key never reaches the repo):
--   insert into public.controller_gate (id, link_key) values (1, '<32 chars a-z2-7>');
--   then for each existing admin: update auth.users.email and auth.identities.identity_data.email to _controller_email(username).
