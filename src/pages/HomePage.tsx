import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CuratedSection } from '../components/CuratedSection';
import { DenseCollectionShelf } from '../components/DenseCollectionShelf';
import { ExperienceRail } from '../components/ExperienceRail';
import { FeaturedCarousel } from '../components/FeaturedCarousel';
import { HiddenGemsSection } from '../components/HiddenGemsSection';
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
  const { games, featuredGames, getCollectionGames, isLoading, source } = useCatalogue();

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

  const handleSelectGame = (game: Game) => {
    navigate(`/games/${game.id}`);
  };

  const metaById = useMemo(() => {
    const map = new Map(EXPERIENCE_COLLECTIONS.map((m) => [m.id, m]));
    return map;
  }, []);

  const acclaimed = getCollectionGames('critically-acclaimed', 8);
  const hiddenMasterpieces = getCollectionGames('hidden-masterpieces', 4);
  const trendingNow = getCollectionGames('trending-now', 8);
  const mostAnticipated = getCollectionGames('most-anticipated', 8);

  // Prevent flashing placeholder sample games during a cold first-time fetch
  if (isLoading && source !== 'rawg') {
    return (
      <main className="flex min-h-[100svh] flex-col items-center justify-center px-6 pt-16">
        <div className="flex flex-col items-center gap-6">
          <span className="font-serif text-[42px] leading-none tracking-[-0.03em] text-[#eae8e3]/90">
            fyg<span className="italic text-[#eae8e3]/45">.</span>
          </span>
          <div className="h-[1px] w-28 overflow-hidden bg-[#eae8e3]/[0.1]">
            <div className="h-full w-1/2 animate-pulse bg-[#eae8e3]/60" />
          </div>
          <p className="font-mono text-[10px] tracking-[0.2em] text-[#787672] uppercase">
            Preparing your archive
          </p>
        </div>
      </main>
    );
  }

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
      />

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
    </main>
  );
}
