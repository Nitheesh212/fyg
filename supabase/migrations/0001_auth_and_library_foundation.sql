-- FYG (Find Your Game) — Phase 1: Auth, Profiles & User Library Foundation
-- Run this migration in your Supabase Dashboard -> SQL Editor -> New query.

create extension if not exists pgcrypto;

-- 1. User profiles (unique case-insensitive username, display name, avatar, short bio)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  display_name text not null default '',
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[a-z0-9_]{3,24}$')
);

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

-- 2. Future user-specific game library table (owner-isolated)
create table if not exists public.user_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_slug text not null,
  status text not null check (status in ('playing', 'played', 'completed', 'want_to_play')),
  is_favourite boolean not null default false,
  personal_rating smallint check (personal_rating between 1 and 10),
  personal_note text not null default '' check (char_length(personal_note) <= 2000),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, game_slug)
);

-- 3. Custom collections / shelves
create table if not exists public.custom_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.collection_games (
  collection_id uuid not null references public.custom_collections(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  game_slug text not null,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (collection_id, game_slug)
);

-- 4. User taste seed games
create table if not exists public.user_seed_games (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_slug text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, game_slug)
);

-- 5. Shared updated_at trigger
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists user_games_updated_at on public.user_games;
create trigger user_games_updated_at
  before update on public.user_games
  for each row execute function public.handle_updated_at();

drop trigger if exists custom_collections_updated_at on public.custom_collections;
create trigger custom_collections_updated_at
  before update on public.custom_collections
  for each row execute function public.handle_updated_at();

-- 6. Auto-create profile when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base_username text;
  final_username text;
begin
  base_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)),
    '[^a-z0-9_]',
    '',
    'g'
  ));
  if char_length(base_username) < 3 then
    base_username := 'player';
  end if;
  base_username := left(base_username, 18);
  final_username := base_username;

  if exists (select 1 from public.profiles where lower(username) = final_username) then
    final_username := base_username || '_' || substr(replace(new.id::text, '-', ''), 1, 5);
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    final_username,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), final_username)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 7. Row Level Security (strictly isolated per user)
alter table public.profiles enable row level security;
alter table public.user_games enable row level security;
alter table public.custom_collections enable row level security;
alter table public.collection_games enable row level security;
alter table public.user_seed_games enable row level security;

create policy "Users can view own profile"
  on public.profiles for select using (auth.uid() = id);
create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can insert own profile"
  on public.profiles for insert with check (auth.uid() = id);

create policy "Users manage own games"
  on public.user_games for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own collections"
  on public.custom_collections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own collection items"
  on public.collection_games for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.custom_collections c
      where c.id = collection_id and c.user_id = auth.uid()
    )
  );

create policy "Users manage own seed games"
  on public.user_seed_games for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 8. Public avatars storage bucket (each user may write only inside /<uid>/...)
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "Anyone can view avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Users upload own avatar"
  on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users update own avatar"
  on storage.objects for update
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users delete own avatar"
  on storage.objects for delete
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
