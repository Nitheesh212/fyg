import { ArrowLeft, ArrowUpRight, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { SHELF_STATUS_META, ShelfStatus } from '../types/game';

interface AnalyticsPayload {
  summary: {
    total_users: number;
    total_logs: number;
    unique_games_logged: number;
    visits_today: number;
    visits_7d: number;
    visits_30d: number;
    unique_visitors_7d: number;
    unique_visitors_30d: number;
  };
  daily_visits: Array<{ day: string; visits: number; unique_visitors: number }>;
  top_pages: Array<{ path: string; views: number }>;
  top_referrers: Array<{ source: string; visits: number }>;
  status_breakdown: Array<{ status: string; count: number }>;
  top_games: Array<{
    game_slug: string;
    log_count: number;
    fav_count: number;
    avg_rating: number | null;
  }>;
  users: Array<{
    username: string;
    display_name: string;
    games_logged: number;
    last_log_at: string | null;
    created_at: string;
    last_sign_in_at: string | null;
  }>;
  recent_logs: Array<{
    username: string;
    game_slug: string;
    status: string;
    personal_rating: number | null;
    updated_at: string;
  }>;
}

function formatRelative(iso: string | null): string {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}

function formatShortDay(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  return `${parts[1]}/${parts[2]}`;
}

function formatSlug(slug: string): string {
  return slug
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function statusLabel(status: string): string {
  const meta = SHELF_STATUS_META[status as ShelfStatus];
  return meta ? meta.label : status;
}

export function AdminDashboardPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!supabase || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_admin_analytics');
      if (rpcError) {
        if (rpcError.code === '42501') {
          setForbidden(true);
        } else {
          setError(rpcError.message);
        }
        setData(null);
      } else if (rpcData) {
        setData(rpcData as AnalyticsPayload);
        setLastUpdated(new Date());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      void loadAnalytics();
    }
  }, [authLoading, loadAnalytics]);

  if (authLoading || (loading && !data && !forbidden && !error)) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="flex items-center gap-2.5 text-[#8e8d8a]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="font-mono text-[11px] tracking-[0.14em] uppercase">
            Loading analytics
          </span>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="max-w-md border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
          <Lock className="mx-auto h-5 w-5 text-[#787672]" strokeWidth={1.6} />
          <h1 className="mt-4 font-serif text-[32px] leading-tight text-[#eae8e3]">
            Sign in required
          </h1>
          <p className="mt-2.5 text-[13px] leading-relaxed text-[#8e8d8a]">
            This analytics dashboard is restricted to the site administrator.
          </p>
          <Link
            to="/auth"
            className="mt-6 inline-block rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (forbidden) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="max-w-md border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
          <Lock className="mx-auto h-5 w-5 text-[#787672]" strokeWidth={1.6} />
          <h1 className="mt-4 font-serif text-[32px] leading-tight text-[#eae8e3]">
            Admin access only
          </h1>
          <p className="mt-2.5 text-[13px] leading-relaxed text-[#8e8d8a]">
            Your account does not have permission to view site analytics.
          </p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
          >
            Return home
          </Link>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="max-w-lg border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
          <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
            Analytics Setup Needed
          </p>
          <h1 className="mt-3 font-serif text-[30px] leading-tight text-[#eae8e3]">
            Unable to load analytics
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-[#8e8d8a]">
            {error || 'Run supabase/migrations/0005_admin_analytics.sql and add your email to public.admin_emails.'}
          </p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} />
            Retry
          </button>
        </div>
      </main>
    );
  }

  const maxDailyVisits = Math.max(1, ...data.daily_visits.map((d) => d.visits));
  const totalStatusCount = Math.max(
    1,
    data.status_breakdown.reduce((sum, s) => sum + s.count, 0)
  );
  const activeDay = hoveredDay
    ? data.daily_visits.find((d) => d.day === hoveredDay)
    : null;

  return (
    <main className="min-h-screen pt-24 pb-28">
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#eae8e3]/[0.08] pb-8">
          <div>
            <Link
              to="/profile"
              className="inline-flex items-center gap-1.5 text-[12px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
              Profile
            </Link>
            <p className="mt-4 font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Private · Site Analytics
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.4rem,4.6vw,3.6rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              Archive pulse
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {lastUpdated && (
              <span className="font-mono text-[10px] tracking-[0.1em] text-[#787672] uppercase">
                Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAnalytics()}
              className="inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.16] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.6} />
              Refresh
            </button>
          </div>
        </header>

        {/* KPI Cards */}
        <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Total Users', value: data.summary.total_users },
            { label: 'Games Logged', value: data.summary.total_logs },
            { label: 'Unique Titles', value: data.summary.unique_games_logged },
            { label: 'Visits Today', value: data.summary.visits_today },
            { label: 'Visits (7d)', value: data.summary.visits_7d },
            { label: 'Visitors (7d)', value: data.summary.unique_visitors_7d },
          ].map((stat) => (
            <div
              key={stat.label}
              className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] px-4 py-4"
            >
              <p className="font-mono text-[10px] tracking-[0.12em] text-[#787672] uppercase">
                {stat.label}
              </p>
              <p className="mt-2 font-serif text-[34px] leading-none tabular-nums text-[#eae8e3]">
                {stat.value.toLocaleString()}
              </p>
            </div>
          ))}
        </section>

        {/* 14-day Visits Chart + Status Breakdown */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                  Page Views · Last 14 Days
                </p>
                <p className="mt-1 text-[12.5px] text-[#8e8d8a]">
                  {data.summary.visits_30d.toLocaleString()} views ·{' '}
                  {data.summary.unique_visitors_30d.toLocaleString()} unique sessions (30d)
                </p>
              </div>
              {activeDay && (
                <span className="font-mono text-[11px] tabular-nums text-[#eae8e3]">
                  {formatShortDay(activeDay.day)}: {activeDay.visits} views · {activeDay.unique_visitors} unique
                </span>
              )}
            </div>

            <div className="mt-6 flex h-44 items-end gap-1.5 sm:gap-2.5">
              {data.daily_visits.map((day) => {
                const heightPct = Math.max(
                  day.visits > 0 ? 6 : 2,
                  Math.round((day.visits / maxDailyVisits) * 100)
                );
                const isHovered = hoveredDay === day.day;
                return (
                  <div
                    key={day.day}
                    onMouseEnter={() => setHoveredDay(day.day)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full transition-colors ${
                        day.visits === 0
                          ? 'bg-[#eae8e3]/[0.08]'
                          : isHovered
                            ? 'bg-[#eae8e3]'
                            : 'bg-[#eae8e3]/55'
                      }`}
                    />
                    <span className="font-mono text-[9px] tabular-nums text-[#787672]">
                      {formatShortDay(day.day)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-4">
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Shelf Status Breakdown
            </p>
            {data.status_breakdown.length === 0 ? (
              <p className="mt-6 text-[13px] text-[#787672]">No logs yet.</p>
            ) : (
              <ul className="mt-5 space-y-4">
                {data.status_breakdown.map((row) => {
                  const pct = Math.round((row.count / totalStatusCount) * 100);
                  return (
                    <li key={row.status}>
                      <div className="flex items-baseline justify-between text-[12px]">
                        <span className="text-[#eae8e3]/90">{statusLabel(row.status)}</span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[#8e8d8a]">
                          {row.count} · {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-[#eae8e3]/[0.08]">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full bg-[#eae8e3]/75"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Top Pages + Referrers + Most Logged Games */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-4">
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Top Pages (30d)
            </p>
            {data.top_pages.length === 0 ? (
              <p className="mt-5 text-[12.5px] text-[#787672]">
                Visit tracking starts once 0005 SQL is installed.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#eae8e3]/[0.06]">
                {data.top_pages.map((p) => (
                  <li key={p.path} className="flex items-center justify-between gap-3 py-2.5 text-[12.5px]">
                    <span className="truncate font-mono text-[11px] text-[#eae8e3]/90">
                      {p.path}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#8e8d8a]">
                      {p.views}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-7 font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Top Referrers (30d)
            </p>
            {data.top_referrers.length === 0 ? (
              <p className="mt-3 text-[12.5px] text-[#787672]">No referrer data yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[#eae8e3]/[0.06]">
                {data.top_referrers.map((r) => (
                  <li key={r.source} className="flex items-center justify-between gap-3 py-2 text-[12.5px]">
                    <span className="truncate text-[#eae8e3]/85">{r.source}</span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#8e8d8a]">
                      {r.visits}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-8">
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Most Logged Games
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#eae8e3]/[0.08] font-mono text-[10px] tracking-[0.1em] text-[#787672] uppercase">
                    <th className="pb-2.5 pr-4 font-normal">Game</th>
                    <th className="pb-2.5 px-3 text-right font-normal">Logs</th>
                    <th className="pb-2.5 px-3 text-right font-normal">Favs</th>
                    <th className="pb-2.5 pl-3 text-right font-normal">Avg Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eae8e3]/[0.06]">
                  {data.top_games.map((g) => (
                    <tr key={g.game_slug} className="hover:bg-[#eae8e3]/[0.02]">
                      <td className="py-2.5 pr-4">
                        <Link
                          to={`/games/${g.game_slug}`}
                          className="inline-flex items-center gap-1.5 text-[#eae8e3] transition-opacity hover:opacity-75"
                        >
                          <span>{formatSlug(g.game_slug)}</span>
                          <ArrowUpRight className="h-3 w-3 text-[#787672]" strokeWidth={1.6} />
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#eae8e3]">
                        {g.log_count}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8e8d8a]">
                        {g.fav_count}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-[#8e8d8a]">
                        {g.avg_rating !== null ? `${g.avg_rating}/10` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Registered Users + Recent Logs */}
        <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-6">
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Registered Users ({data.users.length})
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#eae8e3]/[0.08] font-mono text-[10px] tracking-[0.1em] text-[#787672] uppercase">
                    <th className="pb-2.5 pr-3 font-normal">User</th>
                    <th className="pb-2.5 px-2 text-right font-normal">Logs</th>
                    <th className="pb-2.5 px-2 text-right font-normal">Last Log</th>
                    <th className="pb-2.5 pl-2 text-right font-normal">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eae8e3]/[0.06]">
                  {data.users.map((u, idx) => (
                    <tr key={`${u.username}-${idx}`} className="hover:bg-[#eae8e3]/[0.02]">
                      <td className="py-2.5 pr-3">
                        <p className="text-[#eae8e3]">{u.display_name}</p>
                        <p className="font-mono text-[10px] text-[#787672]">@{u.username}</p>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#eae8e3]">
                        {u.games_logged}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-[10.5px] text-[#8e8d8a]">
                        {formatRelative(u.last_log_at)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono text-[10.5px] text-[#8e8d8a]">
                        {formatRelative(u.last_sign_in_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-6 lg:col-span-6">
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              Recent Log Activity
            </p>
            <ul className="mt-4 divide-y divide-[#eae8e3]/[0.06]">
              {data.recent_logs.map((entry, idx) => (
                <li
                  key={`${entry.username}-${entry.game_slug}-${idx}`}
                  className="flex items-start justify-between gap-4 py-2.5 text-[12.5px]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[#eae8e3]">
                      <span className="text-[#8e8d8a]">@{entry.username}</span>{' '}
                      →{' '}
                      <Link
                        to={`/games/${entry.game_slug}`}
                        className="underline decoration-[#eae8e3]/20 underline-offset-4 hover:decoration-[#eae8e3]"
                      >
                        {formatSlug(entry.game_slug)}
                      </Link>
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] tracking-[0.06em] text-[#787672] uppercase">
                      {statusLabel(entry.status)}
                      {entry.personal_rating ? ` · ${entry.personal_rating}/10` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-[#787672]">
                    {formatRelative(entry.updated_at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}
