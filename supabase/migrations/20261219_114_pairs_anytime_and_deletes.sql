-- 114 (owner request 2026-12-17):
--  1. Pairs can be formed at any time (also after the race started, also by people who joined as individuals);
--     only blocked once مشكاه results are finalized.
--  2. Controller tools to delete one participant, to reset all progress (accounts kept), and to delete all
--     participant accounts (owner-requested; controller only, typed confirmation, audited).
--     Tasks, quotes, design, settings and controller accounts are never touched by these.

create or replace function public._pairs_open() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if public._game_state() = 'finalized' then raise exception 'pairs_locked'; end if; end $$;

create or replace function public.join_mishkah(p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player();
begin
  if p_mode not in ('individual', 'pair') then raise exception 'invalid_mode'; end if;
  if me.avatar is null then raise exception 'no_avatar'; end if;
  if p_mode is distinct from me.mode then
    if p_mode = 'pair' then perform public._pairs_open(); end if;
    if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'leave_pair_first'; end if;
    if exists (select 1 from public.pair_invites where requested_by = me.id and status = 'active') then raise exception 'request_pending'; end if;
  end if;
  update public.profiles set mode = p_mode, comp_joined_at = coalesce(comp_joined_at, now()) where id = me.id;
  perform nextval('public.board_version');
end $$;

-- delete one participant with all their data; a partner keeps their own points and can form a new pair
create or replace function public.admin_delete_player(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  perform public._admin_only();
  select coalesce(display_name, username) into n from public.profiles where id = p_id and role = 'player';
  if n is null then raise exception 'not_found'; end if;
  delete from public.pairs where id in (select pair_id from public.pair_members where user_id = p_id);
  delete from auth.users where id = p_id;
  perform nextval('public.board_version');
  perform public._audit('delete_player', jsonb_build_object('name', n));
end $$;

-- p_scope 'progress': every tick, point, streak and achievement of every participant (accounts, avatars and pairs kept)
-- p_scope 'players' : every participant account with all its data (they must register again)
create or replace function public.admin_wipe(p_scope text, p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cnt int;
begin
  perform public._admin_only();
  if p_scope not in ('progress', 'players') then raise exception 'invalid_scope'; end if;
  if p_confirm is distinct from 'احذف' then raise exception 'confirm_required'; end if;
  if p_scope = 'progress' then
    select count(*) into cnt from public.profiles where role = 'player';
    delete from public.task_completions where user_id in (select id from public.profiles where role = 'player');
    delete from public.comp_completions where user_id in (select id from public.profiles where role = 'player');
    delete from public.player_achievements where user_id in (select id from public.profiles where role = 'player');
    delete from public.achievement_events where user_id in (select id from public.profiles where role = 'player');
    update public.player_scores set points = 0, updated_at = now() where user_id in (select id from public.profiles where role = 'player');
  else
    select count(*) into cnt from public.profiles where role = 'player';
    delete from public.pairs where created_by in (select id from public.profiles where role = 'player');
    delete from auth.users where id in (select id from public.profiles where role = 'player');
    delete from public.client_errors where user_id is null;
  end if;
  perform nextval('public.board_version');
  perform public._audit('wipe_' || p_scope, jsonb_build_object('players', cnt));
  return jsonb_build_object('players', cnt);
end $$;

revoke all on function public.admin_delete_player(uuid), public.admin_wipe(text, text) from public, anon, authenticated;
grant execute on function public.admin_delete_player(uuid), public.admin_wipe(text, text) to authenticated;
