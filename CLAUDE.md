# سباق الثلاثين يومًا — 30-day team task race

A live multiplayer website: ~100–160 participants sign in with a **name + password**, tick off daily
tasks for 30 days, and their pixel-art runner moves along a shared race track. One or more
**controllers** (role `admin`) manage tasks, quotes, settings and accounts and see analytics.

The owner has **no coding experience**. Do all technical work yourself; when they must act, give one
step at a time with the exact link, button and what they will see. Never ask them to paste passwords,
tokens or secret keys into the chat.

## Architecture

| Part | Where | Notes |
|---|---|---|
| Website (static) | this repo → GitHub Pages | `index.html` (all UI + logic), `config.js`, `vendor/supabase.js`, `avatars/*.webp` |
| Database + auth | Supabase project `pwklvegccbcutaypnesd` (Free plan) | Postgres + RLS + security-definer RPCs; Supabase Auth |
| Deploy | `.github/workflows/deploy.yml` | push to `main` → live site; push to `preview` → `/preview/` |

- **No build step.** Plain HTML/CSS/JS, Arabic (Fusha), RTL. `vendor/supabase.js` is supabase-js v2 UMD.
- `config.js` holds only the **public** project URL and **publishable** key. Never put a service-role
  key, secret key, database password or any admin password in this repo.
- **Live mode** (published site): `LIVE = true` when config + supabase-js are loaded.
  **Demo mode** (`?demo`, only on `localhost`/`127.0.0.1`): the original offline prototype with sample
  accounts kept in that browser's localStorage. It is for local design checks only and can never be
  switched on on the published site. If the live connection fails on the public site, an error message
  is shown instead (never the demo).
- The same render code serves both modes: it draws from the store shape
  `ST = {settings, users, tasks, quotes, comps}`; in live mode `applyState()` fills it from the
  `app_state` RPC. Players' race lanes come from server standings (`LV.standings` → `rankLanes`).
- **Sync = polling, not Realtime** (keeps far below free limits): players call `race_standings` every
  30 s and the full `app_state` every 5 min, on tab focus and at day change; controllers reload
  `app_state` every 60 s. Time comes from the server (`SKEW`), so device clocks cannot cheat.

## Login without e-mail

Participants never give an e-mail. `register(name, password)` (RPC, callable signed-out) creates a
pre-confirmed Supabase Auth user whose login id is an internal, non-deliverable identifier
`u<sha256(normalised name)[:32]>@players.race.invalid` (`player_email()` / `login_email()`).
No e-mail is ever sent or verified. Passwords are bcrypt-hashed by Postgres/Supabase Auth.
Usernames are unique case-/space-insensitively (`username_key`). Sign-ups are throttled to 150/min.

## Database (schema `public`)

- `settings` (single row id=1): `race_start_date`, `timezone` (default `Asia/Dubai`), `track_length`,
  `unique_avatars`. Start date/timezone are locked once any completion exists (`guard_settings`).
- `profiles`: `id` → `auth.users`, `username`, `username_key` (unique), `avatar` (grey|black|pink|green,
  several players may share one), `role` (player|admin), `created_at`, `last_active`.
- `tasks`: `id`, `task_date`, `title`, `description`, `points` (1–1000), `type` (REGULAR|BONUS).
- `quotes`: `quote_date` (PK), `text`, `author`.
- `completions`: PK (`user_id`, `task_id`) — **the primary key makes duplicate points impossible**.
  Steps = sum of points of completed tasks; position/finish computed by `_standings()`.

Key functions (all `security definer`, `set search_path = ''`, each checks the caller itself):
`app_state`, `race_standings`, `toggle_task` (only for **today's** task by server date in the race
timezone; insert … on conflict do nothing / delete), `set_avatar`, `register`, `login_email`,
admin-only (`_require_admin()`): `admin_set_password`, `admin_update_user`, `admin_delete_user`,
`admin_reset`. Tasks/quotes/settings are written by controllers through table grants + RLS
(players: read-only, only dates ≤ today).

Security pattern for every **new** function: `security definer set search_path = ''`, then
`revoke all on function … from public, anon, authenticated;` and grant execute only to the role that
needs it. Every table has RLS enabled; grants are explicit and minimal. Re-run Supabase's advisors
(security + performance) after schema changes. The remaining "security definer callable" warnings are
intentional (these RPCs are the API and check permissions internally).

## Migrations — protect live data

All schema changes live in `supabase/migrations/` (applied in filename order, also recorded in
Supabase's migration history). Rules:

1. **Additive and non-destructive only.** Add columns (with defaults), tables, functions; use
   `create or replace function`, `alter policy`. Never `drop table`, `truncate`, `delete from` live
   tables, reset points, or recreate the database.
2. Never delete or modify participant accounts, completions, points, positions or history as part of
   a website update. Participants must never need to register again.
3. Changes must stay **backward compatible** with the currently published `index.html` (the live site
   and `/preview/` both talk to the same database).
4. Write the migration file here first, apply it with the Supabase connector's `apply_migration`,
   then commit. Check the result with a read-only query.
5. `admin_reset` exists for the controller UI only; never call it from code or migrations.

## Deploy, preview and rollback

- **Live:** commit to `main` → GitHub Actions "Deploy website" → GitHub Pages (same URL forever).
- **Preview:** push the change to the `preview` branch first → appears at `<site>/preview/` (not
  indexed). It uses the **real** database, so test with throwaway test accounts and remove them after.
  Locally you can also run `python3 -m http.server` in this folder and open `/?demo` for the offline demo.
- When the owner approves, merge `preview` into `main`.
- Changes to `.github/workflows/` cannot be previewed (the preview is always built by main's workflow);
  keep `upload-pages-artifact@v3` with `deploy-pages@v4` (v4 of the upload action broke deployment).
- **Rollback:** `git revert <commit>` on `main` (history is kept; never force-push `main`).

## Design rules (do not change unless asked)

Brand colours: cream background, orange `--brand`, rust, gold; quote «فَاسْتَبِقُوا الْخَيْرَاتِ» (البقرة ١٤٨).
Arabic Fusha everywhere, RTL. Four pixel-art runners (`avatars/runner-*.webp`) with their animations,
the race track, login/avatar screens, daily and bonus task lists, day chips with history, lock line,
countdown, controller dashboard (overview, tasks, analytics with CSV, settings, account management).
Keep phone and desktop layouts working (test at 390 px and 1280 px).

## Operations

- Make a controller: the person registers normally on the site, then run
  `update public.profiles set role = 'admin' where username = '<name>';`
- Race start date / timezone: controller → الإعدادات (locked after the first completion).
- Free-plan limits (Supabase Free): 500 MB database, 5 GB egress, project **pauses after 7 days with no
  activity** (restore free from the dashboard). Expected use for 160 players × 30 days: a few MB of
  data and well under 1 GB egress. No paid features are used; do not enable any.
- Supabase Auth sign-in rate limit is per IP; if many people sign in on the same Wi-Fi, raise it for
  free in Dashboard → Authentication → Rate Limits.
