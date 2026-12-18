-- 118 (owner request 2026-12-18): no accept step. Entering a partner's code pairs the two at once and the code expires
-- (status 'used'). If the person entering the code had an unfinished pair of their own (only them in it), it is cancelled.
-- Same function name as before, so already-open pages keep working.
create or replace function public.request_join(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.profiles := public._me_player(); iv public.pair_invites; owner uuid;
begin
  perform public._pairs_open();
  perform pg_advisory_xact_lock(hashtextextended(me.id::text, 7));
  select * into iv from public.pair_invites where code = upper(btrim(coalesce(p_code, ''))) for update;
  if iv.code is null then raise exception 'code_invalid'; end if;
  if iv.status <> 'active' then raise exception 'code_used'; end if;
  select created_by into owner from public.pairs where id = iv.pair_id for update;
  if owner = me.id then raise exception 'own_code'; end if;
  if (select count(*) from public.pair_members where pair_id = iv.pair_id) <> 1 then raise exception 'pair_full'; end if;
  -- my own unfinished pair (just me, not confirmed) gives way
  delete from public.pairs pr where pr.created_by = me.id and pr.status <> 'confirmed'
     and (select count(*) from public.pair_members m where m.pair_id = pr.id) = 1;
  if exists (select 1 from public.pair_members where user_id = me.id) then raise exception 'already_in_pair'; end if;
  update public.pair_invites set requested_by = null, requested_at = null where requested_by = me.id and status = 'active';
  insert into public.pair_members (pair_id, user_id) values (iv.pair_id, me.id);
  update public.pair_invites set status = 'used', requested_by = me.id, requested_at = now() where code = iv.code;
  update public.pairs set status = 'confirmed', confirmed_at = now() where id = iv.pair_id;
  update public.profiles set mode = 'pair', comp_joined_at = coalesce(comp_joined_at, now()) where id in (me.id, owner);
  perform nextval('public.board_version');
end $$;
revoke all on function public.request_join(text) from public, anon, authenticated;
grant execute on function public.request_join(text) to authenticated;

-- requests left waiting from the old accept flow are completed the same way
do $x$ declare r record; begin
  for r in select iv.code, iv.pair_id, iv.requested_by, pr.created_by from public.pair_invites iv join public.pairs pr on pr.id = iv.pair_id
            where iv.status = 'active' and iv.requested_by is not null and pr.status <> 'confirmed'
              and (select count(*) from public.pair_members m where m.pair_id = iv.pair_id) = 1
              and not exists (select 1 from public.pair_members m where m.user_id = iv.requested_by) loop
    insert into public.pair_members (pair_id, user_id) values (r.pair_id, r.requested_by);
    update public.pair_invites set status = 'used' where code = r.code;
    update public.pairs set status = 'confirmed', confirmed_at = now() where id = r.pair_id;
    update public.profiles set mode = 'pair', comp_joined_at = coalesce(comp_joined_at, now()) where id in (r.requested_by, r.created_by);
  end loop;
  perform nextval('public.board_version');
end $x$;
