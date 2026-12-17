-- 108 — ديمة: the weekly challenge («تحدي الأسبوع») is removed.
-- Weekly personal tasks no longer count toward the streak or the statistics and cannot be created in ديمة.
-- Nothing is deleted: existing templates, instances and completions stay in the database untouched.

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

create or replace function public._dima_stats(p_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with rel as (
    select i.*, x.user_id is not null as done, i.closes_at > public._now() as editable
      from public.task_instances i left join public.task_completions x on x.instance_id = i.id and x.user_id = p_uid
     where i.section = 'dima' and i.kind <> 'weekly' and i.opens_at <= public._now())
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
                        where t.section = 'dima' and t.kind = 'daily' group by t.id) h))
$$;

create or replace function public.admin_save_template(p jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare tid bigint := nullif(p ->> 'id', '')::bigint; old public.task_templates; sec text := p ->> 'section'; k text := p ->> 'kind';
begin
  perform public._admin_only();
  if sec not in ('dima', 'mishkah') then raise exception 'invalid_section'; end if;
  if k not in ('daily', 'weekly', 'bonus') then raise exception 'invalid_kind'; end if;
  if sec = 'dima' and k = 'weekly' then raise exception 'invalid_kind'; end if;   -- ديمة has no weekly challenge (removed in 108)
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

revoke all on function public._streaks(uuid), public._dima_stats(uuid) from public, anon, authenticated;
revoke all on function public.admin_save_template(jsonb) from public, anon;
grant execute on function public.admin_save_template(jsonb) to authenticated;
