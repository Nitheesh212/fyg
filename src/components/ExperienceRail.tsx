import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { memo, useRef } from 'react';
import { EditorialCollectionMeta, Game } from '../types/game';
import { CoverCard } from './CoverCard';

interface ExperienceRailProps {
  meta: EditorialCollectionMeta;
  games: Game[];
  onSelectGame: (game: Game) => void;
  showMetric?: 'metacritic' | 'rating_count' | 'added' | 'release';
}

/**
 * Calm, spacious horizontal editorial rail displaying pure unmodified square covers
 * with transparent signal provenance labels.
 */
export const ExperienceRail = memo(function ExperienceRail({
  meta,
  games,
  onSelectGame,
  showMetric,
}: ExperienceRailProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (games.length === 0) return null;

  const scrollBy = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({
      left: dir * Math.max((scrollRef.current.clientWidth || 720) * 0.65, 360),
      behavior: 'smooth',
    });
  };

  return (
    <section
      id={meta.id}
      aria-label={meta.title}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 480px' }}
      className="border-t border-[#eae8e3]/[0.07] py-16 md:py-20"
    >
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
              <span>{meta.index}</span>
              <span>·</span>
              <span>{meta.signalLabel}</span>
            </div>
            <h2 className="mt-2 font-serif text-[clamp(1.9rem,3.3vw,2.7rem)] leading-[1.04] tracking-[-0.02em] text-[#eae8e3]">
              {meta.title}
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#8e8d8a]">
              {meta.subtitle}
            </p>
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              aria-label={`Scroll ${meta.title} left`}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] text-[#8e8d8a] transition-colors hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]"
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label={`Scroll ${meta.title} right`}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] text-[#8e8d8a] transition-colors hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]"
            >
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-8 max-w-[1440px]">
        <div
          ref={scrollRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-pl-6 px-6 pb-3 md:scroll-pl-10 md:px-10"
        >
          {games.map((game, idx) => (
            <motion.div
              key={`${meta.id}-${game.id}`}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.45,
                delay: Math.min(idx * 0.04, 0.2),
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-[196px] shrink-0 snap-start sm:w-[218px] md:w-[232px]"
            >
              <CoverCard game={game} onSelect={onSelectGame} />
              {showMetric === 'metacritic' && game.metacriticScore !== undefined && game.metacriticScore !== null && (
                <p className="mt-1 font-mono text-[10px] tracking-[0.06em] text-[#787672]">
                  Metacritic {game.metacriticScore}/100
                </p>
              )}
              {showMetric === 'rating_count' && game.communityRating !== undefined && (
                <p className="mt-1 font-mono text-[10px] tracking-[0.06em] text-[#787672]">
                  {game.communityRating.toFixed(2)}/5 · {(game.ratingsCount ?? 0).toLocaleString()} ratings
                </p>
              )}
              {showMetric === 'added' && game.addedCount !== undefined && (
                <p className="mt-1 font-mono text-[10px] tracking-[0.06em] text-[#787672]">
                  {game.addedCount.toLocaleString()} library adds
                </p>
              )}
              {showMetric === 'release' && (
                <p className="mt-1 font-mono text-[10px] tracking-[0.06em] text-[#787672]">
                  {game.tba ? 'TBA' : `${game.releaseMonth} ${game.year}`}
                  {game.addedCount ? ` · ${game.addedCount.toLocaleString()} adds` : ''}
                </p>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
});
