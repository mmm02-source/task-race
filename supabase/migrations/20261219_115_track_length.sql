-- 115: fixed finish line for the مشكاه race. game_config.track_points (null = automatic: the total points of all
-- scheduled مشكاه tasks, as before). Additive; the controller sets it in الإعدادات ← المضمار.
alter table public.game_config add column if not exists track_points int check (track_points between 1 and 100000);

create or replace function public._track() returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as (select start_date, last_release_date, track_points from public.game_config where id = 1),
  w as (select g as wk from c, generate_series(0, (c.last_release_date - c.start_date) / 7) g)
  select jsonb_build_object(
    'max', coalesce((select track_points from c), (select coalesce(sum(points), 0) from public.task_instances where section = 'mishkah')),
    'auto', (select coalesce(sum(points), 0) from public.task_instances where section = 'mishkah'),
    'weeks', (select coalesce(jsonb_agg((select coalesce(sum(i.points), 0) from public.task_instances i, c
                                         where i.section = 'mishkah' and i.assigned_date < c.start_date + 7 * (w.wk + 1)) order by w.wk), '[]') from w))
$$;
revoke all on function public._track() from public, anon, authenticated;

create or replace function public.admin_set_track(p_points int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  if p_points is not null and (p_points < 1 or p_points > 100000) then raise exception 'invalid_points'; end if;
  update public.game_config set track_points = p_points where id = 1;
  perform nextval('public.board_version');
  perform public._audit('set_track', jsonb_build_object('points', p_points));
end $$;
revoke all on function public.admin_set_track(int) from public, anon, authenticated;
grant execute on function public.admin_set_track(int) to authenticated;
