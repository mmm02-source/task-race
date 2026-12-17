-- 109: controller tools for launch (additive; nothing deleted)
--  • admin_schedule_preview: what each day will show (ديمة or مشكاه), from the pre-built instances
--  • admin_quote_today: put a chosen quote on today immediately (stays stable for the rest of the day)
--  • admin_save_site: appearance may carry `images` (decorative image overrides) — only files from this
--    project's public `site-assets` bucket are accepted; tokens are still restricted to safe CSS characters
--  • fix: the token check used a regex repeat count of 300 (PostgreSQL allows at most 255), so every
--    colour/token save failed with "invalid regular expression"; the length is now checked separately

create or replace function public.admin_schedule_preview(p_section text, p_from date, p_days int default 14) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if p_section not in ('dima', 'mishkah') or p_from is null then raise exception 'invalid_input'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'tasks', d.tasks) order by d.day), '[]')
    from (select i.assigned_date as day,
                 jsonb_agg(jsonb_build_object('title', i.title, 'kind', i.kind, 'opens', i.opens_at, 'closes', i.closes_at,
                   'points', i.points, 'late_points', i.late_points, 'optional', i.optional, 'active', t.active)
                   order by i.kind, i.sort, i.id) as tasks
            from public.task_instances i join public.task_templates t on t.id = i.template_id
           where i.section = p_section and t.active
             and not (p_section = 'dima' and i.kind = 'weekly')
             and i.assigned_date between p_from and p_from + least(greatest(coalesce(p_days, 14), 1), 120) - 1
           group by i.assigned_date) d);
end $$;

create or replace function public.admin_quote_today(p_id bigint) returns date
language plpgsql security definer set search_path = '' as $$
declare d date := public.game_today();
begin
  perform public._admin_only();
  if not exists (select 1 from public.daily_quotes where id = p_id and enabled and not archived) then raise exception 'not_found'; end if;
  -- another quote scheduled for today would win over the pick: move it off today (it stays in the library)
  update public.daily_quotes set scheduled_date = null, updated_at = now() where scheduled_date = d and id <> p_id;
  insert into public.quote_assignments (day, quote_id) values (d, p_id)
  on conflict (day) do update set quote_id = excluded.quote_id, assigned_at = now();
  perform public._audit('quote_today', jsonb_build_object('quote', p_id, 'day', d));
  return d;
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
      if k = 'images' then
        if jsonb_typeof(v) <> 'object' or exists (select 1 from jsonb_each(v) e
             where e.key !~ '^[a-z0-9-]{1,30}$' or jsonb_typeof(e.value) <> 'string'
               or (e.value #>> '{}' <> '' and e.value #>> '{}' !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/site-assets/[A-Za-z0-9/_.-]+$')) then
          raise exception 'invalid_image';
        end if;
      elsif jsonb_typeof(v) = 'object' then
        if exists (select 1 from jsonb_each_text(v) e where e.key !~ '^--[a-z0-9-]{1,40}$' or length(e.value) > 300 or e.value !~ '^[#(),.%0-9a-zA-Z \-]+$' or e.value ~* '(url|expression|image|var)\s*\(') then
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

revoke all on function public.admin_schedule_preview(text, date, int), public.admin_quote_today(bigint), public.admin_save_site(text, jsonb) from public, anon;
grant execute on function public.admin_schedule_preview(text, date, int), public.admin_quote_today(bigint), public.admin_save_site(text, jsonb) to authenticated;
