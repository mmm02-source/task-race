-- Official game time = Mecca (KSA), UTC+3, no daylight saving.
-- Only unreleased task windows are rebuilt (_sync_all never touches released ones or completions).
update public.game_config set timezone = 'Asia/Riyadh' where id = 1 and timezone is distinct from 'Asia/Riyadh';
select public._sync_all();
