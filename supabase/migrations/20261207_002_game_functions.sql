-- 30-Day Task Race — game logic.  All rules that matter are enforced here, never only in the browser.

-- login e-mail derived from the username (players only ever type name + password)
create function public.player_email(n text) returns text
language sql immutable set search_path = '' as $$
  select 'u' || substr(encode(extensions.digest(convert_to(public.username_key(n), 'UTF8'), 'sha256'), 'hex'), 1, 32) || '@players.race.invalid'
$$;

-- ── registration: name + password → Supabase Auth user (bcrypt), no e-mail ever sent ──
create function public.register(p_name text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  em text := public.player_email(p_name);
  n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g');
begin
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 40 then raise exception 'try_later'; end if;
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

-- ── standings (players with a runner, steps from completed tasks inside the race) ──
create function public._standings() returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.settings where id = 1),
  c as (
    select c.user_id, c.completed_at, c.task_id, t.points
    from public.completions c join public.tasks t on t.id = c.task_id, s
    where t.task_date between s.race_start_date and s.race_start_date + 29
  ),
  r as (
    select user_id, completed_at,
           sum(points) over (partition by user_id order by completed_at, task_id rows between unbounded preceding and current row) as cum
    from c
  ),
  a as (
    select user_id, max(cum) as steps, min(completed_at) filter (where cum >= (select track_length from s)) as fin
    from r group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_array(p.id, p.username, p.avatar, coalesce(a.steps, 0),
            case when a.fin is null then null else floor(extract(epoch from a.fin) * 1000)::bigint end)
          order by coalesce(a.steps, 0) desc), '[]'::jsonb)
  from public.profiles p left join a on a.user_id = p.id
  where p.role = 'player' and p.avatar is not null
$$;

create function public._now_ms() returns bigint language sql stable set search_path = '' as $$
  select floor(extract(epoch from now()) * 1000)::bigint
$$;

-- light poll used every ~30 s by players
create function public.race_standings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('now', public._now_ms(), 'today', public.race_today(), 'standings', public._standings())
  where auth.uid() is not null
$$;

-- everything the signed-in user's screen needs, in one request
create function public.app_state() returns jsonb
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
    update public.profiles set last_active = now() where id = me.id;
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

-- ── player actions ──
create function public.set_avatar(p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_avatar not in ('grey', 'black', 'pink', 'green') then raise exception 'invalid_avatar'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'player') then raise exception 'not_player'; end if;
  if (select unique_avatars from public.settings where id = 1)
     and exists (select 1 from public.profiles where avatar = p_avatar and id <> auth.uid() and role = 'player') then
    raise exception 'avatar_taken';
  end if;
  update public.profiles set avatar = p_avatar, last_active = now() where id = auth.uid();
end $$;

-- tick / untick a task.  Only today's tasks (server clock, race timezone), only during the race.
-- The (user_id, task_id) primary key makes repeated clicks, refreshes and parallel requests harmless.
create function public.toggle_task(p_task bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles;
  t public.tasks;
  today date := public.race_today();
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'player' then raise exception 'not_player'; end if;
  if me.avatar is null then raise exception 'no_avatar'; end if;
  select * into t from public.tasks where id = p_task;
  if t.id is null then raise exception 'task_not_found'; end if;
  if t.task_date <> today or not public.in_race(today) then raise exception 'day_locked'; end if;
  if p_done then
    insert into public.completions (user_id, task_id) values (me.id, t.id) on conflict do nothing;
  else
    delete from public.completions where user_id = me.id and task_id = t.id;
  end if;
  update public.profiles set last_active = now() where id = me.id;
  return jsonb_build_object('now', public._now_ms(), 'today', today, 'standings', public._standings());
end $$;

-- ── controller actions ──
create function public._require_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
end $$;

create function public.admin_reset(p_delete_tasks boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nc int; nt int := 0;
begin
  perform public._require_admin();
  delete from public.completions where true;  get diagnostics nc = row_count;
  if p_delete_tasks then delete from public.tasks where true; get diagnostics nt = row_count; end if;
  return jsonb_build_object('completions', nc, 'tasks', nt);
end $$;

create function public.admin_delete_user(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if exists (select 1 from public.profiles where id = p_id and role = 'admin') then raise exception 'cannot_delete_admin'; end if;
  delete from auth.users where id = p_id;
end $$;

create function public.admin_set_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require_admin();
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if not exists (select 1 from public.profiles where id = p_id and role = 'player') then raise exception 'not_player'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_id;
  delete from auth.refresh_tokens where user_id = p_id::text;      -- signs the player out everywhere
  delete from auth.sessions where user_id = p_id;
end $$;

create function public.admin_update_user(p_id uuid, p_name text, p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g');
  em text := public.player_email(n);
begin
  perform public._require_admin();
  if not exists (select 1 from public.profiles where id = p_id and role = 'player') then raise exception 'not_player'; end if;
  if char_length(n) < 2 or char_length(n) > 24 or n ~ '[<>"''`&\\/@#%{}|;=+*$^~\[\]]' then raise exception 'invalid_username'; end if;
  if exists (select 1 from public.profiles where username_key = public.username_key(n) and id <> p_id) then raise exception 'username_taken'; end if;
  if p_avatar is not null and p_avatar not in ('grey', 'black', 'pink', 'green') then raise exception 'invalid_avatar'; end if;
  update public.profiles set username = n, username_key = public.username_key(n), avatar = coalesce(p_avatar, avatar) where id = p_id;
  update auth.users set email = em, raw_user_meta_data = raw_user_meta_data || jsonb_build_object('username', n), updated_at = now() where id = p_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', em), updated_at = now() where user_id = p_id and provider = 'email';
end $$;

-- ── who may call what ──
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.register(text, text) to anon, authenticated;
grant execute on function public.race_standings(), public.app_state(), public.set_avatar(text), public.toggle_task(bigint, boolean),
  public.admin_reset(boolean), public.admin_delete_user(uuid), public.admin_set_password(uuid, text), public.admin_update_user(uuid, text, text)
  to authenticated;
-- RLS policies call these helpers as the signed-in user:
grant execute on function public.race_today(), public.is_admin(), public.in_race(date) to authenticated;
-- auth trigger runs as supabase_auth_admin
grant execute on function public.handle_new_user(), public.username_key(text) to supabase_auth_admin;
