-- Usernames are how friends find each other in the community: "Max" and "max" must not both exist.
-- Applied manually via SQL editor on 2026-12-05 after a duplicate check returned no rows (issue #27).
create unique index if not exists profiles_username_lower_key on public.profiles (lower(username));
