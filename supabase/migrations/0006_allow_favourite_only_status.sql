-- FYG — Allow Favourite-only games without assigning "Want to Play" or any play status
-- Run this in Supabase Dashboard -> SQL Editor -> New query.

alter table public.user_games
  drop constraint if exists user_games_status_check;

alter table public.user_games
  add constraint user_games_status_check
  check (status in ('playing', 'played', 'completed', 'want_to_play', 'playing_completed', 'favourite'));

notify pgrst, 'reload schema';
