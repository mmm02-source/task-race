-- ════════════════════════════════════════════════════════════════════════════
-- DIMA v2 — core game model (additive: the v1 tables stay untouched)
--   * game_config         one row: dates, official timezone, registration, pause, final results
--   * avatars             controller-managed avatar list (players keep disabled avatars)
--   * task_templates      daily habits, weekly challenges, bonus tasks
--   * task_instances      one row per released occurrence (content + points snapshot, own deadline)
--   * task_completions    (player, instance) primary key → a task can never count twice
--   * player_scores       derived points cache (recomputed exactly on every change)
--   * achievements / player_achievements / achievement_events
--   * pairs / pair_members / pair_invites, registration_invites
--   * celebration_messages, site_config (+ versions), admin_audit, client_errors, backup_log
-- Security model: deny by default. Clients get NO direct table access; everything goes through
-- security-definer RPCs that check the caller. Controller functions require role 'admin' AND a
-- two-factor (aal2) session.
-- ════════════════════════════════════════════════════════════════════════════

-- ── clock (an offset exists ONLY for the test project; production keeps it at 0) ──
create table public._clock (id int primary key default 1 check (id = 1), offset_interval interval not null default '0');
insert into public._clock default values;

create function public._now() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select now() + coalesce((select offset_interval from public._clock where id = 1), interval '0')
$$;

-- ── game configuration ─────────────────────────────────────────────────────
create table public.game_config (
  id int primary key default 1 check (id = 1),
  start_date date not null default date '2026-12-19',
  last_release_date date not null default date '2027-02-07',
  timezone text not null default 'Africa/Cairo',
  registration_mode text not null default 'open' check (registration_mode in ('open', 'invite', 'closed')),
  paused_since timestamptz,
  maintenance boolean not null default false,
  finalized_at timestamptz,
  final_snapshot jsonb,
  updated_at timestamptz not null default now(),
  check (last_release_date >= start_date)
);
insert into public.game_config default values;

create function public.game_tz() returns text
language sql stable security definer set search_path = '' as $$ select timezone from public.game_config where id = 1 $$;

create function public.game_today() returns date
language sql stable security definer set search_path = '' as $$
  select (public._now() at time zone c.timezone)::date from public.game_config c where c.id = 1
$$;

-- 00:00 of a calendar day in the official timezone (DST-safe)
create function public.day_start(d date) returns timestamptz
language sql stable security definer set search_path = '' as $$ select (d::timestamp at time zone public.game_tz()) $$;

-- ── profiles: new columns ──────────────────────────────────────────────────
alter table public.profiles
  add column if not exists display_name text check (display_name is null or char_length(display_name) between 2 and 24),
  add column if not exists mode text check (mode in ('individual', 'pair')),
  add column if not exists disabled boolean not null default false,
  add column if not exists onboarded_at timestamptz;
-- controller = role admin + two-factor (aal2) session. Used by every privileged function and policy.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.disabled)
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- ── avatars ────────────────────────────────────────────────────────────────
create table public.avatars (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  image_url text not null check (image_url ~ '^(avatars/|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/)[A-Za-z0-9/_.-]+$'),
  sort int not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.avatars (id, image_url, sort, enabled) values
  ('grey',          'avatars/runner-grey.webp',    1, true),
  ('pink',          'avatars/runner-pink.webp',    2, true),
  ('hijab-tan',     'avatars/hijab-tan.webp',      3, true),
  ('hijab-taupe',   'avatars/hijab-taupe.webp',    4, true),
  ('niqab-black',   'avatars/niqab-black.webp',    5, true),
  ('niqab-glasses', 'avatars/niqab-glasses.webp',  6, true),
  ('niqab-veil',    'avatars/niqab-veil.webp',     7, true),
  ('niqab-white',   'avatars/niqab-white.webp',    8, true),
  ('black',         'avatars/runner-black.webp',  90, false),   -- retired, kept for anyone who chose it
  ('green',         'avatars/runner-green.webp',  91, false);
alter table public.profiles drop constraint if exists profiles_avatar_check;
alter table public.profiles add constraint profiles_avatar_fk foreign key (avatar) references public.avatars (id);

-- ── tasks ──────────────────────────────────────────────────────────────────
create table public.task_templates (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('daily', 'weekly', 'bonus')),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  icon_url text check (icon_url is null or icon_url ~ '^(icons/|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/)[A-Za-z0-9/_.-]+$'),
  start_date date not null,
  end_date date,
  opens_at timestamptz,
  closes_at timestamptz,
  points int not null default 10 check (points between 1 and 1000),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (kind <> 'bonus' or (opens_at is not null and closes_at is not null and closes_at > opens_at)),
  check (kind = 'bonus' or points = 10)
);

create table public.task_instances (
  id bigint generated always as identity primary key,
  template_id bigint not null references public.task_templates (id),
  kind text not null check (kind in ('daily', 'weekly', 'bonus')),
  assigned_date date not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  title text not null,
  description text not null default '',
  icon_url text,
  points int not null check (points between 1 and 1000),
  sort int not null default 0,
  unique (template_id, assigned_date),
  check (closes_at > opens_at)
);
create index task_instances_date_idx on public.task_instances (assigned_date);
create index task_instances_opens_idx on public.task_instances (opens_at);

create table public.task_completions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  instance_id bigint not null references public.task_instances (id),
  completed_at timestamptz not null default now(),
  primary key (user_id, instance_id)
);
create index task_completions_instance_idx on public.task_completions (instance_id);

create table public.player_scores (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  points int not null default 0,
  updated_at timestamptz not null default now()
);

create sequence public.board_version;   -- bumped on every score change; lock-free, so no hot row

-- ── achievements ───────────────────────────────────────────────────────────
create table public.achievements (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 400),
  image_url text check (image_url is null or image_url ~ '^(icons/|achievements/|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/)[A-Za-z0-9/_.-]+$'),
  condition text not null check (condition in ('first_task', 'streak', 'total_tasks', 'total_points', 'perfect_week',
                                                'weekly_count', 'bonus_count', 'habit_count', 'pair_points', 'game_complete')),
  threshold int not null default 1 check (threshold between 1 and 100000),
  habit_template_id bigint references public.task_templates (id),
  category text not null default '' check (char_length(category) <= 40),
  sort int not null default 0,
  active boolean not null default true,
  show_locked boolean not null default true,
  locked_hint text not null default '' check (char_length(locked_hint) <= 200),
  unlock_message text not null default '' check (char_length(unlock_message) <= 300),
  celebration_title text not null default '' check (char_length(celebration_title) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (condition <> 'habit_count' or habit_template_id is not null)
);
create table public.player_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id bigint not null references public.achievements (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
create table public.achievement_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id bigint not null references public.achievements (id),
  event text not null check (event in ('grant', 'revoke')),
  at timestamptz not null default now()
);

-- ── pairs ──────────────────────────────────────────────────────────────────
create table public.pairs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create table public.pair_members (
  pair_id uuid not null references public.pairs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (pair_id, user_id)
);
create unique index pair_members_one_pair_per_player on public.pair_members (user_id);
create table public.pair_invites (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  pair_id uuid not null references public.pairs (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'used', 'cancelled')),
  requested_by uuid references public.profiles (id) on delete set null,
  requested_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index pair_invites_one_active on public.pair_invites (pair_id) where status = 'active';

create table public.registration_invites (
  code text primary key check (code ~ '^[A-Z2-9]{8}$'),
  uses_left int not null default 1 check (uses_left >= 0),
  note text not null default '' check (char_length(note) <= 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── content, messages, operations ──────────────────────────────────────────
create table public.celebration_messages (
  id bigint generated always as identity primary key,
  kind text not null default 'streak' check (kind in ('streak')),
  milestone int check (milestone is null or milestone between 1 and 1000),
  text text not null check (char_length(text) between 1 and 200),
  enabled boolean not null default true,
  sort int not null default 0
);
insert into public.celebration_messages (milestone, text, sort) values
  (null, 'ما شاء الله! {streak} أيام من الاستمرار', 1),
  (3, 'أول ثمرة يا {player_name}! {streak} أيام متتالية', 2);

-- key = 'content' (texts), 'appearance' (design tokens), 'layout', 'quotes'
create table public.site_config (
  key text primary key check (key in ('content', 'appearance', 'layout', 'quotes')),
  draft jsonb not null default '{}'::jsonb,
  published jsonb not null default '{}'::jsonb,
  draft_updated_at timestamptz,
  published_at timestamptz
);
insert into public.site_config (key) values ('content'), ('appearance'), ('layout'), ('quotes');
create table public.site_config_versions (
  id bigint generated always as identity primary key,
  snapshot jsonb not null,
  note text not null default '',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.admin_audit (
  id bigint generated always as identity primary key,
  actor uuid references public.profiles (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create table public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  detail text not null default '' check (char_length(detail) <= 300),
  at timestamptz not null default now()
);
create table public.backup_log (
  id bigint generated always as identity primary key,
  ok boolean not null,
  size_bytes bigint,
  note text not null default '',
  at timestamptz not null default now()
);

-- ── deny by default ────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['_clock','game_config','avatars','task_templates','task_instances','task_completions','player_scores',
    'achievements','player_achievements','achievement_events','pairs','pair_members','pair_invites','registration_invites',
    'celebration_messages','site_config','site_config_versions','admin_audit','client_errors','backup_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
  end loop;
end $$;
revoke all on sequence public.board_version from anon, authenticated, public;
-- v1 tables: no longer needed by any client once v2 is live; keep them readable as before (no change here).
