-- Load-test fixes (non-destructive: replaces two functions, keeps grants and data).
-- 1) sign-up throttle 40 -> 150 per minute so a whole group can register together.
-- 2) app_state: refresh last_active without waiting on a row lock (SKIP LOCKED);
--    many simultaneous requests from one account no longer queue behind each other.
-- ── registration: name + password → Supabase Auth user (bcrypt), no e-mail ever sent ──
create or replace function public.register(p_name text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  em text := public.player_email(p_name);
  n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g');
begin
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 150 then raise exception 'try_later'; end if;
  if exists (select 1 from auth.users where email = em) or exists (select 1 from public.profiles where username_key = public.username_key(n)) then
    raise exception 'username_taken';
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('username', n), now(), now(),
      '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
end $$;

-- everything the signed-in user's screen needs, in one request
create or replace function public.app_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  s public.settings;
  today date := public.race_today();
  base jsonb;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'no_profile'; end if;
  if me.last_active is null or me.last_active < now() - interval '2 minutes' then
    update public.profiles set last_active = now()
     where id = (select p.id from public.profiles p where p.id = me.id
                   and (p.last_active is null or p.last_active < now() - interval '2 minutes')
                 for update skip locked);
  end if;
  select * into s from public.settings where id = 1;
  base := jsonb_build_object(
    'now', public._now_ms(), 'today', today,
    'settings', jsonb_build_object('raceStartDate', s.race_start_date, 'timezone', s.timezone, 'trackLength', s.track_length, 'unique', s.unique_avatars),
    'me', jsonb_build_object('id', me.id, 'name', me.username, 'avatar', me.avatar, 'role', me.role, 'joinedAt', me.created_at, 'lastActive', now()));
  if me.role = 'admin' then
    return base || jsonb_build_object(
      'users', (select coalesce(jsonb_agg(jsonb_build_array(p.id, p.username, p.avatar, p.role, p.created_at, p.last_active) order by p.created_at, p.id), '[]'::jsonb) from public.profiles p),
      'tasks', (select coalesce(jsonb_agg(jsonb_build_array(t.id, t.task_date, t.title, t.description, t.points, t.type, t.created_at) order by t.task_date, t.id), '[]'::jsonb) from public.tasks t),
      'quotes', (select coalesce(jsonb_object_agg(q.quote_date, jsonb_build_array(q.text, q.author)), '{}'::jsonb) from public.quotes q),
      'comps', (with u as (select id, row_number() over (order by created_at, id) - 1 as i from public.profiles)
                select coalesce(jsonb_agg(jsonb_build_array(u.i, c.task_id, floor(extract(epoch from c.completed_at))::bigint)), '[]'::jsonb)
                from public.completions c join u on u.id = c.user_id));
  end if;
  return base || jsonb_build_object(
    'tasks', (select coalesce(jsonb_agg(jsonb_build_array(t.id, t.task_date, t.title, t.description, t.points, t.type, t.created_at) order by t.task_date, t.id), '[]'::jsonb)
              from public.tasks t where t.task_date <= today and t.task_date between s.race_start_date and s.race_start_date + 29),
    'quotes', (select coalesce(jsonb_object_agg(q.quote_date, jsonb_build_array(q.text, q.author)), '{}'::jsonb) from public.quotes q where q.quote_date <= today),
    'comps', (select coalesce(jsonb_agg(jsonb_build_array(c.task_id, floor(extract(epoch from c.completed_at))::bigint)), '[]'::jsonb)
              from public.completions c where c.user_id = me.id),
    'standings', public._standings());
end $$;

