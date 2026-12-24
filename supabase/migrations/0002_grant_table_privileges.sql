-- FYG (Find Your Game) — Fix table-level privileges for RLS-protected tables
-- Run this in Supabase Dashboard -> SQL Editor -> New query.
--
-- Why: Newer Supabase projects / stricter schema defaults do not always grant
-- table-level privileges to `authenticated` automatically. PostgreSQL checks
-- table GRANTs before evaluating Row Level Security (RLS) policies; without
-- them, requests fail with "permission denied for table profiles" (code 42501).

grant usage on schema public to anon, authenticated, service_role;

-- Profiles (RLS restricts every row to auth.uid() = id)
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

-- User library tables (RLS restricts every row to auth.uid() = user_id)
grant select, insert, update, delete on public.user_games to authenticated;
grant select, insert, update, delete on public.custom_collections to authenticated;
grant select, insert, update, delete on public.collection_games to authenticated;
grant select, insert, update, delete on public.user_seed_games to authenticated;

grant all on public.user_games to service_role;
grant all on public.custom_collections to service_role;
grant all on public.collection_games to service_role;
grant all on public.user_seed_games to service_role;

-- Ensure anon cannot read or write private user tables directly
revoke all on public.profiles from anon;
revoke all on public.user_games from anon;
revoke all on public.custom_collections from anon;
revoke all on public.collection_games from anon;
revoke all on public.user_seed_games from anon;

-- Ensure future tables created in SQL Editor / migrations stay accessible as needed
-- and backfill profiles for any auth.users row missing a profile row.
insert into public.profiles (id, username, display_name)
select
  u.id,
  left(
    case
      when char_length(regexp_replace(lower(coalesce(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1))), '[^a-z0-9_]', '', 'g')) >= 3
        then regexp_replace(lower(coalesce(u.raw_user_meta_data ->> 'username', split_part(u.email, '@', 1))), '[^a-z0-9_]', '', 'g')
      else 'player'
    end,
    18
  ) || '_' || substr(replace(u.id::text, '-', ''), 1, 5),
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1))
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
