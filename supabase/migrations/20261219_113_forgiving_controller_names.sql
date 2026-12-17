-- 113: controller names are matched forgivingly: a leading «ال», أ/إ/آ/ا and Arabic/English digits do not matter
-- («الإشراف1» = «إشراف1» = «اشراف١»). Only the login id derivation changes; existing admins' login ids are recomputed.
create or replace function public._ctl_name(p_name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(translate(public.username_key(p_name), 'أإآٱ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', 'اااا01234567890123456789'), '^ال', '')
$$;
revoke all on function public._ctl_name(text) from public, anon, authenticated;

create or replace function public._controller_email(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select 'c' || substr(encode(extensions.digest(convert_to(g.link_key || ':' || public._ctl_name(p_name), 'UTF8'), 'sha256'), 'hex'), 1, 32)
         || '@controller.race.invalid'
  from public.controller_gate g where g.id = 1
$$;
revoke all on function public._controller_email(text) from public, anon, authenticated;

create or replace function public.admin_add_controller(p_name text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid(); n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g'); em text;
begin
  perform public._admin_only();
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if exists (select 1 from public.profiles where username_key = public.username_key(n))
     or exists (select 1 from public.profiles where role = 'admin' and public._ctl_name(username) = public._ctl_name(n)) then raise exception 'username_taken'; end if;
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
revoke all on function public.admin_add_controller(text, text) from public, anon, authenticated;
grant execute on function public.admin_add_controller(text, text) to authenticated;

do $x$ declare r record; em text; begin
  for r in select id, username from public.profiles where role = 'admin' loop
    em := public._controller_email(r.username);
    update auth.users set email = em, updated_at = now() where id = r.id and email <> em;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', em), updated_at = now() where user_id = r.id and provider = 'email';
  end loop; end $x$;
