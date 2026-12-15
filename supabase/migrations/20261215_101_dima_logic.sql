-- ════════════════════════════════════════════════════════════════════════════
-- DIMA v2 — server-side game logic (all validation happens here, never in the browser)
-- ════════════════════════════════════════════════════════════════════════════

-- ── game state ─────────────────────────────────────────────────────────────
-- final_close: when the last scoring window shuts (last release day + 48 h, or a later weekly/bonus deadline)
create function public._final_close() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(public.day_start(c.last_release_date + 2),
                  coalesce((select max(closes_at) from public.task_instances), '-infinity'::timestamptz))
    from public.game_config c where c.id = 1
$$;

-- pre | active | grace | completed | finalized
create function public._game_state() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.finalized_at is not null then 'finalized'
    when public._now() < public.day_start(c.start_date) then 'pre'
    when public._now() < public.day_start(c.last_release_date + 1) then 'active'
    when public._now() < public._final_close() then 'grace'
    else 'completed' end
  from public.game_config c where c.id = 1
$$;

create function public._ms(t timestamptz) returns bigint
language sql immutable set search_path = '' as $$ select floor(extract(epoch from t) * 1000)::bigint $$;

-- ── task instance generation (deterministic + idempotent) ───────────────────
-- Released instances (opens_at <= now) are never changed: their text, points and deadline are a snapshot.
-- Unreleased instances are rebuilt from the template, so editing a future habit is always safe.
create function public._sync_template(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.task_templates; c public.game_config; nowt timestamptz := public._now();
begin
  select * into t from public.task_templates where id = p_id;
  select * into c from public.game_config where id = 1;
  if t.id is null then return; end if;
  delete from public.task_instances i
   where i.template_id = t.id and i.opens_at > nowt
     and not exists (select 1 from public.task_completions x where x.instance_id = i.id);
  if not t.active then return; end if;
  if t.kind = 'daily' then
    insert into public.task_instances (template_id, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort)
    select t.id, 'daily', d::date, public.day_start(d::date), public.day_start(d::date + 2), t.title, t.description, t.icon_url, 10, t.sort
      from generate_series(greatest(t.start_date, c.start_date), least(coalesce(t.end_date, c.last_release_date), c.last_release_date), interval '1 day') d
    on conflict (template_id, assigned_date) do nothing;
  elsif t.kind = 'weekly' then
    if t.start_date between c.start_date and c.last_release_date then
      insert into public.task_instances (template_id, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort)
      values (t.id, 'weekly', t.start_date, public.day_start(t.start_date), public.day_start(t.start_date + 7), t.title, t.description, t.icon_url, 10, t.sort)
      on conflict (template_id, assigned_date) do nothing;
    end if;
  else
    insert into public.task_instances (template_id, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort)
    values (t.id, 'bonus', (t.opens_at at time zone c.timezone)::date, t.opens_at, t.closes_at, t.title, t.description, t.icon_url, t.points, t.sort)
    on conflict (template_id, assigned_date) do nothing;
  end if;
end $$;

-- rebuilds every template; safe to run any number of times (daily job + after any schedule change)
create function public._sync_all() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.task_templates order by id loop
    perform public._sync_template(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- ── streaks: always recomputed from completion records ─────────────────────
-- A day = all daily habits released for that date. done → +1; still open → pending (no change);
-- closed with something missing → reset. A weekly challenge that closed incomplete resets the
-- streak at its own deadline. Bonus tasks never count.
create function public._streaks(p_uid uuid, out cur int, out longest int, out success_days int, out failed_days int, out pending_days int)
language plpgsql stable security definer set search_path = '' as $$
declare r record; nowt timestamptz := public._now(); tz text := public.game_tz(); run int := 0;
begin
  cur := 0; longest := 0; success_days := 0; failed_days := 0; pending_days := 0;
  for r in
    select * from (
      select i.assigned_date as d, 1 as ord, true as is_day,
             bool_and(x.user_id is not null) as done,
             bool_or(x.user_id is null and i.closes_at > nowt) as open_left
        from public.task_instances i
        left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
       where i.kind = 'daily' and i.opens_at <= nowt
       group by i.assigned_date
      union all
      select (i.closes_at at time zone tz)::date, 0, false, x.user_id is not null, i.closes_at > nowt
        from public.task_instances i
        left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
       where i.kind = 'weekly' and i.opens_at <= nowt
    ) ev order by d, ord
  loop
    if r.is_day then
      if r.done then run := run + 1; success_days := success_days + 1; longest := greatest(longest, run);
      elsif r.open_left then pending_days := pending_days + 1;
      else run := 0; failed_days := failed_days + 1;
      end if;
    elsif not r.done and not r.open_left then
      run := 0;
    end if;
  end loop;
  cur := run;
end $$;

-- everything achievements can depend on, for one player
create function public._metrics(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare nowt timestamptz := public._now(); c public.game_config; s record; m jsonb; perfect int; pair_avg int; complete int;
begin
  select * into c from public.game_config where id = 1;
  select * into s from public._streaks(p_uid);
  select count(*) into perfect from (
    with days as (
      select i.assigned_date d, bool_and(x.user_id is not null) ok
        from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
       where i.kind = 'daily' and i.opens_at <= nowt group by i.assigned_date),
    w as (select (d - c.start_date) / 7 wk, count(*) n, bool_and(ok) ok from days group by 1),
    wk as (select (i.assigned_date - c.start_date) / 7 wk, bool_and(x.user_id is not null) ok
             from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
            where i.kind = 'weekly' and i.opens_at <= nowt group by 1)
    select 1 from w left join wk using (wk) where w.n = 7 and w.ok and coalesce(wk.ok, true)) q;
  select floor(avg(coalesce(ps.points, 0)))::int into pair_avg
    from public.pair_members pm join public.pairs p on p.id = pm.pair_id and p.status = 'confirmed'
    left join public.player_scores ps on ps.user_id = pm.user_id
   where pm.pair_id = (select pair_id from public.pair_members where user_id = p_uid);
  select case when public._now() >= public._final_close() and not exists (
           select 1 from public.task_instances i where i.kind in ('daily', 'weekly')
              and not exists (select 1 from public.task_completions x where x.instance_id = i.id and x.user_id = p_uid))
         and exists (select 1 from public.task_instances where kind in ('daily', 'weekly')) then 1 else 0 end into complete;
  select jsonb_build_object(
      'tasks', count(*),
      'points', coalesce(sum(i.points), 0),
      'weekly', count(*) filter (where i.kind = 'weekly'),
      'bonus', count(*) filter (where i.kind = 'bonus'),
      'habits', coalesce((select jsonb_object_agg(template_id, n) from (
                  select i2.template_id, count(*) n from public.task_completions x2 join public.task_instances i2 on i2.id = x2.instance_id
                   where x2.user_id = p_uid group by 1) h), '{}'::jsonb))
    into m
    from public.task_completions x join public.task_instances i on i.id = x.instance_id
   where x.user_id = p_uid;
  return m || jsonb_build_object('longest', s.longest, 'cur', s.cur, 'perfect_weeks', perfect,
                                 'pair_points', coalesce(pair_avg, 0), 'complete', complete);
end $$;

-- grants what is earned and revokes only what has lost ALL qualifying evidence.
-- Streak achievements use the longest valid streak, so a later missed day never revokes them;
-- unchecking the open task that created the streak does. Inactive achievements are never touched.
create function public._recompute_achievements(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m jsonb := public._metrics(p_uid); granted bigint[]; revoked bigint[];
begin
  with elig as (
    select a.id from public.achievements a
     where a.active and case a.condition
       when 'first_task'    then (m ->> 'tasks')::int >= 1
       when 'streak'        then (m ->> 'longest')::int >= a.threshold
       when 'total_tasks'   then (m ->> 'tasks')::int >= a.threshold
       when 'total_points'  then (m ->> 'points')::int >= a.threshold
       when 'perfect_week'  then (m ->> 'perfect_weeks')::int >= a.threshold
       when 'weekly_count'  then (m ->> 'weekly')::int >= a.threshold
       when 'bonus_count'   then (m ->> 'bonus')::int >= a.threshold
       when 'habit_count'   then coalesce((m -> 'habits' ->> a.habit_template_id::text)::int, 0) >= a.threshold
       when 'pair_points'   then (m ->> 'pair_points')::int >= a.threshold
       when 'game_complete' then (m ->> 'complete')::int = 1
       else false end),
  ins as (
    insert into public.player_achievements (user_id, achievement_id)
    select p_uid, id from elig on conflict do nothing returning achievement_id),
  del as (
    delete from public.player_achievements pa using public.achievements a
     where pa.user_id = p_uid and a.id = pa.achievement_id and a.active
       and pa.achievement_id not in (select id from elig) returning pa.achievement_id)
  select array(select achievement_id from ins), array(select achievement_id from del) into granted, revoked;
  insert into public.achievement_events (user_id, achievement_id, event)
  select p_uid, g, 'grant' from unnest(granted) g union all select p_uid, r, 'revoke' from unnest(revoked) r;
  return jsonb_build_object('granted', to_jsonb(granted), 'revoked', to_jsonb(revoked));
end $$;

create function public._refresh_score(p_uid uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  select coalesce(sum(i.points), 0) into pts from public.task_completions x join public.task_instances i on i.id = x.instance_id where x.user_id = p_uid;
  insert into public.player_scores (user_id, points, updated_at) values (p_uid, pts, now())
  on conflict (user_id) do update set points = excluded.points, updated_at = excluded.updated_at;
  return pts;
end $$;

create function public._audit(p_action text, p_details jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_audit (actor, action, details) values (auth.uid(), p_action, coalesce(p_details, '{}'))
$$;

create function public._me_player() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'no_profile'; end if;
  if p.disabled then raise exception 'account_disabled'; end if;
  if p.role <> 'player' then raise exception 'not_player'; end if;
  return p;
end $$;

-- ── registration ───────────────────────────────────────────────────────────
-- Accounts are created only here (the trigger refuses any other route, e.g. a direct Auth sign-up).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n text := regexp_replace(normalize(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')), NFC), '\s+', ' ', 'g');
begin
  if coalesce(current_setting('app.signup', true), '') <> '1' then raise exception 'signup_disabled'; end if;
  if char_length(n) < 2 or char_length(n) > 24 or n ~ '[<>"''`&\\/@#%{}|;=+*$^~\[\]]' then raise exception 'invalid_username'; end if;
  if exists (select 1 from public.profiles where username_key = public.username_key(n)) then raise exception 'username_taken'; end if;
  insert into public.profiles (id, username, username_key, display_name) values (new.id, n, public.username_key(n), n);
  insert into public.player_scores (user_id) values (new.id);
  return new;
end $$;

create function public.sign_up(p_name text, p_password text, p_code text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := gen_random_uuid();
  em text := public.player_email(p_name);
  n text := regexp_replace(normalize(btrim(coalesce(p_name, '')), NFC), '\s+', ' ', 'g');
  mode text; inv public.registration_invites;
begin
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  select registration_mode into mode from public.game_config where id = 1;
  if mode = 'closed' then raise exception 'registration_closed'; end if;
  if mode = 'invite' then
    select * into inv from public.registration_invites where code = upper(btrim(coalesce(p_code, ''))) for update;
    if inv.code is null or not inv.active or inv.uses_left < 1 then raise exception 'invite_invalid'; end if;
  end if;
  if (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 150 then raise exception 'try_later'; end if;
  if exists (select 1 from auth.users where email = em) or exists (select 1 from public.profiles where username_key = public.username_key(n)) then
    raise exception 'username_taken';
  end if;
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
  if mode = 'invite' then
    update public.registration_invites set uses_left = uses_left - 1 where code = inv.code;
  end if;
end $$;

-- v1 entry point now follows the same rules
create or replace function public.register(p_name text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$ begin perform public.sign_up(p_name, p_password, null); end $$;

-- ── public (signed-out) configuration ──────────────────────────────────────
create function public.public_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'now', public._ms(public._now()),
    'game', jsonb_build_object('start', c.start_date, 'last', c.last_release_date, 'tz', c.timezone,
                               'registration', c.registration_mode, 'state', public._game_state(),
                               'paused', c.paused_since is not null, 'maintenance', c.maintenance,
                               'finalClose', public._ms(public._final_close())),
    'site', (select jsonb_object_agg(key, published) from public.site_config),
    'avatars', (select coalesce(jsonb_agg(jsonb_build_array(a.id, a.image_url, a.enabled) order by a.sort, a.id), '[]') from public.avatars a),
    'messages', (select coalesce(jsonb_agg(jsonb_build_array(m.milestone, m.text) order by m.sort, m.id), '[]')
                   from public.celebration_messages m where m.enabled))
  from public.game_config c where c.id = 1
$$;

-- ── the signed-in player's whole screen in one request ─────────────────────
create function public.my_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; nowt timestamptz := public._now(); s record; pair jsonb; today date := public.game_today();
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'no_profile'; end if;
  if me.disabled then raise exception 'account_disabled'; end if;
  if me.last_active is null or me.last_active < now() - interval '2 minutes' then
    update public.profiles set last_active = now()
     where id = (select p.id from public.profiles p where p.id = me.id for update skip locked);
  end if;
  if me.role = 'admin' then
    return jsonb_build_object('now', public._ms(nowt), 'today', today,
      'me', jsonb_build_object('id', me.id, 'username', me.username, 'role', 'admin', 'aal', coalesce(auth.jwt() ->> 'aal', '')));
  end if;
  select * into s from public._streaks(me.id);
  select jsonb_build_object(
      'id', p.id, 'status', p.status, 'mine', p.created_by = me.id,
      'code', (select code from public.pair_invites where pair_id = p.id and status = 'active' and p.created_by = me.id),
      'request', (select jsonb_build_object('name', coalesce(r.display_name, r.username), 'avatar', r.avatar)
                    from public.pair_invites iv join public.profiles r on r.id = iv.requested_by
                   where iv.pair_id = p.id and iv.status = 'active' and p.created_by = me.id),
      'members', (select jsonb_agg(jsonb_build_object('id', pr.id, 'name', coalesce(pr.display_name, pr.username), 'avatar', pr.avatar,
                         'points', coalesce(ps.points, 0),
                         'today', (select count(*) from public.task_completions x join public.task_instances i on i.id = x.instance_id
                                    where x.user_id = pr.id and i.kind = 'daily' and i.assigned_date = today)) order by pm.joined_at)
                    from public.pair_members pm join public.profiles pr on pr.id = pm.user_id
                    left join public.player_scores ps on ps.user_id = pr.id where pm.pair_id = p.id))
    into pair
    from public.pair_members m join public.pairs p on p.id = m.pair_id
   where m.user_id = me.id;
  return jsonb_build_object(
    'now', public._ms(nowt), 'today', today, 'state', public._game_state(), 'v', (select last_value from public.board_version),
    'me', jsonb_build_object('id', me.id, 'username', me.username, 'name', coalesce(me.display_name, me.username), 'avatar', me.avatar,
                             'mode', me.mode, 'role', 'player', 'onboarded', me.onboarded_at is not null, 'joinedAt', me.created_at),
    'points', coalesce((select points from public.player_scores where user_id = me.id), 0),
    'streak', jsonb_build_object('cur', s.cur, 'longest', s.longest, 'success', s.success_days, 'failed', s.failed_days, 'pending', s.pending_days),
    'pair', pair,
    'outgoing', (select jsonb_build_object('code', iv.code, 'name', coalesce(cr.display_name, cr.username), 'avatar', cr.avatar)
                   from public.pair_invites iv join public.pairs p on p.id = iv.pair_id join public.profiles cr on cr.id = p.created_by
                  where iv.requested_by = me.id and iv.status = 'active'),
    -- released instances only; future content stays hidden
    'tasks', (select coalesce(jsonb_agg(jsonb_build_array(i.id, i.kind, i.assigned_date, public._ms(i.opens_at), public._ms(i.closes_at),
                     i.title, i.description, i.icon_url, i.points, i.sort, x.user_id is not null) order by i.assigned_date, i.kind, i.sort, i.id), '[]')
                from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = me.id
               where i.opens_at <= nowt),
    'achievements', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'description', a.description,
                       'image', a.image_url, 'category', a.category, 'hint', a.locked_hint, 'message', a.unlock_message,
                       'title', a.celebration_title, 'condition', a.condition, 'threshold', a.threshold,
                       'unlockedAt', pa.granted_at) order by a.sort, a.id), '[]')
                       from public.achievements a left join public.player_achievements pa on pa.achievement_id = a.id and pa.user_id = me.id
                      where (a.active and (a.show_locked or pa.user_id is not null)) or pa.user_id is not null));
end $$;

-- ── completing / un-completing a task ──────────────────────────────────────
create function public.complete_task(p_instance bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); i public.task_instances; c public.game_config; nowt timestamptz := public._now();
        before int; s record; ach jsonb; n int; changed boolean; partner uuid; pts int;
begin
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));       -- one change per player at a time
  select * into c from public.game_config where id = 1;
  if c.maintenance then raise exception 'maintenance'; end if;
  if c.paused_since is not null then raise exception 'game_paused'; end if;
  if c.finalized_at is not null then raise exception 'game_finalized'; end if;
  select * into i from public.task_instances where id = p_instance;
  if i.id is null then raise exception 'task_not_found'; end if;
  if nowt < i.opens_at then raise exception 'task_not_open'; end if;
  if nowt >= i.closes_at then raise exception 'task_closed'; end if;
  select cur into before from public._streaks(me.id);
  if p_done then
    insert into public.task_completions (user_id, instance_id) values (me.id, i.id) on conflict do nothing;
  else
    delete from public.task_completions where user_id = me.id and instance_id = i.id;
  end if;
  get diagnostics n = row_count;
  changed := n > 0;
  pts := public._refresh_score(me.id);
  if changed then perform nextval('public.board_version'); end if;
  select * into s from public._streaks(me.id);
  ach := public._recompute_achievements(me.id);
  select pm2.user_id into partner from public.pair_members pm join public.pair_members pm2 on pm2.pair_id = pm.pair_id and pm2.user_id <> pm.user_id
   where pm.user_id = me.id;
  if partner is not null and changed then perform public._recompute_achievements(partner); end if;
  return jsonb_build_object('done', p_done, 'changed', changed, 'points', pts,
    'streakBefore', before, 'streak', s.cur, 'longest', s.longest,
    'granted', ach -> 'granted', 'revoked', ach -> 'revoked', 'v', (select last_value from public.board_version));
end $$;

-- ── race / leaderboard ─────────────────────────────────────────────────────
create function public.board_version() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('v', (select last_value from public.board_version), 'now', public._ms(public._now()), 'today', public.game_today())
$$;

create function public.race_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and not disabled) then raise exception 'no_profile'; end if;
  return jsonb_build_object(
    'v', (select last_value from public.board_version), 'now', public._ms(public._now()),
    'rows', (select coalesce(jsonb_agg(jsonb_build_array(p.id, coalesce(p.display_name, p.username), p.avatar, coalesce(s.points, 0),
                    (select pm.pair_id from public.pair_members pm join public.pairs pr on pr.id = pm.pair_id and pr.status = 'confirmed' where pm.user_id = p.id),
                    p.mode) order by coalesce(s.points, 0) desc, p.created_at), '[]')
               from public.profiles p left join public.player_scores s on s.user_id = p.id
              where p.role = 'player' and not p.disabled and p.avatar is not null));
end $$;

-- ── profile & onboarding ───────────────────────────────────────────────────
create function public.set_profile(p_display_name text default null, p_avatar text default null, p_mode text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); n text := regexp_replace(normalize(btrim(coalesce(p_display_name, '')), NFC), '\s+', ' ', 'g');
begin
  if p_display_name is not null then
    if char_length(n) < 2 or char_length(n) > 24 or n ~ '[<>"''`&\\/@#%{}|;=+*$^~\[\]]' then raise exception 'invalid_username'; end if;
    update public.profiles set display_name = n where id = me.id;
  end if;
  if p_avatar is not null then
    if not exists (select 1 from public.avatars where id = p_avatar and enabled) and p_avatar is distinct from me.avatar then raise exception 'no_avatar'; end if;
    update public.profiles set avatar = p_avatar where id = me.id;
  end if;
  if p_mode is not null then
    if p_mode not in ('individual', 'pair') then raise exception 'invalid_mode'; end if;
    if p_mode = 'pair' and public._game_state() <> 'pre' then raise exception 'pairs_locked'; end if;
    if p_mode is distinct from me.mode then
      if me.mode is not null and public._game_state() <> 'pre' then raise exception 'pairs_locked'; end if;
      if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'leave_pair_first'; end if;
      update public.profiles set mode = p_mode where id = me.id;
    end if;
  end if;
  update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = me.id and mode is not null and avatar is not null;
  perform nextval('public.board_version');
end $$;

-- ── pairs (self-service, code based) ───────────────────────────────────────
create function public._new_code(n int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, n)
$$;

create function public._pairs_open() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if public._game_state() <> 'pre' then raise exception 'pairs_locked'; end if; end $$;

create function public.create_pair() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); pid uuid; code text;
begin
  perform public._pairs_open();
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'already_in_pair'; end if;
  if exists (select 1 from public.pair_invites where requested_by = me.id and status = 'active') then raise exception 'request_pending'; end if;
  insert into public.pairs (created_by) values (me.id) returning id into pid;
  insert into public.pair_members (pair_id, user_id) values (pid, me.id);
  update public.profiles set mode = 'pair' where id = me.id;
  loop
    code := public._new_code(6);
    begin insert into public.pair_invites (code, pair_id) values (code, pid); exit;
    exception when unique_violation then null; end;
  end loop;
  return jsonb_build_object('pair', pid, 'code', code);
end $$;

create function public._my_pending_pair(p_uid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.pairs p join public.pair_members m on m.pair_id = p.id where m.user_id = p_uid and p.status = 'pending' and p.created_by = p_uid
$$;

create function public.regenerate_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); pid uuid := public._my_pending_pair(me.id); code text;
begin
  perform public._pairs_open();
  if pid is null then raise exception 'no_pending_pair'; end if;
  update public.pair_invites set status = 'cancelled' where pair_id = pid and status = 'active';
  loop
    code := public._new_code(6);
    begin insert into public.pair_invites (code, pair_id) values (code, pid); exit;
    exception when unique_violation then null; end;
  end loop;
  return code;
end $$;

create function public.cancel_pair() returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); pid uuid := public._my_pending_pair(me.id);
begin
  perform public._pairs_open();
  if pid is null then raise exception 'no_pending_pair'; end if;
  update public.pair_invites set status = 'cancelled' where pair_id = pid and status = 'active';
  update public.pairs set status = 'cancelled' where id = pid;
  delete from public.pair_members where pair_id = pid;
end $$;

-- what the joining player sees before confirming
create function public.lookup_invite(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); iv public.pair_invites; cr public.profiles;
begin
  select * into iv from public.pair_invites where code = upper(btrim(coalesce(p_code, '')));
  if iv.code is null then raise exception 'code_invalid'; end if;
  if iv.status = 'used' then raise exception 'code_used'; end if;
  if iv.status = 'cancelled' then raise exception 'code_cancelled'; end if;
  select pr.* into cr from public.pairs p join public.profiles pr on pr.id = p.created_by where p.id = iv.pair_id;
  if cr.id = me.id then raise exception 'own_code'; end if;
  return jsonb_build_object('name', coalesce(cr.display_name, cr.username), 'avatar', cr.avatar, 'busy', iv.requested_by is not null and iv.requested_by <> me.id);
end $$;

create function public.request_join(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); iv public.pair_invites;
begin
  perform public._pairs_open();
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'already_in_pair'; end if;
  select * into iv from public.pair_invites where code = upper(btrim(coalesce(p_code, ''))) for update;
  if iv.code is null then raise exception 'code_invalid'; end if;
  if iv.status <> 'active' then raise exception 'code_used'; end if;
  if iv.requested_by is not null and iv.requested_by <> me.id then raise exception 'code_busy'; end if;
  if (select created_by from public.pairs where id = iv.pair_id) = me.id then raise exception 'own_code'; end if;
  update public.pair_invites set requested_by = null, requested_at = null where requested_by = me.id and status = 'active';
  update public.pair_invites set requested_by = me.id, requested_at = now() where code = iv.code;
  update public.profiles set mode = 'pair' where id = me.id;
end $$;

create function public.withdraw_request() returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player();
begin update public.pair_invites set requested_by = null, requested_at = null where requested_by = me.id and status = 'active'; end $$;

-- creator answers the request; the database guarantees exactly two members and one pair per player
create function public.answer_join(p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); pid uuid := public._my_pending_pair(me.id); iv public.pair_invites;
begin
  perform public._pairs_open();
  if pid is null then raise exception 'no_pending_pair'; end if;
  select * into iv from public.pair_invites where pair_id = pid and status = 'active' for update;
  if iv.requested_by is null then raise exception 'no_request'; end if;
  if not p_accept then
    update public.pair_invites set requested_by = null, requested_at = null where code = iv.code; return;
  end if;
  perform 1 from public.pairs where id = pid for update;
  if (select count(*) from public.pair_members where pair_id = pid) <> 1 then raise exception 'pair_full'; end if;
  begin
    insert into public.pair_members (pair_id, user_id) values (pid, iv.requested_by);
  exception when unique_violation then raise exception 'partner_already_paired';
  end;
  update public.pair_invites set status = 'used' where code = iv.code;
  update public.pairs set status = 'confirmed', confirmed_at = now() where id = pid;
  update public.profiles set mode = 'pair' where id in (me.id, iv.requested_by);
  perform nextval('public.board_version');
end $$;

-- ── client error reports (feeds the controller's health page; rate-limited) ─
create function public.log_client_error(p_kind text, p_detail text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  if (select count(*) from public.client_errors where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then return; end if;
  insert into public.client_errors (user_id, kind, detail) values (auth.uid(), left(coalesce(p_kind, ''), 40), left(coalesce(p_detail, ''), 300));
end $$;

-- ── privileges: nothing callable unless granted below ──────────────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('_now','game_tz','game_today','day_start','is_admin','_final_close','_game_state','_ms',
              '_sync_template','_sync_all','_streaks','_metrics','_recompute_achievements','_refresh_score','_audit','_me_player','handle_new_user',
              'sign_up','register','public_config','my_state','complete_task','board_version','race_board','set_profile','_new_code','_pairs_open',
              'create_pair','_my_pending_pair','regenerate_invite','cancel_pair','lookup_invite','request_join','withdraw_request','answer_join','log_client_error')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.sign_up(text, text, text), public.register(text, text), public.public_config(), public.login_email(text) to anon, authenticated;
grant execute on function public.my_state(), public.complete_task(bigint, boolean), public.board_version(), public.race_board(),
  public.set_profile(text, text, text), public.create_pair(), public.regenerate_invite(), public.cancel_pair(), public.lookup_invite(text),
  public.request_join(text), public.withdraw_request(), public.answer_join(boolean), public.log_client_error(text, text) to authenticated;
-- RLS policies on v1 tables and storage call these helpers as the requesting role
grant execute on function public.is_admin(), public.game_today(), public.game_tz(), public._now() to authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
