import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CuratedSection } from '../components/CuratedSection';
import { DenseCollectionShelf } from '../components/DenseCollectionShelf';
import { ExperienceRail } from '../components/ExperienceRail';
import { FeaturedCarousel } from '../components/FeaturedCarousel';
import { HiddenGemsSection } from '../components/HiddenGemsSection';
import { HomeUtilityStrip } from '../components/HomeUtilityStrip';
import { HowItWorksSection } from '../components/HowItWorksSection';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { EXPERIENCE_COLLECTIONS } from '../data/curation';
import { Game } from '../types/game';

const HOME_INDEX_KEY = 'fyg_home_carousel_index';

interface HomePageProps {
  isModalOpen: boolean;
}

export function HomePage({ isModalOpen }: HomePageProps) {
  const navigate = useNavigate();
  const { savedIds, toggleSave } = useLibrary();
  const {
    games,
    featuredGames,
    featuredSource,
    featuredLogCounts,
    getCollectionGames,
    refreshMostLogged,
    isLoading,
    source,
  } = useCatalogue();

  // Pull fresh FYG community counts whenever visiting or returning to the homepage
  useEffect(() => {
    void refreshMostLogged();
  }, [refreshMostLogged]);

  const [activeCarouselIndex, setActiveCarouselIndex] = useState<number>(() => {
    try {
      const saved = window.sessionStorage.getItem(HOME_INDEX_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isInteger(parsed) && parsed >= 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 0;
  });

  const safeIndex =
    featuredGames.length > 0 ? activeCarouselIndex % featuredGames.length : 0;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(HOME_INDEX_KEY, String(activeCarouselIndex));
    } catch {
      // Ignore storage errors
    }
  }, [activeCarouselIndex]);

  const handleSelectGame = useCallback(
    (game: Game) => {
      navigate(`/games/${game.id}`);
    },
    [navigate]
  );

  const metaById = useMemo(() => {
    const map = new Map(EXPERIENCE_COLLECTIONS.map((m) => [m.id, m]));
    return map;
  }, []);

  const acclaimed = useMemo(
    () => getCollectionGames('critically-acclaimed', 8),
    [getCollectionGames]
  );
  const hiddenMasterpieces = useMemo(
    () => getCollectionGames('hidden-masterpieces', 4),
    [getCollectionGames]
  );
  const trendingNow = useMemo(
    () => getCollectionGames('trending-now', 8),
    [getCollectionGames]
  );
  const mostAnticipated = useMemo(
    () => getCollectionGames('most-anticipated', 8),
    [getCollectionGames]
  );

  // Brief frameless dark hero shell during the very first cold fetch (no full-screen text spinner)
  if (isLoading && source !== 'rawg') {
    return (
      <main className="min-h-[100svh] bg-[#080809] pt-24">
        <div className="mx-auto max-w-[1440px] px-6 md:px-10">
          <div className="flex flex-col items-center gap-6 pt-16 md:flex-row md:items-end md:justify-between">
            <div className="w-full max-w-md space-y-4">
              <div className="h-3 w-36 animate-pulse bg-[#eae8e3]/[0.06]" />
              <div className="h-14 w-4/5 animate-pulse bg-[#eae8e3]/[0.07]" />
              <div className="h-4 w-2/3 animate-pulse bg-[#eae8e3]/[0.05]" />
            </div>
            <div className="aspect-square w-[min(360px,78vw)] animate-pulse bg-[#eae8e3]/[0.05]" />
          </div>
        </div>
      </main>
    );
  }

  const activeFeaturedGame = featuredGames[safeIndex];
  const heroKicker = useMemo(() => {
    if (!activeFeaturedGame || featuredSource !== 'community') return undefined;
    const logCount = featuredLogCounts[activeFeaturedGame.id];
    if (!logCount) return undefined;
    const rank = String(safeIndex + 1).padStart(2, '0');
    return `Most Logged · #${rank} · ${logCount} ${logCount === 1 ? 'shelf' : 'shelves'}`;
  }, [activeFeaturedGame, featuredLogCounts, featuredSource, safeIndex]);

  return (
    <main>
      <FeaturedCarousel
        games={featuredGames}
        activeIndex={safeIndex}
        onChangeIndex={setActiveCarouselIndex}
        onSelectGame={handleSelectGame}
        savedIds={savedIds}
        onToggleSave={toggleSave}
        isModalOpen={isModalOpen}
        kickerLabel={heroKicker}
      />

      <HomeUtilityStrip />

      <DenseCollectionShelf
        games={games}
        onSelectGame={handleSelectGame}
      />

      <CuratedSection onSelectGame={handleSelectGame} />

      <ExperienceRail
        meta={metaById.get('critically-acclaimed')!}
        games={acclaimed}
        onSelectGame={handleSelectGame}
        showMetric="metacritic"
      />

      <HiddenGemsSection
        games={hiddenMasterpieces}
        onSelectGame={handleSelectGame}
      />

      <ExperienceRail
        meta={metaById.get('trending-now')!}
        games={trendingNow}
        onSelectGame={handleSelectGame}
        showMetric="added"
      />

      <ExperienceRail
        meta={metaById.get('most-anticipated')!}
        games={mostAnticipated}
        onSelectGame={handleSelectGame}
        showMetric="release"
      />

      <HowItWorksSection />
    </main>
  );
}
