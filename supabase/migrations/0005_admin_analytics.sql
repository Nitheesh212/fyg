-- Private Admin Analytics Foundation for FYG
-- Run this once in Supabase -> SQL Editor -> New query, then insert YOUR admin email:
--   insert into public.admin_emails (email) values ('you@example.com') on conflict do nothing;

-- 1. Admin allowlist (strictly hidden from browser clients)
create table if not exists public.admin_emails (
  email text primary key,
  created_at timestamptz not null default now()
);

alter table public.admin_emails enable row level security;
revoke all on table public.admin_emails from public, anon, authenticated;

-- 2. Lightweight anonymous visit log (no cookies, no IP addresses, no PII)
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visitor_session text not null,
  path text not null,
  referrer_host text,
  visited_at timestamptz not null default now()
);

create index if not exists idx_site_visits_visited_at on public.site_visits (visited_at desc);
create index if not exists idx_site_visits_path on public.site_visits (path);

alter table public.site_visits enable row level security;
revoke all on table public.site_visits from public, anon, authenticated;

-- 3. Public write-only RPC to record a single page view
create or replace function public.record_page_visit(
  p_session text,
  p_path text,
  p_referrer text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_path text;
  clean_session text;
  clean_ref text;
begin
  clean_path := left(coalesce(nullif(trim(p_path), ''), '/'), 120);
  if left(clean_path, 1) <> '/' then
    clean_path := '/' || clean_path;
  end if;
  -- Never track admin page itself
  if clean_path like '/admin%' then
    return;
  end if;

  clean_session := left(coalesce(nullif(trim(p_session), ''), 'anon'), 64);
  clean_ref := nullif(left(trim(coalesce(p_referrer, '')), 120), '');

  insert into public.site_visits (visitor_session, path, referrer_host)
  values (clean_session, clean_path, clean_ref);
end;
$$;

revoke all on function public.record_page_visit(text, text, text) from public;
grant execute on function public.record_page_visit(text, text, text) to anon, authenticated;

-- 4. Helper RPC so UI can quietly know whether the current user is an admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_emails ae
    where lower(ae.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 5. Admin-only aggregate analytics RPC (enforced strictly inside PostgreSQL)
create or replace function public.get_admin_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  is_allowed boolean;
  result jsonb;
begin
  select exists (
    select 1
    from public.admin_emails ae
    where lower(ae.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  ) into is_allowed;

  if not coalesce(is_allowed, false) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'summary', jsonb_build_object(
      'total_users', (select count(*) from auth.users),
      'total_logs', (select count(*) from public.user_games),
      'unique_games_logged', (select count(distinct game_slug) from public.user_games),
      'visits_today', (select count(*) from public.site_visits where visited_at >= date_trunc('day', now())),
      'visits_7d', (select count(*) from public.site_visits where visited_at >= now() - interval '7 days'),
      'visits_30d', (select count(*) from public.site_visits where visited_at >= now() - interval '30 days'),
      'unique_visitors_7d', (select count(distinct visitor_session) from public.site_visits where visited_at >= now() - interval '7 days'),
      'unique_visitors_30d', (select count(distinct visitor_session) from public.site_visits where visited_at >= now() - interval '30 days')
    ),
    'daily_visits', coalesce((
      select jsonb_agg(row_to_json(d) order by d.day asc)
      from (
        select
          to_char(gs.day, 'YYYY-MM-DD') as day,
          coalesce(count(sv.id), 0)::int as visits,
          coalesce(count(distinct sv.visitor_session), 0)::int as unique_visitors
        from generate_series(
          date_trunc('day', now()) - interval '13 days',
          date_trunc('day', now()),
          interval '1 day'
        ) as gs(day)
        left join public.site_visits sv
          on date_trunc('day', sv.visited_at) = gs.day
        group by gs.day
      ) d
    ), '[]'::jsonb),
    'top_pages', coalesce((
      select jsonb_agg(row_to_json(p))
      from (
        select path, count(*)::int as views
        from public.site_visits
        where visited_at >= now() - interval '30 days'
        group by path
        order by count(*) desc
        limit 8
      ) p
    ), '[]'::jsonb),
    'top_referrers', coalesce((
      select jsonb_agg(row_to_json(r))
      from (
        select
          coalesce(referrer_host, 'Direct') as source,
          count(*)::int as visits
        from public.site_visits
        where visited_at >= now() - interval '30 days'
        group by coalesce(referrer_host, 'Direct')
        order by count(*) desc
        limit 6
      ) r
    ), '[]'::jsonb),
    'status_breakdown', coalesce((
      select jsonb_agg(row_to_json(s) order by s.count desc)
      from (
        select status, count(*)::int as count
        from public.user_games
        group by status
      ) s
    ), '[]'::jsonb),
    'top_games', coalesce((
      select jsonb_agg(row_to_json(g))
      from (
        select
          game_slug,
          count(*)::int as log_count,
          count(*) filter (where is_favourite)::int as fav_count,
          round(avg(personal_rating)::numeric, 1) as avg_rating
        from public.user_games
        group by game_slug
        order by count(*) desc, max(updated_at) desc
        limit 12
      ) g
    ), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(row_to_json(u_row))
      from (
        select
          coalesce(p.username, 'member') as username,
          coalesce(nullif(p.display_name, ''), p.username, 'Member') as display_name,
          count(ug.game_slug)::int as games_logged,
          max(ug.updated_at) as last_log_at,
          u.created_at,
          u.last_sign_in_at
        from auth.users u
        left join public.profiles p on p.id = u.id
        left join public.user_games ug on ug.user_id = u.id
        group by p.username, p.display_name, u.created_at, u.last_sign_in_at
        order by u.last_sign_in_at desc nulls last, u.created_at desc
        limit 50
      ) u_row
    ), '[]'::jsonb),
    'recent_logs', coalesce((
      select jsonb_agg(row_to_json(l))
      from (
        select
          coalesce(p.username, 'member') as username,
          ug.game_slug,
          ug.status,
          ug.personal_rating,
          ug.updated_at
        from public.user_games ug
        left join public.profiles p on p.id = ug.user_id
        order by ug.updated_at desc
        limit 20
      ) l
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_admin_analytics() from public, anon;
grant execute on function public.get_admin_analytics() to authenticated;

notify pgrst, 'reload schema';
