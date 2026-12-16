-- ════════════════════════════════════════════════════════════════════════════
-- 105 — one account, two independent systems
--   ديمة   (section 'dima')    : private personal habits, streaks, achievements, statistics, daily quotes
--   مشكاه  (section 'mishkah') : shared competition — tasks with points, pairs, race, leaderboard
-- Separation is enforced in the database: different completion tables (each guarded by a trigger),
-- different scoring functions, and only security-definer RPCs that check the caller.
-- No table is readable by anon/authenticated directly (RLS on, no grants).
-- Additive: nothing is dropped except v2-only functions that are replaced here.
-- ════════════════════════════════════════════════════════════════════════════

-- ── task definitions carry their section ──────────────────────────────────
alter table public.task_templates
  add column if not exists section text not null default 'dima' check (section in ('dima', 'mishkah')),
  add column if not exists category text not null default '' check (char_length(category) <= 40),
  add column if not exists counts_streak boolean not null default true,
  add column if not exists optional boolean not null default false;
alter table public.task_templates drop constraint if exists task_templates_check2;      -- points are only used by مشكاه
alter table public.task_instances
  add column if not exists section text not null default 'dima' check (section in ('dima', 'mishkah')),
  add column if not exists category text not null default '',
  add column if not exists counts_streak boolean not null default true,
  add column if not exists optional boolean not null default false;
create index if not exists task_instances_section_idx on public.task_instances (section, opens_at);

-- ── competition completions live in their own table ────────────────────────
create table if not exists public.comp_completions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  instance_id bigint not null references public.task_instances (id),
  completed_at timestamptz not null default now(),
  primary key (user_id, instance_id)
);
create index if not exists comp_completions_instance_idx on public.comp_completions (instance_id);
alter table public.comp_completions enable row level security;
revoke all on public.comp_completions from public, anon, authenticated;

-- each completion table accepts only its own section (defence in depth)
create or replace function public._check_section() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select section from public.task_instances where id = new.instance_id) is distinct from tg_argv[0] then
    raise exception 'wrong_section';
  end if;
  return new;
end $$;
drop trigger if exists task_completions_section on public.task_completions;
create trigger task_completions_section before insert or update on public.task_completions
  for each row execute function public._check_section('dima');
drop trigger if exists comp_completions_section on public.comp_completions;
create trigger comp_completions_section before insert or update on public.comp_completions
  for each row execute function public._check_section('mishkah');

-- ── competition participation is separate from the account ─────────────────
alter table public.profiles add column if not exists comp_joined_at timestamptz;
update public.profiles set comp_joined_at = coalesce(onboarded_at, created_at) where mode is not null and comp_joined_at is null;

-- ── achievements are personal (ديمة) only ──────────────────────────────────
update public.achievements set condition = 'total_tasks', threshold = greatest(1, threshold / 10) where condition in ('total_points', 'pair_points');
alter table public.achievements drop constraint if exists achievements_condition_check;
alter table public.achievements add constraint achievements_condition_check check (condition in
  ('first_task', 'streak', 'total_tasks', 'success_days', 'perfect_week', 'weekly_count', 'bonus_count', 'habit_count', 'game_complete'));

-- ── daily quotes library ───────────────────────────────────────────────────
create table if not exists public.daily_quotes (
  id bigint generated always as identity primary key,
  text text not null check (char_length(text) between 1 and 600),
  author text not null default '' check (char_length(author) <= 120),
  show_author boolean not null default true,
  enabled boolean not null default true,
  archived boolean not null default false,
  scheduled_date date unique,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- which quote each game day showed (keeps a day's quote stable and avoids repeats)
create table if not exists public.quote_assignments (
  day date primary key,
  quote_id bigint not null references public.daily_quotes (id),
  assigned_at timestamptz not null default now()
);
alter table public.daily_quotes enable row level security;
alter table public.quote_assignments enable row level security;
revoke all on public.daily_quotes, public.quote_assignments from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- shared helpers
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public._admin_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not public.is_admin() then raise exception 'not_authorized'; end if; end $$;

-- instances follow their template's section and personal options
create or replace function public._sync_template(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.task_templates; c public.game_config; nowt timestamptz := public._now();
begin
  select * into t from public.task_templates where id = p_id;
  select * into c from public.game_config where id = 1;
  if t.id is null then return; end if;
  delete from public.task_instances i
   where i.template_id = t.id and i.opens_at > nowt
     and not exists (select 1 from public.task_completions x where x.instance_id = i.id)
     and not exists (select 1 from public.comp_completions x where x.instance_id = i.id);
  if not t.active then return; end if;
  if t.kind = 'daily' then
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort, category, counts_streak, optional)
    select t.id, t.section, 'daily', d::date, public.day_start(d::date), public.day_start(d::date + 2), t.title, t.description, t.icon_url,
           t.points, t.sort, t.category, t.counts_streak, t.optional
      from generate_series(greatest(t.start_date, c.start_date), least(coalesce(t.end_date, c.last_release_date), c.last_release_date), interval '1 day') d
    on conflict (template_id, assigned_date) do nothing;
  elsif t.kind = 'weekly' then
    -- one challenge per week from start_date until end_date (or just one when end_date = start_date)
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort, category, counts_streak, optional)
    select t.id, t.section, 'weekly', d::date, public.day_start(d::date), public.day_start(d::date + 7), t.title, t.description, t.icon_url,
           t.points, t.sort, t.category, t.counts_streak, t.optional
      from generate_series(greatest(t.start_date, c.start_date), least(coalesce(t.end_date, t.start_date), c.last_release_date), interval '7 days') d
     where d::date between c.start_date and c.last_release_date
    on conflict (template_id, assigned_date) do nothing;
  else
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, sort, category, counts_streak, optional)
    values (t.id, t.section, 'bonus', (t.opens_at at time zone c.timezone)::date, t.opens_at, t.closes_at, t.title, t.description, t.icon_url,
            t.points, t.sort, t.category, false, true)
    on conflict (template_id, assigned_date) do nothing;
  end if;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- ديمة — personal (never visible to anyone but the owner)
-- ════════════════════════════════════════════════════════════════════════════
-- A streak day = every required personal daily task of that date done (optional tasks and bonus never count).
-- Completing yesterday's task inside its 48 h window counts for yesterday. An open window never breaks it.
-- A required weekly challenge that closed incomplete resets the streak at its deadline.
create or replace function public._streaks(p_uid uuid, out cur int, out longest int, out success_days int, out failed_days int, out pending_days int)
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
       where i.section = 'dima' and i.kind = 'daily' and i.counts_streak and not i.optional and i.opens_at <= nowt
       group by i.assigned_date
      union all
      select (i.closes_at at time zone tz)::date, 0, false, x.user_id is not null, i.closes_at > nowt
        from public.task_instances i
        left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
       where i.section = 'dima' and i.kind = 'weekly' and i.counts_streak and not i.optional and i.opens_at <= nowt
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

create or replace function public._metrics(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare nowt timestamptz := public._now(); c public.game_config; s record; m jsonb; perfect int; complete int;
begin
  select * into c from public.game_config where id = 1;
  select * into s from public._streaks(p_uid);
  select count(*) into perfect from (
    with days as (
      select i.assigned_date d, bool_and(x.user_id is not null) ok
        from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
       where i.section = 'dima' and i.kind = 'daily' and not i.optional and i.opens_at <= nowt group by i.assigned_date),
    w as (select (d - c.start_date) / 7 wk, count(*) n, bool_and(ok) ok from days group by 1),
    wks as (select (i.assigned_date - c.start_date) / 7 wk, bool_and(x.user_id is not null) ok
             from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
            where i.section = 'dima' and i.kind = 'weekly' and not i.optional and i.opens_at <= nowt group by 1)
    select 1 from w left join wks using (wk) where w.n = 7 and w.ok and coalesce(wks.ok, true)) q;
  select case when nowt >= public._final_close()
              and exists (select 1 from public.task_instances where section = 'dima' and kind in ('daily', 'weekly') and not optional)
              and not exists (select 1 from public.task_instances i where i.section = 'dima' and i.kind in ('daily', 'weekly') and not i.optional
                                 and not exists (select 1 from public.task_completions x where x.instance_id = i.id and x.user_id = p_uid))
         then 1 else 0 end into complete;
  select jsonb_build_object(
      'tasks', count(*),
      'weekly', count(*) filter (where i.kind = 'weekly'),
      'bonus', count(*) filter (where i.kind = 'bonus'),
      'habits', coalesce((select jsonb_object_agg(template_id, n) from (
                  select i2.template_id, count(*) n from public.task_completions x2 join public.task_instances i2 on i2.id = x2.instance_id
                   where x2.user_id = p_uid group by 1) h), '{}'::jsonb))
    into m
    from public.task_completions x join public.task_instances i on i.id = x.instance_id
   where x.user_id = p_uid;
  return m || jsonb_build_object('longest', s.longest, 'cur', s.cur, 'success_days', s.success_days,
                                 'perfect_weeks', perfect, 'complete', complete);
end $$;

create or replace function public._recompute_achievements(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m jsonb := public._metrics(p_uid); granted bigint[]; revoked bigint[];
begin
  with elig as (
    select a.id from public.achievements a
     where a.active and case a.condition
       when 'first_task'    then (m ->> 'tasks')::int >= 1
       when 'streak'        then (m ->> 'longest')::int >= a.threshold
       when 'total_tasks'   then (m ->> 'tasks')::int >= a.threshold
       when 'success_days'  then (m ->> 'success_days')::int >= a.threshold
       when 'perfect_week'  then (m ->> 'perfect_weeks')::int >= a.threshold
       when 'weekly_count'  then (m ->> 'weekly')::int >= a.threshold
       when 'bonus_count'   then (m ->> 'bonus')::int >= a.threshold
       when 'habit_count'   then coalesce((m -> 'habits' ->> a.habit_template_id::text)::int, 0) >= a.threshold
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

-- the day's quote: scheduled one, else the day's stored pick, else the least-used enabled quote
create or replace function public._quote_for(p_day date, p_assign boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.daily_quotes; qid bigint;
begin
  select * into q from public.daily_quotes where scheduled_date = p_day and enabled and not archived;
  if q.id is null then
    select a.quote_id into qid from public.quote_assignments a
      join public.daily_quotes d on d.id = a.quote_id and d.enabled and not d.archived where a.day = p_day;
    if qid is null then
      select d.id into qid from public.daily_quotes d
       where d.enabled and not d.archived and d.scheduled_date is null
       order by (select count(*) from public.quote_assignments a where a.quote_id = d.id and a.day <> p_day), d.sort, d.id limit 1;
      if qid is null then return null; end if;
      if p_assign then
        insert into public.quote_assignments (day, quote_id) values (p_day, qid)
        on conflict (day) do update set quote_id = excluded.quote_id, assigned_at = now()
          where not exists (select 1 from public.daily_quotes x where x.id = public.quote_assignments.quote_id and x.enabled and not x.archived);
        select quote_id into qid from public.quote_assignments where day = p_day;
      end if;
    end if;
    select * into q from public.daily_quotes where id = qid;
  end if;
  return jsonb_build_object('text', q.text, 'author', case when q.show_author and q.author <> '' then q.author end);
end $$;

-- the owner's personal statistics (never available to anyone else)
create or replace function public._dima_week(p_uid uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.game_config; nowt timestamptz := public._now(); td date := public.game_today(); ws date; res jsonb := '[]'::jsonb; d date; r record; st text;
begin
  select * into c from public.game_config where id = 1;
  ws := c.start_date + ((greatest(p_day, c.start_date) - c.start_date) / 7) * 7;
  for k in 0..6 loop
    d := ws + k;
    select count(*) total, count(x.user_id) done, bool_or(x.user_id is null and i.closes_at > nowt) open_left
      into r
      from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
     where i.section = 'dima' and i.kind = 'daily' and not i.optional and i.assigned_date = d and i.opens_at <= nowt;
    st := case when d > td or d > c.last_release_date then 'upcoming'
               when r.total = 0 then 'none'
               when r.done = r.total then 'done'
               when r.open_left then case when r.done > 0 then 'partial' else 'pending' end
               when r.done > 0 then 'partial'
               else 'missed' end;
    res := res || jsonb_build_array(jsonb_build_object('date', d, 'status', st, 'done', r.done, 'total', r.total, 'open', coalesce(r.open_left, false)));
  end loop;
  return jsonb_build_object('start', ws, 'days', res, 'hasPrev', ws > c.start_date, 'hasNext', ws + 7 <= least(td, c.last_release_date));
end $$;

create or replace function public._dima_stats(p_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with rel as (
    select i.*, x.user_id is not null as done, i.closes_at > public._now() as editable
      from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
     where i.section = 'dima' and i.opens_at <= public._now())
  select jsonb_build_object(
    'done', (select count(*) from rel where done),
    'required', (select count(*) from rel where kind <> 'bonus' and not optional),
    'requiredDone', (select count(*) from rel where kind <> 'bonus' and not optional and done),
    'editable', (select count(*) from rel where kind <> 'bonus' and not optional and editable),
    'achievements', (select count(*) from public.player_achievements where user_id = p_uid),
    'habits', (select coalesce(jsonb_agg(jsonb_build_object('title', h.title, 'kind', h.kind, 'released', h.released, 'done', h.done, 'editable', h.editable)
                       order by h.sort, h.id), '[]')
                 from (select t.id, t.title, t.kind, t.sort, count(r.id) released, count(r.id) filter (where r.done) done,
                              count(r.id) filter (where r.editable) editable
                         from public.task_templates t join rel r on r.template_id = t.id
                        where t.section = 'dima' and t.kind <> 'bonus' group by t.id) h))
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- مشكاه — competition
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public._refresh_score(p_uid uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  select coalesce(sum(i.points), 0) into pts
    from public.comp_completions x join public.task_instances i on i.id = x.instance_id
   where x.user_id = p_uid and i.section = 'mishkah';
  insert into public.player_scores (user_id, points, updated_at) values (p_uid, pts, now())
  on conflict (user_id) do update set points = excluded.points, updated_at = excluded.updated_at;
  return pts;
end $$;
-- existing scores now come only from competition completions
do $$ declare r record; begin for r in select id from public.profiles loop perform public._refresh_score(r.id); end loop; end $$;

create or replace function public._track() returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as (select start_date, last_release_date from public.game_config where id = 1),
  w as (select g as wk from c, generate_series(0, (c.last_release_date - c.start_date) / 7) g)
  select jsonb_build_object(
    'max', (select coalesce(sum(points), 0) from public.task_instances where section = 'mishkah'),
    'weeks', (select coalesce(jsonb_agg((select coalesce(sum(i.points), 0) from public.task_instances i, c
                                         where i.section = 'mishkah' and i.assigned_date < c.start_date + 7 * (w.wk + 1)) order by w.wk), '[]') from w))
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- player API
-- ════════════════════════════════════════════════════════════════════════════
drop function if exists public.complete_task(bigint, boolean);
drop function if exists public.set_profile(text, text, text);

-- whole screen for the signed-in account: general profile, private ديمة, and مشكاه
create or replace function public.my_state() returns jsonb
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
      'me', jsonb_build_object('id', me.id, 'username', me.username, 'name', coalesce(me.display_name, me.username), 'role', 'admin',
                               'aal', coalesce(auth.jwt() ->> 'aal', '')));
  end if;
  select * into s from public._streaks(me.id);
  select jsonb_build_object(
      'id', p.id, 'status', p.status, 'mine', p.created_by = me.id,
      'code', (select code from public.pair_invites where pair_id = p.id and status = 'active' and p.created_by = me.id),
      'request', (select jsonb_build_object('name', coalesce(r.display_name, r.username), 'avatar', r.avatar)
                    from public.pair_invites iv join public.profiles r on r.id = iv.requested_by
                   where iv.pair_id = p.id and iv.status = 'active' and p.created_by = me.id),
      -- only competition information about the ثنائية (never her personal ديمة activity)
      'members', (select jsonb_agg(jsonb_build_object('id', pr.id, 'name', coalesce(pr.display_name, pr.username), 'avatar', pr.avatar,
                         'points', coalesce(ps.points, 0),
                         'today', (select count(*) from public.comp_completions x join public.task_instances i on i.id = x.instance_id
                                    where x.user_id = pr.id and i.section = 'mishkah' and i.opens_at <= nowt and i.closes_at > nowt)) order by pm.joined_at)
                    from public.pair_members pm join public.profiles pr on pr.id = pm.user_id
                    left join public.player_scores ps on ps.user_id = pr.id where pm.pair_id = p.id))
    into pair
    from public.pair_members m join public.pairs p on p.id = m.pair_id
   where m.user_id = me.id;
  return jsonb_build_object(
    'now', public._ms(nowt), 'today', today, 'state', public._game_state(), 'v', (select last_value from public.board_version),
    'me', jsonb_build_object('id', me.id, 'username', me.username, 'name', coalesce(me.display_name, me.username), 'avatar', me.avatar,
                             'role', 'player', 'onboarded', me.avatar is not null, 'mode', me.mode, 'joined', me.comp_joined_at is not null),
    'dima', jsonb_build_object(
      'quote', public._quote_for(today, true),
      'streak', jsonb_build_object('cur', s.cur, 'longest', s.longest, 'success', s.success_days, 'failed', s.failed_days, 'pending', s.pending_days),
      'tasks', (select coalesce(jsonb_agg(jsonb_build_array(i.id, i.kind, i.assigned_date, public._ms(i.opens_at), public._ms(i.closes_at),
                       i.title, i.description, i.icon_url, i.sort, x.user_id is not null, i.category, i.optional, i.counts_streak)
                       order by i.assigned_date, i.kind, i.sort, i.id), '[]')
                  from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = me.id
                 where i.section = 'dima' and i.opens_at <= nowt),
      'achievements', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'description', a.description,
                         'image', a.image_url, 'category', a.category, 'hint', a.locked_hint, 'message', a.unlock_message,
                         'title', a.celebration_title, 'condition', a.condition, 'threshold', a.threshold,
                         'unlockedAt', pa.granted_at) order by a.sort, a.id), '[]')
                         from public.achievements a left join public.player_achievements pa on pa.achievement_id = a.id and pa.user_id = me.id
                        where (a.active and (a.show_locked or pa.user_id is not null)) or pa.user_id is not null),
      'stats', public._dima_stats(me.id),
      'week', public._dima_week(me.id, today)),
    'mishkah', jsonb_build_object(
      'points', coalesce((select points from public.player_scores where user_id = me.id), 0),
      'pair', pair,
      'outgoing', (select jsonb_build_object('code', iv.code, 'name', coalesce(cr.display_name, cr.username), 'avatar', cr.avatar)
                     from public.pair_invites iv join public.pairs p on p.id = iv.pair_id join public.profiles cr on cr.id = p.created_by
                    where iv.requested_by = me.id and iv.status = 'active'),
      'tasks', case when me.comp_joined_at is null then '[]'::jsonb else
               (select coalesce(jsonb_agg(jsonb_build_array(i.id, i.kind, i.assigned_date, public._ms(i.opens_at), public._ms(i.closes_at),
                       i.title, i.description, i.icon_url, i.sort, x.user_id is not null, i.points)
                       order by i.assigned_date, i.kind, i.sort, i.id), '[]')
                  from public.task_instances i left join public.comp_completions x on x.instance_id = i.id and x.user_id = me.id
                 where i.section = 'mishkah' and i.opens_at <= nowt) end));
end $$;

-- another week of the owner's personal overview
create or replace function public.dima_week(p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles := public._me_player();
begin return public._dima_week(me.id, p_day); end $$;

-- ديمة: tick / untick a personal task. Never touches points or the leaderboard.
create or replace function public.dima_complete(p_instance bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); i public.task_instances; c public.game_config; nowt timestamptz := public._now();
        before int; s record; ach jsonb; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  select * into c from public.game_config where id = 1;
  if c.maintenance then raise exception 'maintenance'; end if;
  if c.paused_since is not null then raise exception 'game_paused'; end if;
  select * into i from public.task_instances where id = p_instance and section = 'dima';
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
  select * into s from public._streaks(me.id);
  ach := public._recompute_achievements(me.id);
  return jsonb_build_object('done', p_done, 'changed', n > 0, 'streakBefore', before, 'streak', s.cur, 'longest', s.longest,
    'success', s.success_days, 'granted', ach -> 'granted', 'revoked', ach -> 'revoked',
    'stats', public._dima_stats(me.id), 'week', public._dima_week(me.id, i.assigned_date));
end $$;

-- مشكاه: tick / untick a competition task. Never touches ديمة streaks or achievements.
create or replace function public.mishkah_complete(p_instance bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); i public.task_instances; c public.game_config; nowt timestamptz := public._now(); n int; pts int;
begin
  if me.comp_joined_at is null then raise exception 'not_joined'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  select * into c from public.game_config where id = 1;
  if c.maintenance then raise exception 'maintenance'; end if;
  if c.paused_since is not null then raise exception 'game_paused'; end if;
  if c.finalized_at is not null then raise exception 'game_finalized'; end if;
  select * into i from public.task_instances where id = p_instance and section = 'mishkah';
  if i.id is null then raise exception 'task_not_found'; end if;
  if nowt < i.opens_at then raise exception 'task_not_open'; end if;
  if nowt >= i.closes_at then raise exception 'task_closed'; end if;
  if p_done then
    insert into public.comp_completions (user_id, instance_id) values (me.id, i.id) on conflict do nothing;
  else
    delete from public.comp_completions where user_id = me.id and instance_id = i.id;
  end if;
  get diagnostics n = row_count;
  pts := public._refresh_score(me.id);
  if n > 0 then perform nextval('public.board_version'); end if;
  return jsonb_build_object('done', p_done, 'changed', n > 0, 'points', pts, 'v', (select last_value from public.board_version));
end $$;

-- only مشكاه participants, only competition points
create or replace function public.race_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and not disabled) then raise exception 'no_profile'; end if;
  return jsonb_build_object(
    'v', (select last_value from public.board_version), 'now', public._ms(public._now()),
    'rows', (select coalesce(jsonb_agg(jsonb_build_array(p.id, coalesce(p.display_name, p.username), p.avatar, coalesce(s.points, 0),
                    (select pm.pair_id from public.pair_members pm join public.pairs pr on pr.id = pm.pair_id and pr.status = 'confirmed' where pm.user_id = p.id),
                    p.mode) order by coalesce(s.points, 0) desc, p.created_at), '[]')
               from public.profiles p left join public.player_scores s on s.user_id = p.id
              where p.role = 'player' and not p.disabled and p.avatar is not null and p.comp_joined_at is not null));
end $$;

-- general profile: name and avatar (avatar = first-login onboarding; changing it keeps all progress)
create or replace function public.set_profile(p_display_name text default null, p_avatar text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); n text := regexp_replace(normalize(btrim(coalesce(p_display_name, '')), NFC), '\s+', ' ', 'g');
begin
  if p_display_name is not null then
    if char_length(n) < 2 or char_length(n) > 24 or n ~ '[<>"''`&\\/@#%{}|;=+*$^~\[\]]' then raise exception 'invalid_username'; end if;
    update public.profiles set display_name = n where id = me.id;
  end if;
  if p_avatar is not null then
    if not exists (select 1 from public.avatars where id = p_avatar and enabled) and p_avatar is distinct from me.avatar then raise exception 'no_avatar'; end if;
    update public.profiles set avatar = p_avatar, onboarded_at = coalesce(onboarded_at, now()) where id = me.id;
  end if;
  if me.comp_joined_at is not null then perform nextval('public.board_version'); end if;
end $$;

-- entering مشكاه: choose فردي / ثنائي (ثنائي only before the race starts)
create or replace function public.join_mishkah(p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player();
begin
  if p_mode not in ('individual', 'pair') then raise exception 'invalid_mode'; end if;
  if me.avatar is null then raise exception 'no_avatar'; end if;
  if p_mode is distinct from me.mode then
    if me.mode is not null and public._game_state() <> 'pre' then raise exception 'pairs_locked'; end if;
    if p_mode = 'pair' and public._game_state() <> 'pre' then raise exception 'pairs_locked'; end if;
    if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'leave_pair_first'; end if;
    if exists (select 1 from public.pair_invites where requested_by = me.id and status = 'active') then raise exception 'request_pending'; end if;
  end if;
  update public.profiles set mode = p_mode, comp_joined_at = coalesce(comp_joined_at, now()) where id = me.id;
  perform nextval('public.board_version');
end $$;

create or replace function public.create_pair() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); pid uuid; code text;
begin
  perform public._pairs_open();
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'already_in_pair'; end if;
  if exists (select 1 from public.pair_invites where requested_by = me.id and status = 'active') then raise exception 'request_pending'; end if;
  insert into public.pairs (created_by) values (me.id) returning id into pid;
  insert into public.pair_members (pair_id, user_id) values (pid, me.id);
  update public.profiles set mode = 'pair', comp_joined_at = coalesce(comp_joined_at, now()) where id = me.id;
  loop
    code := public._new_code(6);
    begin insert into public.pair_invites (code, pair_id) values (code, pid); exit;
    exception when unique_violation then null; end;
  end loop;
  return jsonb_build_object('pair', pid, 'code', code);
end $$;

create or replace function public.request_join(p_code text) returns void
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
  update public.profiles set mode = 'pair', comp_joined_at = coalesce(comp_joined_at, now()) where id = me.id;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- controller API (every function: role admin + two-factor session, audited)
-- The controller manages templates and settings; no function here returns a
-- participant's private ديمة activity.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.game_config; nowt timestamptz := public._now();
begin
  perform public._admin_only();
  select * into c from public.game_config where id = 1;
  return jsonb_build_object(
    'now', public._ms(nowt), 'today', public.game_today(), 'state', public._game_state(),
    'config', to_jsonb(c) - 'final_snapshot', 'finalClose', public._ms(public._final_close()),
    'players', (select count(*) from public.profiles where role = 'player'),
    'newToday', (select count(*) from public.profiles where role = 'player' and created_at >= public.day_start(public.game_today())),
    'activeToday', (select count(*) from public.profiles where role = 'player' and last_active >= public.day_start(public.game_today())),
    'onboarded', (select count(*) from public.profiles where role = 'player' and avatar is not null),
    'participants', (select count(*) from public.profiles where role = 'player' and comp_joined_at is not null),
    'individuals', (select count(*) from public.profiles where role = 'player' and comp_joined_at is not null and mode = 'individual'),
    'pairsConfirmed', (select count(*) from public.pairs where status = 'confirmed'),
    'pairsPending', (select count(*) from public.pairs where status = 'pending'),
    'disabled', (select count(*) from public.profiles where disabled),
    'schedule', (select jsonb_object_agg(section, x) from (
        select section, jsonb_build_object('templates', count(distinct template_id),
               'released', count(*) filter (where opens_at <= nowt), 'upcoming', count(*) filter (where opens_at > nowt),
               'open', count(*) filter (where opens_at <= nowt and closes_at > nowt),
               'lastDate', max(assigned_date), 'nextOpen', public._ms(min(opens_at) filter (where opens_at > nowt))) x
          from public.task_instances group by section) q),
    'quotes', jsonb_build_object('enabled', (select count(*) from public.daily_quotes where enabled and not archived),
                                 'today', public._quote_for(public.game_today(), false)),
    'errors24h', (select count(*) from public.client_errors where at > now() - interval '24 hours'),
    'lastBackup', (select to_jsonb(b) from public.backup_log b order by b.id desc limit 1));
end $$;

-- task templates of one section (definitions only; no per-player data)
create or replace function public.admin_templates(p_section text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object(
            'released', (select count(*) from public.task_instances i where i.template_id = t.id and i.opens_at <= public._now()),
            'instances', (select count(*) from public.task_instances i where i.template_id = t.id),
            'completions', case when t.section = 'mishkah' then (select count(*) from public.comp_completions x join public.task_instances i on i.id = x.instance_id where i.template_id = t.id) end)
          order by t.active desc, t.start_date, t.sort, t.id), '[]')
            from public.task_templates t where t.section = p_section);
end $$;

create or replace function public.admin_save_template(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare tid bigint := nullif(p ->> 'id', '')::bigint; old public.task_templates; sec text := p ->> 'section'; k text := p ->> 'kind';
begin
  perform public._admin_only();
  if sec not in ('dima', 'mishkah') then raise exception 'invalid_section'; end if;
  if k not in ('daily', 'weekly', 'bonus') then raise exception 'invalid_kind'; end if;
  if tid is not null then
    select * into old from public.task_templates where id = tid;
    if old.id is null then raise exception 'not_found'; end if;
    if old.section <> sec and exists (select 1 from public.task_instances where template_id = tid and opens_at <= public._now()) then raise exception 'section_locked'; end if;
    update public.task_templates set section = sec, kind = k, title = btrim(p ->> 'title'), description = coalesce(p ->> 'description', ''),
      start_date = (p ->> 'start_date')::date, end_date = nullif(p ->> 'end_date', '')::date,
      opens_at = nullif(p ->> 'opens_at', '')::timestamptz, closes_at = nullif(p ->> 'closes_at', '')::timestamptz,
      points = coalesce(nullif(p ->> 'points', '')::int, 10), sort = coalesce(nullif(p ->> 'sort', '')::int, 0),
      active = coalesce((p ->> 'active')::boolean, true), category = coalesce(p ->> 'category', ''),
      counts_streak = coalesce((p ->> 'counts_streak')::boolean, true), optional = coalesce((p ->> 'optional')::boolean, false),
      updated_at = now()
     where id = tid;
  else
    insert into public.task_templates (section, kind, title, description, start_date, end_date, opens_at, closes_at, points, sort, active, category, counts_streak, optional)
    values (sec, k, btrim(p ->> 'title'), coalesce(p ->> 'description', ''), (p ->> 'start_date')::date, nullif(p ->> 'end_date', '')::date,
            nullif(p ->> 'opens_at', '')::timestamptz, nullif(p ->> 'closes_at', '')::timestamptz,
            coalesce(nullif(p ->> 'points', '')::int, 10), coalesce(nullif(p ->> 'sort', '')::int, 0), coalesce((p ->> 'active')::boolean, true),
            coalesce(p ->> 'category', ''), coalesce((p ->> 'counts_streak')::boolean, true), coalesce((p ->> 'optional')::boolean, false))
    returning id into tid;
  end if;
  perform public._sync_template(tid);
  perform public._audit('save_template', jsonb_build_object('id', tid, 'section', sec, 'title', p ->> 'title'));
  return tid;
end $$;

-- delete when nothing was released yet, otherwise stop it (records are kept)
create or replace function public.admin_delete_template(p_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if exists (select 1 from public.task_instances where template_id = p_id and opens_at <= public._now()) then
    update public.task_templates set active = false, updated_at = now() where id = p_id;
    perform public._sync_template(p_id);
    perform public._audit('stop_template', jsonb_build_object('id', p_id));
    return 'stopped';
  end if;
  delete from public.task_instances where template_id = p_id;
  delete from public.task_templates where id = p_id;
  perform public._audit('delete_template', jsonb_build_object('id', p_id));
  return 'deleted';
end $$;

create or replace function public.admin_achievements() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(to_jsonb(a) order by a.sort, a.id), '[]') from public.achievements a);
end $$;

create or replace function public.admin_save_achievement(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare aid bigint := nullif(p ->> 'id', '')::bigint; r record;
begin
  perform public._admin_only();
  if aid is null then
    insert into public.achievements (name, condition) values (btrim(p ->> 'name'), p ->> 'condition') returning id into aid;
  end if;
  update public.achievements set name = btrim(p ->> 'name'), description = coalesce(p ->> 'description', ''),
    image_url = nullif(p ->> 'image_url', ''), condition = p ->> 'condition', threshold = coalesce(nullif(p ->> 'threshold', '')::int, 1),
    habit_template_id = nullif(p ->> 'habit_template_id', '')::bigint, category = coalesce(p ->> 'category', ''),
    sort = coalesce(nullif(p ->> 'sort', '')::int, 0), active = coalesce((p ->> 'active')::boolean, true),
    show_locked = coalesce((p ->> 'show_locked')::boolean, true), locked_hint = coalesce(p ->> 'locked_hint', ''),
    unlock_message = coalesce(p ->> 'unlock_message', ''), celebration_title = coalesce(p ->> 'celebration_title', ''), updated_at = now()
   where id = aid;
  -- apply the rule to everyone silently (no celebration for changes made by the controller)
  for r in select id from public.profiles where role = 'player' loop perform public._recompute_achievements(r.id); end loop;
  perform public._audit('save_achievement', jsonb_build_object('id', aid, 'name', p ->> 'name'));
  return aid;
end $$;

create or replace function public.admin_delete_achievement(p_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if exists (select 1 from public.player_achievements where achievement_id = p_id) or exists (select 1 from public.achievement_events where achievement_id = p_id) then
    update public.achievements set active = false, updated_at = now() where id = p_id;
    perform public._audit('hide_achievement', jsonb_build_object('id', p_id));
    return 'hidden';
  end if;
  delete from public.achievements where id = p_id;
  perform public._audit('delete_achievement', jsonb_build_object('id', p_id));
  return 'deleted';
end $$;

create or replace function public.admin_messages() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(to_jsonb(m) order by m.milestone nulls first, m.sort, m.id), '[]') from public.celebration_messages m);
end $$;

create or replace function public.admin_save_message(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare mid bigint := nullif(p ->> 'id', '')::bigint;
begin
  perform public._admin_only();
  if mid is null then
    insert into public.celebration_messages (milestone, text, enabled, sort)
    values (nullif(p ->> 'milestone', '')::int, btrim(p ->> 'text'), coalesce((p ->> 'enabled')::boolean, true), coalesce(nullif(p ->> 'sort', '')::int, 0))
    returning id into mid;
  else
    update public.celebration_messages set milestone = nullif(p ->> 'milestone', '')::int, text = btrim(p ->> 'text'),
      enabled = coalesce((p ->> 'enabled')::boolean, true), sort = coalesce(nullif(p ->> 'sort', '')::int, 0) where id = mid;
  end if;
  perform public._audit('save_message', jsonb_build_object('id', mid));
  return mid;
end $$;

create or replace function public.admin_delete_message(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  delete from public.celebration_messages where id = p_id;
  perform public._audit('delete_message', jsonb_build_object('id', p_id));
end $$;

create or replace function public.admin_quotes() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(to_jsonb(q) || jsonb_build_object(
            'used', (select count(*) from public.quote_assignments a where a.quote_id = q.id),
            'lastUsed', (select max(day) from public.quote_assignments a where a.quote_id = q.id))
          order by q.archived, q.sort, q.id), '[]') from public.daily_quotes q);
end $$;

create or replace function public.admin_save_quote(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare qid bigint := nullif(p ->> 'id', '')::bigint;
begin
  perform public._admin_only();
  if qid is null then
    insert into public.daily_quotes (text, sort) values (btrim(p ->> 'text'),
      coalesce(nullif(p ->> 'sort', '')::int, (select coalesce(max(sort), 0) + 1 from public.daily_quotes))) returning id into qid;
  end if;
  update public.daily_quotes set text = btrim(p ->> 'text'), author = btrim(coalesce(p ->> 'author', '')),
    show_author = coalesce((p ->> 'show_author')::boolean, true), enabled = coalesce((p ->> 'enabled')::boolean, true),
    archived = coalesce((p ->> 'archived')::boolean, false), scheduled_date = nullif(p ->> 'scheduled_date', '')::date,
    sort = coalesce(nullif(p ->> 'sort', '')::int, sort), updated_at = now()
   where id = qid;
  perform public._audit('save_quote', jsonb_build_object('id', qid));
  return qid;
end $$;

-- a quote that was ever shown is archived (history stays correct); others are deleted
create or replace function public.admin_delete_quote(p_id bigint) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if exists (select 1 from public.quote_assignments where quote_id = p_id) then
    update public.daily_quotes set archived = true, enabled = false, scheduled_date = null, updated_at = now() where id = p_id;
    perform public._audit('archive_quote', jsonb_build_object('id', p_id));
    return 'archived';
  end if;
  delete from public.daily_quotes where id = p_id;
  perform public._audit('delete_quote', jsonb_build_object('id', p_id));
  return 'deleted';
end $$;

create or replace function public.admin_reorder_quotes(p_ids bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  update public.daily_quotes q set sort = o.ord from unnest(p_ids) with ordinality o(id, ord) where q.id = o.id;
  perform public._audit('reorder_quotes', '{}');
end $$;

-- which quote a date will show (does not reserve it)
create or replace function public.admin_quote_preview(p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin perform public._admin_only(); return public._quote_for(p_day, false); end $$;

-- participants: account and competition facts only (no personal ديمة activity)
create or replace function public.admin_players() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'username', p.username, 'name', coalesce(p.display_name, p.username), 'avatar', p.avatar, 'role', p.role,
      'disabled', p.disabled, 'createdAt', p.created_at, 'lastActive', p.last_active, 'mode', p.mode, 'joined', p.comp_joined_at is not null,
      'points', coalesce(s.points, 0),
      'pair', (select jsonb_build_object('id', pr.id, 'status', pr.status, 'with', (select coalesce(o.display_name, o.username)
                 from public.pair_members m2 join public.profiles o on o.id = m2.user_id where m2.pair_id = pr.id and m2.user_id <> p.id limit 1))
                 from public.pair_members m join public.pairs pr on pr.id = m.pair_id where m.user_id = p.id))
      order by p.role, p.created_at), '[]')
    from public.profiles p left join public.player_scores s on s.user_id = p.id);
end $$;

create or replace function public.admin_set_disabled(p_id uuid, p_disabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if p_id = auth.uid() then raise exception 'not_self'; end if;
  update public.profiles set disabled = p_disabled where id = p_id and role = 'player';
  perform nextval('public.board_version');
  perform public._audit(case when p_disabled then 'disable_player' else 'enable_player' end, jsonb_build_object('id', p_id));
end $$;

-- forgotten passwords (no e-mail exists): the controller sets a new one, hashed by Postgres
create or replace function public.admin_set_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception 'weak_password'; end if;
  if not exists (select 1 from public.profiles where id = p_id and role = 'player') then raise exception 'not_found'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now() where id = p_id;
  perform public._audit('set_password', jsonb_build_object('id', p_id));
end $$;

create or replace function public.admin_pairs() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'status', pr.status, 'createdAt', pr.created_at, 'confirmedAt', pr.confirmed_at,
      'code', (select code from public.pair_invites where pair_id = pr.id and status = 'active'),
      'requested', (select coalesce(r.display_name, r.username) from public.pair_invites iv join public.profiles r on r.id = iv.requested_by where iv.pair_id = pr.id and iv.status = 'active'),
      'members', (select jsonb_agg(jsonb_build_object('name', coalesce(p.display_name, p.username), 'avatar', p.avatar, 'points', coalesce(s.points, 0)) order by m.joined_at)
                    from public.pair_members m join public.profiles p on p.id = m.user_id left join public.player_scores s on s.user_id = p.id where m.pair_id = pr.id))
      order by pr.status, pr.created_at), '[]')
    from public.pairs pr where pr.status <> 'cancelled');
end $$;

-- dates, time zone, registration, maintenance — with safety rules
create or replace function public.admin_set_config(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.game_config; st text := public._game_state(); started boolean;
begin
  perform public._admin_only();
  select * into c from public.game_config where id = 1 for update;
  started := st <> 'pre' or exists (select 1 from public.task_completions) or exists (select 1 from public.comp_completions);
  if p ? 'start_date' and (p ->> 'start_date')::date is distinct from c.start_date then
    if started then raise exception 'already_started'; end if;
    update public.game_config set start_date = (p ->> 'start_date')::date where id = 1;
  end if;
  if p ? 'timezone' and p ->> 'timezone' is distinct from c.timezone then
    if started then raise exception 'already_started'; end if;
    if not exists (select 1 from pg_timezone_names where name = p ->> 'timezone') then raise exception 'invalid_timezone'; end if;
    update public.game_config set timezone = p ->> 'timezone' where id = 1;
  end if;
  if p ? 'last_release_date' and (p ->> 'last_release_date')::date is distinct from c.last_release_date then
    if (p ->> 'last_release_date')::date < public.game_today() then raise exception 'date_in_past'; end if;
    update public.game_config set last_release_date = (p ->> 'last_release_date')::date where id = 1;
  end if;
  if p ? 'registration_mode' then update public.game_config set registration_mode = p ->> 'registration_mode' where id = 1; end if;
  if p ? 'maintenance' then update public.game_config set maintenance = (p ->> 'maintenance')::boolean where id = 1; end if;
  select * into c from public.game_config where id = 1;
  if c.last_release_date < c.start_date then raise exception 'invalid_dates'; end if;
  perform public._sync_all();
  perform public._audit('set_config', p);
end $$;

-- pause stops ticking everywhere; resuming extends every deadline that was open by the paused time
create or replace function public.admin_pause(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.game_config; d interval;
begin
  perform public._admin_only();
  select * into c from public.game_config where id = 1 for update;
  if p_on and c.paused_since is null then
    update public.game_config set paused_since = public._now() where id = 1;
  elsif not p_on and c.paused_since is not null then
    d := public._now() - c.paused_since;
    update public.task_instances set closes_at = closes_at + d where closes_at > c.paused_since;
    update public.game_config set paused_since = null where id = 1;
  end if;
  perform public._audit(case when p_on then 'pause' else 'resume' end, '{}');
end $$;

-- competition results: a frozen ranking; ديمة keeps working
create or replace function public.admin_finalize(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if p_on then
    update public.game_config set finalized_at = coalesce(finalized_at, now()),
      final_snapshot = jsonb_build_object('at', now(), 'board', (select public.race_board() -> 'rows')) where id = 1;
  else
    update public.game_config set finalized_at = null where id = 1;
  end if;
  perform nextval('public.board_version');
  perform public._audit(case when p_on then 'finalize' else 'reopen' end, '{}');
end $$;

create or replace function public.admin_invites() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]') from public.registration_invites r);
end $$;

create or replace function public.admin_create_invites(p_count int, p_uses int) returns void
language plpgsql security definer set search_path = '' as $$
declare k int; code text;
begin
  perform public._admin_only();
  if p_count not between 1 and 50 or p_uses not between 1 and 500 then raise exception 'invalid_input'; end if;
  for k in 1..p_count loop
    loop
      code := public._new_code(8);
      begin insert into public.registration_invites (code, uses_left) values (code, p_uses); exit;
      exception when unique_violation then null; end;
    end loop;
  end loop;
  perform public._audit('create_invites', jsonb_build_object('count', p_count, 'uses', p_uses));
end $$;

create or replace function public.admin_disable_invite(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  update public.registration_invites set active = false where code = p_code;
  perform public._audit('disable_invite', jsonb_build_object('code', p_code));
end $$;

-- ── website content & appearance: draft → preview → publish, with versions ──
create or replace function public.admin_site() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select jsonb_object_agg(key, jsonb_build_object('draft', draft, 'published', published, 'draftAt', draft_updated_at, 'publishedAt', published_at))
            from public.site_config);
end $$;

create or replace function public.admin_save_site(p_key text, p_draft jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; v jsonb;
begin
  perform public._admin_only();
  if p_key not in ('content', 'appearance', 'layout', 'quotes') or jsonb_typeof(p_draft) <> 'object' then raise exception 'invalid_input'; end if;
  if length(p_draft::text) > 200000 then raise exception 'too_large'; end if;
  -- appearance values become CSS: only safe characters, never url(), expressions or quotes
  if p_key = 'appearance' then
    for k, v in select * from jsonb_each(p_draft) loop
      if jsonb_typeof(v) = 'object' then
        if exists (select 1 from jsonb_each_text(v) e where e.key !~ '^--[a-z0-9-]{1,40}$' or e.value !~ '^[#(),.%0-9a-zA-Z \-]{1,300}$' or e.value ~* '(url|expression|image|var)\s*\(') then
          raise exception 'invalid_appearance';
        end if;
      elsif k = 'fontUrl' then
        if v #>> '{}' !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/site-assets/[A-Za-z0-9/_.-]+$' and v #>> '{}' <> '' then raise exception 'invalid_font'; end if;
      elsif k not in ('fontName') then
        raise exception 'invalid_appearance';
      end if;
    end loop;
  end if;
  update public.site_config set draft = p_draft, draft_updated_at = now() where key = p_key;
  perform public._audit('save_draft', jsonb_build_object('key', p_key));
end $$;

create or replace function public.admin_publish_site(p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  update public.site_config set published = draft, published_at = now();
  insert into public.site_config_versions (snapshot, note, created_by)
  values ((select jsonb_object_agg(key, published) from public.site_config), left(coalesce(p_note, ''), 200), auth.uid());
  perform public._audit('publish_site', jsonb_build_object('note', p_note));
end $$;

create or replace function public.admin_site_versions() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'note', v.note, 'at', v.created_at,
            'by', (select coalesce(display_name, username) from public.profiles where id = v.created_by)) order by v.id desc), '[]')
            from (select * from public.site_config_versions order by id desc limit 50) v);
end $$;

-- puts an old version back into the drafts (publish it to make it live)
create or replace function public.admin_restore_site(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare snap jsonb;
begin
  perform public._admin_only();
  select snapshot into snap from public.site_config_versions where id = p_id;
  if snap is null then raise exception 'not_found'; end if;
  update public.site_config s set draft = coalesce(snap -> s.key, '{}'::jsonb), draft_updated_at = now();
  perform public._audit('restore_site', jsonb_build_object('version', p_id));
end $$;

create or replace function public.admin_audit_log(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'action', a.action, 'details', a.details,
            'by', (select coalesce(display_name, username) from public.profiles where id = a.actor)) order by a.id desc), '[]')
            from (select * from public.admin_audit order by id desc limit least(greatest(p_limit, 1), 500)) a);
end $$;

create or replace function public.admin_errors() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  return (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'detail', e.detail) order by e.id desc), '[]')
            from (select * from public.client_errors order by id desc limit 100) e);
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- storage for controller uploads (achievement PNGs, fonts, assets): public read, controller write
-- ════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-assets', 'site-assets', true, 2097152,
        array['image/png', 'image/webp', 'image/jpeg', 'font/woff2', 'font/woff', 'font/ttf', 'font/otf', 'application/font-woff', 'application/x-font-ttf', 'application/x-font-otf', 'application/octet-stream'])
on conflict (id) do nothing;
drop policy if exists "controller uploads site assets" on storage.objects;
create policy "controller uploads site assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and (select public.is_admin()));
drop policy if exists "controller updates site assets" on storage.objects;
create policy "controller updates site assets" on storage.objects for update to authenticated
  using (bucket_id = 'site-assets' and (select public.is_admin())) with check (bucket_id = 'site-assets' and (select public.is_admin()));
drop policy if exists "controller deletes site assets" on storage.objects;
create policy "controller deletes site assets" on storage.objects for delete to authenticated
  using (bucket_id = 'site-assets' and (select public.is_admin()));
drop policy if exists "controller lists site assets" on storage.objects;
create policy "controller lists site assets" on storage.objects for select to authenticated
  using (bucket_id = 'site-assets' and (select public.is_admin()));

-- ════════════════════════════════════════════════════════════════════════════
-- privileges: nothing callable unless granted
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname in ('_admin_only', '_check_section', '_sync_template', '_streaks', '_metrics',
              '_recompute_achievements', '_quote_for', '_dima_week', '_dima_stats', '_refresh_score', '_track', 'my_state', 'dima_week', 'dima_complete',
              'mishkah_complete', 'race_board', 'set_profile', 'join_mishkah', 'create_pair', 'request_join', 'answer_join'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.my_state(), public.dima_week(date), public.dima_complete(bigint, boolean), public.mishkah_complete(bigint, boolean),
  public.race_board(), public.set_profile(text, text), public.join_mishkah(text), public.create_pair(), public.request_join(text), public.answer_join(boolean) to authenticated;
-- controller functions check role admin + two-factor themselves
grant execute on function public.admin_overview(), public.admin_templates(text), public.admin_save_template(jsonb), public.admin_delete_template(bigint),
  public.admin_achievements(), public.admin_save_achievement(jsonb), public.admin_delete_achievement(bigint),
  public.admin_messages(), public.admin_save_message(jsonb), public.admin_delete_message(bigint),
  public.admin_quotes(), public.admin_save_quote(jsonb), public.admin_delete_quote(bigint), public.admin_reorder_quotes(bigint[]), public.admin_quote_preview(date),
  public.admin_players(), public.admin_set_disabled(uuid, boolean), public.admin_set_password(uuid, text), public.admin_pairs(),
  public.admin_set_config(jsonb), public.admin_pause(boolean), public.admin_finalize(boolean),
  public.admin_invites(), public.admin_create_invites(int, int), public.admin_disable_invite(text),
  public.admin_site(), public.admin_save_site(text, jsonb), public.admin_publish_site(text), public.admin_site_versions(), public.admin_restore_site(bigint),
  public.admin_audit_log(int), public.admin_errors() to authenticated;

-- accepting a ثنائية request also enters both into مشكاه
create or replace function public.answer_join(p_accept boolean) returns void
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
  update public.profiles set mode = 'pair', comp_joined_at = coalesce(comp_joined_at, now()) where id in (me.id, iv.requested_by);
  perform nextval('public.board_version');
end $$;

-- first competition task (editable by the controller; created once)
insert into public.task_templates (section, kind, title, description, start_date, opens_at, closes_at, points, sort)
select 'mishkah', 'bonus', 'حفظ الدعاء الأول', 'احفظي الدعاء الأول وسمّعيه لنفسك.', c.start_date,
       public.day_start(c.start_date), public.day_start(c.start_date + 14), 10, 1
  from public.game_config c
 where c.id = 1 and not exists (select 1 from public.task_templates where section = 'mishkah');
select public._sync_all();
