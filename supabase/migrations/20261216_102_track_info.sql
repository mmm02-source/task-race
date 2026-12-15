-- Race track scale for the client: total points available in the whole schedule and the cumulative
-- total at the end of each game week (checkpoints). Only numbers are exposed, never future task content.
create or replace function public._track() returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as (select start_date, last_release_date from public.game_config where id = 1),
  w as (select g as wk from c, generate_series(0, (c.last_release_date - c.start_date) / 7) g)
  select jsonb_build_object(
    'max', (select coalesce(sum(points), 0) from public.task_instances),
    'weeks', (select coalesce(jsonb_agg((select coalesce(sum(i.points), 0) from public.task_instances i, c
                                         where i.assigned_date < c.start_date + 7 * (w.wk + 1)) order by w.wk), '[]') from w))
$$;
revoke all on function public._track() from public, anon, authenticated;

create or replace function public.public_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'now', public._ms(public._now()),
    'game', jsonb_build_object('start', c.start_date, 'last', c.last_release_date, 'tz', c.timezone,
                               'registration', c.registration_mode, 'state', public._game_state(),
                               'paused', c.paused_since is not null, 'maintenance', c.maintenance,
                               'finalClose', public._ms(public._final_close())),
    'track', public._track(),
    'site', (select jsonb_object_agg(key, published) from public.site_config),
    'avatars', (select coalesce(jsonb_agg(jsonb_build_array(a.id, a.image_url, a.enabled) order by a.sort, a.id), '[]') from public.avatars a),
    'messages', (select coalesce(jsonb_agg(jsonb_build_array(m.milestone, m.text) order by m.sort, m.id), '[]')
                   from public.celebration_messages m where m.enabled))
  from public.game_config c where c.id = 1
$$;
