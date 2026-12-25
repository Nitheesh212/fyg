import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogue } from '../context/CatalogueContext';
import { ALL_GENRE_TABS } from '../data/curation';
import { Game, GameGenre } from '../types/game';

interface DenseCollectionShelfProps {
  games: Game[];
  onSelectGame: (game: Game) => void;
}

const SHELF_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Tactile upright disc shelf for the FYG homepage.
 * Engineered for butter-smooth 60fps+ interaction:
 * - Pure CSS compositor transitions (no JS spring loop across 50+ spines)
 * - GPU-only opacity overlay instead of animating CSS `filter: brightness/saturate`
 * - Short leave debounce prevents flicker when crossing gaps between spines
 * - Idle-clean readout appears only while hovering or focusing a sleeve
 */
export const DenseCollectionShelf = memo(function DenseCollectionShelf({
  games,
  onSelectGame,
}: DenseCollectionShelfProps) {
  const prefersReducedMotion = useReducedMotion();
  const { getGamesForGenre, ensureGenreLoaded, loadingGenre } = useCatalogue();
  const [selectedGenre, setSelectedGenre] = useState<'All' | GameGenre>('All');
  const [activeId, setActiveId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (selectedGenre !== 'All') {
      ensureGenreLoaded(selectedGenre);
    }
  }, [ensureGenreLoaded, selectedGenre]);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    };
  }, []);

  const filteredGames = useMemo(
    () => (selectedGenre === 'All' ? games : getGamesForGenre(selectedGenre)),
    [games, getGamesForGenre, selectedGenre]
  );

  // Highlighted game shown in the calm shelf readout below (only while hovering or focusing)
  const focusedGame = useMemo(() => {
    if (!activeId) return null;
    return filteredGames.find((g) => g.id === activeId) ?? null;
  }, [activeId, filteredGames]);

  const handleActivate = (id: string) => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setActiveId(id);
  };

  const handleShelfLeave = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = window.setTimeout(() => {
      setActiveId(null);
      leaveTimerRef.current = null;
    }, 80);
  };

  const scrollShelf = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(el.clientWidth * 0.55, 340),
      behavior: 'smooth',
    });
  };

  const dur = prefersReducedMotion ? '120ms' : '380ms';
  const fastDur = prefersReducedMotion ? '100ms' : '260ms';

  return (
    <section
      id="collection"
      aria-label="Full disc shelf collection"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 500px' }}
      className="relative border-t border-[#eae8e3]/[0.07] py-12 md:py-16"
    >
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Header + Genre tabs */}
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              The Shelf
              {loadingGenre === selectedGenre ? ` · Stocking ${selectedGenre}…` : ''}
            </p>
            <h2 className="mt-2 font-serif text-[clamp(2rem,3.4vw,2.85rem)] leading-[1.03] tracking-[-0.02em] text-[#eae8e3]">
              The complete shelf
            </h2>
          </div>

          <div className="flex items-center justify-between gap-4 md:justify-end">
            <div
              className="no-scrollbar flex items-center gap-5 overflow-x-auto pb-1"
              role="tablist"
              aria-label="Filter shelf by genre"
            >
              {ALL_GENRE_TABS.map((genre) => {
                const active = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedGenre(genre);
                      setActiveId(null);
                      scrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                    }}
                    className={`relative shrink-0 pb-1.5 text-[12px] tracking-[0.02em] transition-colors duration-300 focus-visible:outline-none ${
                      active
                        ? 'text-[#eae8e3]'
                        : 'text-[#8e8d8a]/80 hover:text-[#eae8e3]'
                    }`}
                  >
                    {genre}
                    {active && (
                      <motion.span
                        layoutId="genreUnderline"
                        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                        className="absolute inset-x-0 bottom-0 h-[1px] bg-[#eae8e3]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="hidden items-center gap-2 pl-4 md:flex">
              <button
                type="button"
                onClick={() => scrollShelf(-1)}
                aria-label="Scroll shelf left"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] text-[#8e8d8a] transition-colors hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]"
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
              <button
                type="button"
                onClick={() => scrollShelf(1)}
                aria-label="Scroll shelf right"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] text-[#8e8d8a] transition-colors hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]"
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Physical Upright Disc Shelf */}
      <div className="relative mx-auto mt-7 max-w-[1440px]">
        {/* Lightweight GPU opacity spotlight behind shelf */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-6 bottom-10 -z-10 transition-opacity duration-500 md:inset-x-10"
          style={{
            opacity: focusedGame ? 1 : 0,
            background: focusedGame
              ? `radial-gradient(45% 80% at 50% 60%, ${focusedGame.accentHex}24 0%, rgba(8,8,9,0) 72%)`
              : 'none',
          }}
        />

        <div
          ref={scrollRef}
          onMouseLeave={handleShelfLeave}
          className="no-scrollbar flex items-end gap-[7px] overflow-x-auto px-6 pt-8 pb-3 md:gap-[9px] md:px-10"
        >
          {filteredGames.map((game, idx) => {
            const isActive = activeId === game.id;

            return (
              <button
                key={game.id}
                type="button"
                onClick={() => onSelectGame(game)}
                onMouseEnter={() => handleActivate(game.id)}
                onFocus={() => handleActivate(game.id)}
                onBlur={handleShelfLeave}
                aria-label={`Open ${game.title} (${game.year})`}
                style={{
                  width: isActive ? 228 : 42,
                  transform:
                    isActive && !prefersReducedMotion
                      ? 'translate3d(0, -14px, 0)'
                      : 'translate3d(0, 0, 0)',
                  transition: `width ${dur} ${SHELF_EASE}, transform ${dur} ${SHELF_EASE}`,
                  willChange: isActive ? 'width, transform' : 'auto',
                  contain: 'layout style',
                }}
                className={`group relative flex h-[228px] shrink-0 items-end text-left focus-visible:outline-none sm:h-[246px] ${
                  isActive ? 'z-20' : 'z-10'
                }`}
              >
                {/* Optical disc peeking smoothly out behind the sleeve (GPU transform + opacity only) */}
                <div
                  aria-hidden="true"
                  style={{
                    opacity: isActive ? 1 : 0,
                    transform:
                      isActive && !prefersReducedMotion
                        ? 'translate3d(18px, 0, 0) rotate(16deg)'
                        : 'translate3d(0, 0, 0) rotate(0deg)',
                    transition: `transform ${dur} ${SHELF_EASE}, opacity ${fastDur} ease`,
                    background:
                      'radial-gradient(circle at center, #080809 0 13%, #2a2a2f 13.5% 18%, transparent 18.5%), conic-gradient(from 40deg, #1b1b1f, #3a3b42, #18181c, #494b54, #1e1e23, #2f3036, #1b1b1f)',
                    boxShadow: '0 12px 30px rgba(0,0,0,0.85)',
                  }}
                  className="pointer-events-none absolute right-2 top-3 z-0 h-[196px] w-[196px] rounded-full sm:h-[212px] sm:w-[212px]"
                >
                  <img
                    src={game.cover}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full rounded-full object-cover opacity-80 mix-blend-luminosity"
                  />
                  <div className="absolute left-1/2 top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-[#080809]" />
                </div>

                {/* Upright Disc Sleeve */}
                <div
                  className={`relative z-10 h-full w-full overflow-hidden bg-[#121215] ${
                    isActive
                      ? 'shadow-[0_26px_54px_-14px_rgba(0,0,0,0.98)]'
                      : 'shadow-[0_14px_26px_-10px_rgba(0,0,0,0.9)]'
                  }`}
                >
                  <img
                    src={game.cover}
                    alt={`${game.title} cover`}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full object-cover"
                  />

                  {/* GPU-only dimming veil (replaces slow CSS filter brightness/saturate transition) */}
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: isActive ? 0 : 1,
                      transition: `opacity ${fastDur} ${SHELF_EASE}`,
                      background:
                        'linear-gradient(180deg, rgba(8,8,9,0.52) 0%, rgba(8,8,9,0.72) 68%, rgba(8,8,9,0.88) 100%)',
                    }}
                    className="pointer-events-none absolute inset-0"
                  />

                  {/* Left spine edge highlight to convey physical disc thickness */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-[1.5px] bg-white/[0.12]"
                  />

                  {/* Resting spine label (vertical title + index) */}
                  <div
                    style={{
                      opacity: isActive ? 0 : 1,
                      transition: `opacity ${prefersReducedMotion ? '80ms' : '160ms'} ease`,
                    }}
                    className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between py-3"
                  >
                    <span className="font-mono text-[8.5px] tabular-nums tracking-[0.06em] text-[#eae8e3]/60">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className="max-h-[145px] overflow-hidden text-ellipsis whitespace-nowrap font-sans text-[10.5px] font-medium tracking-[0.06em] text-[#eae8e3]/85"
                      style={{
                        writingMode: 'vertical-rl',
                        transform: 'rotate(180deg)',
                      }}
                    >
                      {game.title}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Minimal Brushed-Obsidian Shelf Ledge */}
        <div className="mx-6 md:mx-10">
          <div
            aria-hidden="true"
            className="h-[1px] w-full bg-gradient-to-r from-[#eae8e3]/[0.06] via-[#eae8e3]/[0.24] to-[#eae8e3]/[0.06]"
          />
          <div
            aria-hidden="true"
            className="h-3 w-full bg-gradient-to-b from-[#17171b] to-[#080809] shadow-[0_18px_36px_-18px_rgba(0,0,0,0.95)]"
          />
        </div>

        {/* Quiet Active Disc Readout */}
        <div className="mx-auto mt-3 flex min-h-[38px] max-w-[1440px] flex-wrap items-baseline justify-between gap-4 px-6 md:px-10">
          <div className="min-w-0 flex-1">
            {focusedGame && (
              <motion.div
                key={focusedGame.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1"
              >
                <span className="font-serif text-[26px] leading-none text-[#eae8e3]">
                  {focusedGame.title}
                </span>
                <span className="text-[12.5px] text-[#8e8d8a]">
                  {focusedGame.studio}
                </span>
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-[#787672] uppercase">
                  {focusedGame.genre} · {focusedGame.year}
                </span>
              </motion.div>
            )}
          </div>

          <p className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
            Hover to pull · Click to open sleeve
          </p>
        </div>
      </div>
    </section>
  );
});
