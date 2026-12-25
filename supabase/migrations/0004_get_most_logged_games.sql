-- Read-only aggregate RPC returning the most logged games across FYG shelves.
-- Exposes ONLY (game_slug, log_count) — never user IDs, notes, ratings, or profile data.
create or replace function public.get_most_logged_games(max_results integer default 12)
returns table (
  game_slug text,
  log_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    ug.game_slug,
    count(*)::bigint as log_count
  from public.user_games ug
  group by ug.game_slug
  order by count(*) desc, max(ug.updated_at) desc
  limit least(greatest(coalesce(max_results, 12), 1), 50);
$$;

revoke all on function public.get_most_logged_games(integer) from public;
grant execute on function public.get_most_logged_games(integer) to anon, authenticated;

notify pgrst, 'reload schema';
