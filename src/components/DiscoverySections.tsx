import { AnimatePresence, motion } from 'framer-motion';
import { Check, Shuffle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CoverCard } from './CoverCard';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { ALL_GENRE_TABS } from '../data/curation';
import { getRecommendationsForSeeds } from '../lib/tasteEngine';
import { GameGenre } from '../types/game';

interface DiscoverySectionsProps {
  showOnboarding: boolean;
  onToggleOnboarding: (open: boolean) => void;
}

/**
 * Curated & dynamic discovery rails rendered beneath the interactive Taste Map
 * so Taste Map + Discover live seamlessly in one cohesive destination.
 */
export function DiscoverySections({
  showOnboarding,
  onToggleOnboarding,
}: DiscoverySectionsProps) {
  const navigate = useNavigate();
  const {
    entries,
    savedIds,
    seedGameIds,
    toggleSeedGame,
    dismissOnboarding,
  } = useLibrary();
  const {
    games,
    hiddenGems,
    recentGames,
    trendingGames,
    upcomingGames,
    tasteModel,
    getCollectionGames,
    getGamesForGenre,
    ensureGenreLoaded,
    exploreRandomSlice,
    expandTastePoolForSeeds,
    loadingGenre,
    loadMoreGames,
    isLoadingMore,
    hasMore,
    source,
  } = useCatalogue();

  const [randomSlice, setRandomSlice] = useState<typeof games>([]);
  const [shuffling, setShuffling] = useState(false);
  const [selectedGenre, setSelectedGenre] = useState<'All' | GameGenre>('All');
  const autoExpandedDiscoverRef = useRef<Set<string>>(new Set());

  const handleShuffleDiscovery = async () => {
    setShuffling(true);
    try {
      const fresh = await exploreRandomSlice();
      if (fresh.length > 0) setRandomSlice(fresh.slice(0, 6));
    } finally {
      setShuffling(false);
    }
  };

  // Explicit taste-picker seeds (or shelf seeds when picker is empty)
  const activeSeeds = useMemo(() => {
    const validExplicit = seedGameIds.filter((id) => Boolean(tasteModel.gamesById.get(id)));
    if (validExplicit.length > 0) return validExplicit;
    const validShelf = Array.from(savedIds).filter((id) => Boolean(tasteModel.gamesById.get(id)));
    if (validShelf.length > 0) return validShelf.slice(0, 6);
    return games.slice(0, 2).map((g) => g.id);
  }, [games, savedIds, seedGameIds, tasteModel]);

  // Expand candidate pool dynamically for explicit taste seeds
  const discoverExpandKey = useMemo(() => {
    if (activeSeeds.length === 0) return '';
    return activeSeeds
      .map((id) => {
        const g = tasteModel.gamesById.get(id);
        return `${id}:${(g?.rawgGenreSlugs ?? []).join(',')}`;
      })
      .sort()
      .join('|');
  }, [activeSeeds, tasteModel]);

  useEffect(() => {
    if (source !== 'rawg' || !discoverExpandKey) return;
    if (autoExpandedDiscoverRef.current.has(discoverExpandKey)) return;
    autoExpandedDiscoverRef.current.add(discoverExpandKey);
    const seedObjs = activeSeeds
      .map((id) => tasteModel.gamesById.get(id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
    if (seedObjs.length > 0) {
      void expandTastePoolForSeeds(seedObjs, { deep: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discoverExpandKey, source]);

  const personalised = useMemo(() => {
    return getRecommendationsForSeeds(tasteModel, activeSeeds, {
      excludeIds: new Set([...activeSeeds, ...savedIds]),
      limit: 8,
      entries,
    });
  }, [activeSeeds, entries, savedIds, tasteModel]);

  const broaderMix = useMemo(() => {
    return games
      .filter(
        (g) =>
          !g.isUpcoming &&
          (g.metacriticScore === null ||
            g.metacriticScore === undefined ||
            g.metacriticScore < 89)
      )
      .slice(0, 12);
  }, [games]);

  const criticallyAcclaimed = useMemo(
    () => getCollectionGames('critically-acclaimed', 6),
    [getCollectionGames]
  );

  useEffect(() => {
    if (selectedGenre !== 'All') {
      ensureGenreLoaded(selectedGenre);
    }
  }, [ensureGenreLoaded, selectedGenre]);

  const genreGames = useMemo(() => {
    if (selectedGenre === 'All') return games.slice(0, 12);
    return getGamesForGenre(selectedGenre).slice(0, 50);
  }, [games, getGamesForGenre, selectedGenre]);

  return (
    <div className="mt-16 border-t border-[#eae8e3]/[0.08]">
      {/* Onboarding Taste Seed Picker */}
      <AnimatePresence>
        {showOnboarding && (
          <motion.section
            aria-label="Choose games to tune recommendations"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-b border-[#eae8e3]/[0.08]"
          >
            <div className="py-12">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                    Taste Picker · {seedGameIds.length} / 10 Selected
                  </p>
                  <h2 className="mt-1.5 font-serif text-[28px] text-[#eae8e3]">
                    Select games that stayed with you
                  </h2>
                  <p className="mt-1 text-[12.5px] text-[#8e8d8a]">
                    Their real genres, tags, and moods shape your discovery picks below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    dismissOnboarding();
                    onToggleOnboarding(false);
                  }}
                  className="rounded-full bg-[#eae8e3] px-5 py-2 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
                >
                  Done
                </button>
              </div>

              <div className="mt-7 grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">
                {games.slice(0, 24).map((game) => {
                  const selected = seedGameIds.includes(game.id);
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => toggleSeedGame(game.id)}
                      className="group relative text-left focus-visible:outline-none"
                    >
                      <div
                        className={`relative aspect-square w-full overflow-hidden bg-[#111114] transition-all duration-300 ${
                          selected
                            ? 'scale-[0.97] opacity-100 shadow-[0_18px_36px_-12px_rgba(0,0,0,0.95)]'
                            : 'opacity-55 hover:opacity-90'
                        }`}
                      >
                        <img
                          src={game.cover}
                          alt={game.title}
                          className="h-full w-full object-cover"
                        />
                        {selected && (
                          <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#eae8e3] text-[#080809] shadow">
                            <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                          </div>
                        )}
                      </div>
                      <p
                        className={`mt-2 truncate text-[12px] ${
                          selected ? 'text-[#eae8e3]' : 'text-[#8e8d8a]'
                        }`}
                      >
                        {game.title}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Personalised Picks */}
      <section className="py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              For You · Based on {activeSeeds.length}{' '}
              {activeSeeds.length === 1 ? 'Seed' : 'Seeds'}
            </p>
            <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
              Personalised picks
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onToggleOnboarding(!showOnboarding)}
            className="text-[12px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
          >
            {showOnboarding ? 'Hide Taste Picker' : 'Tune Taste →'}
          </button>
        </div>

        {personalised.length === 0 ? (
          <p className="mt-8 text-[13.5px] text-[#8e8d8a]">
            Select a few titles with “Tune Taste” to generate personalised recommendations.
          </p>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {personalised.map((rec) => (
              <div key={rec.game.id} className="flex flex-col">
                <CoverCard
                  game={rec.game}
                  onSelect={(g) => navigate(`/games/${g.id}`)}
                />
                <p className="mt-2.5 text-[12px] leading-relaxed text-[#787672]">
                  {rec.explanation}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Trending Now */}
      <section className="border-t border-[#eae8e3]/[0.07] py-16">
        <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
          Library Adds · Last 12 Months
        </p>
        <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
          Trending now
        </h2>
        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          {trendingGames.slice(0, 5).map((game) => (
            <div key={game.id}>
              <CoverCard
                game={game}
                onSelect={(g) => navigate(`/games/${g.id}`)}
              />
              {game.addedCount !== undefined && (
                <p className="mt-1.5 font-mono text-[10px] text-[#787672]">
                  {game.addedCount.toLocaleString()} library adds
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Critically Acclaimed */}
      {criticallyAcclaimed.length > 0 && (
        <section className="border-t border-[#eae8e3]/[0.07] py-16">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Verified Metacritic 90+ · 500+ Ratings
          </p>
          <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
            Critically acclaimed
          </h2>
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            {criticallyAcclaimed.map((game) => (
              <div key={game.id}>
                <CoverCard
                  game={game}
                  onSelect={(g) => navigate(`/games/${g.id}`)}
                />
                {game.metacriticScore !== null &&
                  game.metacriticScore !== undefined && (
                    <p className="mt-1.5 font-mono text-[10px] text-[#787672]">
                      Metacritic {game.metacriticScore}/100
                    </p>
                  )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Most Anticipated */}
      {upcomingGames.length > 0 && (
        <section className="border-t border-[#eae8e3]/[0.07] py-16">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Upcoming · Wishlist Interest
          </p>
          <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
            Most anticipated
          </h2>
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
            {upcomingGames.slice(0, 4).map((game) => (
              <div key={game.id}>
                <CoverCard
                  game={game}
                  onSelect={(g) => navigate(`/games/${g.id}`)}
                />
                <p className="mt-1.5 font-mono text-[10px] text-[#787672]">
                  {game.tba ? 'TBA' : `${game.releaseMonth} ${game.year}`}
                  {game.addedCount
                    ? ` · ${game.addedCount.toLocaleString()} adds`
                    : ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recently Released */}
      <section className="border-t border-[#eae8e3]/[0.07] py-16">
        <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
          New Pressings
        </p>
        <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
          Recently released
        </h2>
        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
          {recentGames.slice(0, 6).map((game) => (
            <CoverCard
              key={game.id}
              game={game}
              onSelect={(g) => navigate(`/games/${g.id}`)}
            />
          ))}
        </div>
      </section>

      {/* Hidden Gems */}
      <section className="border-t border-[#eae8e3]/[0.07] py-16">
        <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
          Hidden Gems
        </p>
        <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
          Quiet discoveries
        </h2>
        <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {hiddenGems.map((game) => (
            <div key={game.id}>
              <CoverCard
                game={game}
                onSelect={(g) => navigate(`/games/${g.id}`)}
              />
              <p className="mt-2.5 text-[12px] leading-relaxed text-[#787672]">
                {game.hiddenGemNote}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Browse by Genre */}
      <section className="border-t border-[#eae8e3]/[0.07] py-16">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              By Major Genre
              {loadingGenre === selectedGenre ? ' · Loading…' : ''}
            </p>
            <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
              Browse by genre
            </h2>
          </div>
          <div className="no-scrollbar flex items-center gap-5 overflow-x-auto pb-1">
            {ALL_GENRE_TABS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGenre(g)}
                className={`relative shrink-0 pb-1.5 text-[12px] transition-colors ${
                  selectedGenre === g
                    ? 'text-[#eae8e3]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                {g}
                {selectedGenre === g && (
                  <motion.span
                    layoutId="discoverGenreLine"
                    className="absolute inset-x-0 bottom-0 h-[1px] bg-[#eae8e3]"
                  />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
          {genreGames.map((game) => (
            <CoverCard
              key={game.id}
              game={game}
              onSelect={(g) => navigate(`/games/${g.id}`)}
            />
          ))}
        </div>

        {source === 'rawg' && hasMore && (
          <div className="mt-12 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={loadMoreGames}
              className="rounded-full border border-[#eae8e3]/[0.16] px-6 py-2.5 font-mono text-[11px] tracking-[0.12em] text-[#eae8e3] uppercase transition-colors hover:border-[#eae8e3]/[0.38] disabled:opacity-50"
            >
              {isLoadingMore ? 'Loading more…' : 'Explore more games'}
            </button>
          </div>
        )}
      </section>

      {/* Dynamic Randomized Exploration */}
      <section className="border-t border-[#eae8e3]/[0.07] py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              Dynamic Exploration · Across Eras &amp; Genres
            </p>
            <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
              Fresh from the archive
            </h2>
          </div>
          <button
            type="button"
            disabled={shuffling}
            onClick={handleShuffleDiscovery}
            className="inline-flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.16] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38] disabled:opacity-50"
          >
            <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>{shuffling ? 'Shuffling…' : 'Shuffle new games'}</span>
          </button>
        </div>
        {randomSlice.length > 0 ? (
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            {randomSlice.map((game) => (
              <CoverCard
                key={game.id}
                game={game}
                onSelect={(g) => navigate(`/games/${g.id}`)}
              />
            ))}
          </div>
        ) : (
          <p className="mt-6 text-[13px] text-[#8e8d8a]">
            Click “Shuffle new games” to pull a varied slice across decades,
            genres, and rating tiers from the live catalogue.
          </p>
        )}
      </section>

      {/* Beyond the Canon */}
      {broaderMix.length > 0 && (
        <section className="border-t border-[#eae8e3]/[0.07] pt-16">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Beyond the Classics
          </p>
          <h2 className="mt-1.5 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
            A wider cut
          </h2>
          <p className="mt-2 max-w-lg text-[13px] text-[#8e8d8a]">
            Cult favorites, mid-tier standouts, and genre curveballs that sit
            outside the usual 95+ consensus lists.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            {broaderMix.map((game) => (
              <CoverCard
                key={game.id}
                game={game}
                onSelect={(g) => navigate(`/games/${g.id}`)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
