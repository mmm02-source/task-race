-- 30-Day Task Race — initial schema.  Additive only; never drop live data.
create extension if not exists pgcrypto with schema extensions;

-- ── tables ─────────────────────────────────────────────────────────────
create table public.settings (
  id int primary key default 1 check (id = 1),
  race_start_date date not null default ((now() at time zone 'Asia/Dubai')::date + 1),
  timezone text not null default 'Asia/Dubai',
  track_length int not null default 1000 check (track_length between 10 and 100000),
  unique_avatars boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 2 and 24),
  username_key text not null unique,
  avatar text check (avatar in ('grey', 'black', 'pink', 'green')),
  role text not null default 'player' check (role in ('player', 'admin')),
  created_at timestamptz not null default now(),
  last_active timestamptz
);

create table public.tasks (
  id bigint generated always as identity primary key,
  task_date date not null,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  points int not null check (points between 1 and 1000),
  type text not null default 'REGULAR' check (type in ('REGULAR', 'BONUS')),
  created_at timestamptz not null default now()
);
create index tasks_task_date_idx on public.tasks (task_date);

create table public.quotes (
  quote_date date primary key,
  text text not null check (char_length(text) between 1 and 400),
  author text not null default '' check (char_length(author) <= 80),
  updated_at timestamptz not null default now()
);

create table public.completions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id bigint not null references public.tasks (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, task_id)          -- one completion per player per task: no duplicate points
);
create index completions_task_id_idx on public.completions (task_id);

-- ── helpers ────────────────────────────────────────────────────────────
create function public.username_key(n text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(btrim(coalesce(n, '')), NFC), '\s+', ' ', 'g'))
$$;

create function public.race_today() returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone s.timezone)::date from public.settings s where s.id = 1
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create function public.in_race(d date) returns boolean
language sql stable security definer set search_path = '' as $$
  select d between s.race_start_date and s.race_start_date + 29 from public.settings s where s.id = 1
$$;

-- new auth user → profile (username validated here, never trusted from the browser)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n text := regexp_replace(normalize(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')), NFC), '\s+', ' ', 'g');
begin
  if char_length(n) < 2 or char_length(n) > 24 or n ~ '[<>"''`&\\/@#%{}|;=+*$^~\[\]]' then
    raise exception 'invalid_username';
  end if;
  if exists (select 1 from public.profiles where username_key = public.username_key(n)) then
    raise exception 'username_taken';
  end if;
  insert into public.profiles (id, username, username_key) values (new.id, n, public.username_key(n));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- start date / timezone are frozen once anyone has completed a task
create function public.guard_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.race_start_date is distinct from old.race_start_date or new.timezone is distinct from old.timezone)
     and exists (select 1 from public.completions) then
    raise exception 'settings_locked';
  end if;
  perform now() at time zone new.timezone;     -- rejects unknown timezones
  new.updated_at := now();
  return new;
end $$;
create trigger settings_guard before update on public.settings
  for each row execute function public.guard_settings();

-- ── row level security ────────────────────────────────────────────────
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.quotes enable row level security;
alter table public.completions enable row level security;

revoke all on public.settings, public.profiles, public.tasks, public.quotes, public.completions from anon, authenticated;
grant select on public.settings, public.profiles, public.tasks, public.quotes, public.completions to authenticated;
grant insert, update, delete on public.tasks, public.quotes to authenticated;
grant update (race_start_date, timezone, track_length, unique_avatars) on public.settings to authenticated;

create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_admin on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());

create policy tasks_read on public.tasks for select to authenticated using (task_date <= public.race_today() or public.is_admin());
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_admin() and task_date >= public.race_today() and public.in_race(task_date));
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_admin() and task_date >= public.race_today())
  with check (public.is_admin() and task_date >= public.race_today() and public.in_race(task_date));
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_admin() and task_date >= public.race_today());

create policy quotes_read on public.quotes for select to authenticated using (quote_date <= public.race_today() or public.is_admin());
create policy quotes_insert on public.quotes for insert to authenticated with check (public.is_admin() and quote_date >= public.race_today());
create policy quotes_update on public.quotes for update to authenticated
  using (public.is_admin() and quote_date >= public.race_today()) with check (public.is_admin() and quote_date >= public.race_today());
create policy quotes_delete on public.quotes for delete to authenticated using (public.is_admin() and quote_date >= public.race_today());

create policy completions_read on public.completions for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- no insert/update/delete policies: completions change only through toggle_task()
