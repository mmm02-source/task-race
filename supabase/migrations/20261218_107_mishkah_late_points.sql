-- 107 — مشكاه scoring: on time = full points (default 10); late = late points (default 5) until the final deadline.
-- Additive only: new columns with defaults; existing completions keep exactly what they were worth.
alter table public.task_templates add column if not exists late_points int not null default 5;
alter table public.task_instances add column if not exists late_points int not null default 5;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'task_templates_late_points_chk') then
    alter table public.task_templates add constraint task_templates_late_points_chk check (late_points between 0 and 1000);
  end if;
end $$;
-- the points each completion was worth when it was made (unchecking removes exactly this)
alter table public.comp_completions add column if not exists awarded int;
alter table public.comp_completions add column if not exists late boolean not null default false;
update public.comp_completions x set awarded = i.points from public.task_instances i where i.id = x.instance_id and x.awarded is null;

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
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, late_points, sort, category, counts_streak, optional)
    select t.id, t.section, 'daily', d::date, public.day_start(d::date), public.day_start(d::date + 2), t.title, t.description, t.icon_url,
           t.points, t.late_points, t.sort, t.category, t.counts_streak, t.optional
      from generate_series(greatest(t.start_date, c.start_date), least(coalesce(t.end_date, c.last_release_date), c.last_release_date), interval '1 day') d
    on conflict (template_id, assigned_date) do nothing;
  elsif t.kind = 'weekly' then
    -- one challenge per week from start_date until end_date (or just one when end_date = start_date)
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, late_points, sort, category, counts_streak, optional)
    select t.id, t.section, 'weekly', d::date, public.day_start(d::date), public.day_start(d::date + 7), t.title, t.description, t.icon_url,
           t.points, t.late_points, t.sort, t.category, t.counts_streak, t.optional
      from generate_series(greatest(t.start_date, c.start_date), least(coalesce(t.end_date, t.start_date), c.last_release_date), interval '7 days') d
     where d::date between c.start_date and c.last_release_date
    on conflict (template_id, assigned_date) do nothing;
  else
    insert into public.task_instances (template_id, section, kind, assigned_date, opens_at, closes_at, title, description, icon_url, points, late_points, sort, category, counts_streak, optional)
    values (t.id, t.section, 'bonus', (t.opens_at at time zone c.timezone)::date, t.opens_at, t.closes_at, t.title, t.description, t.icon_url,
            t.points, t.late_points, t.sort, t.category, false, true)
    on conflict (template_id, assigned_date) do nothing;
  end if;
end $$;

create or replace function public._refresh_score(p_uid uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  select coalesce(sum(coalesce(x.awarded, i.points)), 0) into pts
    from public.comp_completions x join public.task_instances i on i.id = x.instance_id
   where x.user_id = p_uid and i.section = 'mishkah';
  insert into public.player_scores (user_id, points, updated_at) values (p_uid, pts, now())
  on conflict (user_id) do update set points = excluded.points, updated_at = excluded.updated_at;
  return pts;
end $$;

-- مشكاه: tick / untick. Before the task's deadline: full points. After it and until the final competition
-- deadline: late points. Unticking removes exactly what was awarded; ticking again later earns the late points.
create or replace function public.mishkah_complete(p_instance bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); i public.task_instances; c public.game_config; nowt timestamptz := public._now();
        n int; pts int; late boolean; worth int;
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
  if nowt >= public._final_close() then raise exception 'task_closed'; end if;
  late := nowt >= i.closes_at;
  worth := case when late then i.late_points else i.points end;
  if p_done then
    insert into public.comp_completions (user_id, instance_id, awarded, late) values (me.id, i.id, worth, late) on conflict do nothing;
  else
    delete from public.comp_completions where user_id = me.id and instance_id = i.id;
  end if;
  get diagnostics n = row_count;
  pts := public._refresh_score(me.id);
  if n > 0 then perform nextval('public.board_version'); end if;
  return jsonb_build_object('done', p_done, 'changed', n > 0, 'points', pts, 'late', late,
    'awarded', (select awarded from public.comp_completions where user_id = me.id and instance_id = i.id),
    'v', (select last_value from public.board_version));
end $$;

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
                       i.title, i.description, i.icon_url, i.sort, x.user_id is not null, i.points, i.late_points, x.awarded)
                       order by i.assigned_date, i.kind, i.sort, i.id), '[]')
                  from public.task_instances i left join public.comp_completions x on x.instance_id = i.id and x.user_id = me.id
                 where i.section = 'mishkah' and i.opens_at <= nowt) end));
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
      points = coalesce(nullif(p ->> 'points', '')::int, 10), late_points = coalesce(nullif(p ->> 'late_points', '')::int, 5), sort = coalesce(nullif(p ->> 'sort', '')::int, 0),
      active = coalesce((p ->> 'active')::boolean, true), category = coalesce(p ->> 'category', ''),
      counts_streak = coalesce((p ->> 'counts_streak')::boolean, true), optional = coalesce((p ->> 'optional')::boolean, false),
      updated_at = now()
     where id = tid;
  else
    insert into public.task_templates (section, kind, title, description, start_date, end_date, opens_at, closes_at, points, late_points, sort, active, category, counts_streak, optional)
    values (sec, k, btrim(p ->> 'title'), coalesce(p ->> 'description', ''), (p ->> 'start_date')::date, nullif(p ->> 'end_date', '')::date,
            nullif(p ->> 'opens_at', '')::timestamptz, nullif(p ->> 'closes_at', '')::timestamptz,
            coalesce(nullif(p ->> 'points', '')::int, 10), coalesce(nullif(p ->> 'late_points', '')::int, 5), coalesce(nullif(p ->> 'sort', '')::int, 0), coalesce((p ->> 'active')::boolean, true),
            coalesce(p ->> 'category', ''), coalesce((p ->> 'counts_streak')::boolean, true), coalesce((p ->> 'optional')::boolean, false))
    returning id into tid;
  end if;
  perform public._sync_template(tid);
  perform public._audit('save_template', jsonb_build_object('id', tid, 'section', sec, 'title', p ->> 'title'));
  return tid;
end $$;

revoke all on function public._sync_template(bigint), public._refresh_score(uuid) from public, anon, authenticated;
revoke all on function public.mishkah_complete(bigint, boolean), public.my_state(), public.admin_save_template(jsonb) from public, anon;
grant execute on function public.mishkah_complete(bigint, boolean), public.my_state(), public.admin_save_template(jsonb) to authenticated;
