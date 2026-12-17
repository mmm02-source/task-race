-- 110: retire the v1 («سباق الثلاثين يومًا») API on the live project after v3 replaced it.
-- Nothing is dropped or deleted: the v1 tables (tasks, completions, quotes, settings) and their rows stay as they are,
-- they are just no longer reachable from the website's public API. Reversible with the matching grants.
do $$
declare f text;
begin
  foreach f in array array['public.app_state()', 'public.race_standings()', 'public.set_avatar(text)', 'public.toggle_task(bigint,boolean)', 'public.in_race(date)',
                           'public.admin_reset(boolean)', 'public.admin_delete_user(uuid)', 'public.admin_update_user(uuid,text,text)'] loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon, authenticated', f);
    end if;
  end loop;
  if to_regclass('public.tasks') is not null then revoke insert, update, delete on public.tasks from anon, authenticated; end if;
  if to_regclass('public.quotes') is not null then revoke insert, update, delete on public.quotes from anon, authenticated; end if;
  if to_regclass('public.settings') is not null then revoke update on public.settings from anon, authenticated; end if;
end $$;
