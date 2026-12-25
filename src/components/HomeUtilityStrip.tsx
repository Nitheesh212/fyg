import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { getRecommendationsForSeeds } from '../lib/tasteEngine';
import { hasShelfStatus } from '../types/game';

/**
 * Quiet editorial utility strip positioned directly beneath the hero carousel.
 * - Guests (Option 1): Explains FYG's three core pillars with direct links.
 * - Signed-in members (Option 3): Upgrades into live counts from their real shelf.
 */
export function HomeUtilityStrip() {
  const { user } = useAuth();
  const { entries, savedIds } = useLibrary();
  const { tasteModel } = useCatalogue();

  const stats = useMemo(() => {
    const allEntries = Object.values(entries);
    const collectionEntries = allEntries.filter((e) => e.status !== 'want_to_play');
    const wishlistEntries = allEntries.filter((e) => e.status === 'want_to_play');
    const playingCount = collectionEntries.filter((e) =>
      hasShelfStatus(e.status, 'playing')
    ).length;
    const completedCount = collectionEntries.filter((e) =>
      hasShelfStatus(e.status, 'completed')
    ).length;

    const validSeedIds = allEntries
      .map((e) => e.gameId)
      .filter((id) => Boolean(tasteModel.gamesById.get(id)))
      .slice(0, 4);

    const freshMatches =
      validSeedIds.length > 0
        ? getRecommendationsForSeeds(tasteModel, validSeedIds, {
            excludeIds: new Set([...savedIds, ...validSeedIds]),
            limit: 8,
            entries,
          }).length
        : 0;

    return {
      collectionCount: collectionEntries.length,
      wishlistCount: wishlistEntries.length,
      playingCount,
      completedCount,
      freshMatches,
    };
  }, [entries, savedIds, tasteModel]);

  if (user) {
    return (
      <section
        aria-label="Your FYG overview"
        className="border-y border-[#eae8e3]/[0.08] bg-[#0b0b0e]/60"
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 divide-y divide-[#eae8e3]/[0.08] px-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0 md:px-10">
          <Link
            to="/collections"
            className="group flex items-baseline justify-between gap-4 py-5 transition-colors hover:bg-[#eae8e3]/[0.02] sm:pr-7"
          >
            <div>
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                Your Shelf
              </p>
              <p className="mt-1.5 text-[14.5px] text-[#eae8e3]">
                {stats.collectionCount}{' '}
                {stats.collectionCount === 1 ? 'game tracked' : 'games tracked'}
              </p>
              <p className="mt-0.5 text-[12px] text-[#8e8d8a]">
                {stats.collectionCount === 0
                  ? 'Mark a game Playing, Played, or Completed'
                  : `${stats.playingCount} playing · ${stats.completedCount} completed`}
              </p>
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-[#787672] transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </Link>

          <Link
            to="/taste-map"
            className="group flex items-baseline justify-between gap-4 py-5 transition-colors hover:bg-[#eae8e3]/[0.02] sm:px-7"
          >
            <div>
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                Taste Map
              </p>
              <p className="mt-1.5 text-[14.5px] text-[#eae8e3]">
                {stats.freshMatches > 0
                  ? `${stats.freshMatches} fresh ${stats.freshMatches === 1 ? 'match' : 'matches'}`
                  : 'Waiting for your first game'}
              </p>
              <p className="mt-0.5 text-[12px] text-[#8e8d8a]">
                {stats.freshMatches > 0
                  ? 'Connected across your shelf'
                  : 'Add titles to map real connections'}
              </p>
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-[#787672] transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </Link>

          <Link
            to="/deals"
            className="group flex items-baseline justify-between gap-4 py-5 transition-colors hover:bg-[#eae8e3]/[0.02] sm:pl-7"
          >
            <div>
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                Deals Watch
              </p>
              <p className="mt-1.5 text-[14.5px] text-[#eae8e3]">
                {stats.wishlistCount > 0
                  ? `${stats.wishlistCount} wishlisted`
                  : 'No games wishlisted yet'}
              </p>
              <p className="mt-0.5 text-[12px] text-[#8e8d8a]">
                {stats.wishlistCount > 0
                  ? 'Tracked for live PC & Steam discounts'
                  : 'Queue games as Want to Play to watch prices'}
              </p>
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-[#787672] transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="What FYG does"
      className="border-y border-[#eae8e3]/[0.08]"
    >
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 divide-y divide-[#eae8e3]/[0.08] px-6 sm:grid-cols-3 sm:divide-x sm:divide-y-0 md:px-10">
        <Link
          to="/collections"
          className="group block py-5 transition-colors hover:bg-[#eae8e3]/[0.015] sm:pr-7"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase transition-colors group-hover:text-[#eae8e3]">
              01 · Shelf &amp; Wishlist
            </span>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-[#787672] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#8e8d8a]">
            Track what you’re playing, finished, or queuing next in one quiet archive.
          </p>
        </Link>

        <Link
          to="/taste-map"
          className="group block py-5 transition-colors hover:bg-[#eae8e3]/[0.015] sm:px-7"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase transition-colors group-hover:text-[#eae8e3]">
              02 · Taste Map
            </span>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-[#787672] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#8e8d8a]">
            Follow real genre, story, and mood connections across your shelf to find what fits next.
          </p>
        </Link>

        <Link
          to="/deals"
          className="group block py-5 transition-colors hover:bg-[#eae8e3]/[0.015] sm:pl-7"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase transition-colors group-hover:text-[#eae8e3]">
              03 · Deals Watch
            </span>
            <ArrowUpRight
              className="h-3.5 w-3.5 text-[#787672] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]"
              strokeWidth={1.6}
            />
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#8e8d8a]">
            Spot live Steam &amp; PC discounts on games you’ve wishlisted without hunting stores.
          </p>
        </Link>
      </div>
    </section>
  );
}
