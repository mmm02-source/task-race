-- 117 (owner request 2026-12-18): daily quotes run in rounds, with an optional shuffle.
-- A date-scheduled quote wins. Other days: every enabled quote is shown once per round, then the next round starts.
-- A quote added (or re-enabled) mid-way joins the current round once (daily_quotes.use_offset = the round it joins),
-- instead of catching up on all past uses. With game_config.quote_shuffle the order inside each round is a stable
-- per-day random one (reshuffled every round) and the previous day's quote is avoided. Additive.
alter table public.game_config add column if not exists quote_shuffle boolean not null default false;
alter table public.daily_quotes add column if not exists use_offset int not null default 0;

-- the current round = lowest (uses + offset) among the quotes in rotation
create or replace function public._quote_round(p_except bigint default null) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(min(d.use_offset + (select count(*) from public.quote_assignments a where a.quote_id = d.id)), 0)::int
    from public.daily_quotes d where d.enabled and not d.archived and d.scheduled_date is null and d.id is distinct from p_except
$$;
revoke all on function public._quote_round(bigint) from public, anon, authenticated;

create or replace function public._quote_join_round() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r int; mine int;
begin
  if tg_op = 'INSERT' or (new.enabled and not new.archived and new.scheduled_date is null
                          and not (old.enabled and not old.archived and old.scheduled_date is null)) then
    r := public._quote_round(new.id);
    mine := (select count(*) from public.quote_assignments a where a.quote_id = new.id);
    new.use_offset := greatest(coalesce(new.use_offset, 0), r - mine);
  end if;
  return new;
end $$;
revoke all on function public._quote_join_round() from public, anon, authenticated;
drop trigger if exists daily_quotes_join_round on public.daily_quotes;
create trigger daily_quotes_join_round before insert or update of enabled, archived, scheduled_date on public.daily_quotes
  for each row execute function public._quote_join_round();

create or replace function public._quote_for(p_day date, p_assign boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.daily_quotes; qid bigint; shuf boolean; prev bigint;
begin
  select * into q from public.daily_quotes where scheduled_date = p_day and enabled and not archived;
  if q.id is null then
    select a.quote_id into qid from public.quote_assignments a
      join public.daily_quotes d on d.id = a.quote_id and d.enabled and not d.archived where a.day = p_day;
    if qid is null then
      select coalesce(quote_shuffle, false) into shuf from public.game_config where id = 1;
      select quote_id into prev from public.quote_assignments where day = p_day - 1;
      select d.id into qid from public.daily_quotes d
       where d.enabled and not d.archived and d.scheduled_date is null
       order by d.use_offset + (select count(*) from public.quote_assignments a where a.quote_id = d.id and a.day <> p_day),
                case when shuf and d.id = prev then 1 else 0 end,
                case when shuf then md5(d.id::text || ':' || p_day::text) end,
                d.sort, d.id limit 1;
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
revoke all on function public._quote_for(date, boolean) from public, anon, authenticated;

-- p_on null = read only
create or replace function public.admin_quote_shuffle(p_on boolean default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v boolean;
begin
  perform public._admin_only();
  if p_on is not null then
    update public.game_config set quote_shuffle = p_on where id = 1;
    perform public._audit('quote_shuffle', jsonb_build_object('on', p_on));
  end if;
  select quote_shuffle into v from public.game_config where id = 1;
  return v;
end $$;
revoke all on function public.admin_quote_shuffle(boolean) from public, anon, authenticated;
grant execute on function public.admin_quote_shuffle(boolean) to authenticated;

-- start everyone in the same round now (older quotes with more past uses no longer hold the newer ones back)
with u as (select d.id, (select count(*) from public.quote_assignments a where a.quote_id = d.id) n
             from public.daily_quotes d where d.enabled and not d.archived and d.scheduled_date is null)
update public.daily_quotes d set use_offset = (select max(n) from u) - u.n from u where u.id = d.id;
