-- login_email must run with its owner's rights: anon cannot execute player_email directly.
-- It only maps a username to the internal non-email login identifier (u<hash>@players.race.invalid).
alter function public.login_email(text) security definer;
