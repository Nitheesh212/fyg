import { motion } from 'framer-motion';
import { memo, useMemo } from 'react';
import { useCatalogue } from '../context/CatalogueContext';
import { EXPERIENCE_COLLECTIONS } from '../data/curation';
import { Game } from '../types/game';
import { CoverCard } from './CoverCard';

interface CuratedSectionProps {
  onSelectGame: (game: Game) => void;
}

const PRIMARY_EDITORIAL_IDS = [
  'stories-that-stay',
  'worlds-worth-exploring',
  'choices-matter',
  'adrenaline',
] as const;

export const CuratedSection = memo(function CuratedSection({ onSelectGame }: CuratedSectionProps) {
  const { getCollectionGames } = useCatalogue();

  const sequences = useMemo(
    () =>
      EXPERIENCE_COLLECTIONS.filter((c) =>
        (PRIMARY_EDITORIAL_IDS as readonly string[]).includes(c.id)
      ),
    []
  );

  return (
    <section
      id="curated"
      aria-label="Experience-driven editorial collections"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 960px' }}
      className="border-t border-[#eae8e3]/[0.07] py-24 md:py-28"
    >
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Section Heading */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Curated Editions
            </p>
            <h2 className="mt-2 font-serif text-[clamp(2rem,3.5vw,3rem)] leading-[1.03] tracking-[-0.02em] text-[#eae8e3]">
              Experience collections
            </h2>
          </div>
          <p className="max-w-sm text-[13px] leading-relaxed text-[#8e8d8a]">
            Grouped by narrative depth, world-building, player agency, and
            momentum—pairing editorial curation with real metadata signals.
          </p>
        </div>

        {/* Editorial Sequences */}
        <div className="mt-16 flex flex-col divide-y divide-[#eae8e3]/[0.07]">
          {sequences.map((col, colIdx) => {
            const items = getCollectionGames(col.id, 6);
            if (items.length === 0) return null;

            return (
              <motion.article
                key={col.id}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.14 }}
                transition={{
                  duration: 0.6,
                  delay: colIdx * 0.04,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="grid grid-cols-1 gap-10 py-14 first:pt-0 last:pb-0 lg:grid-cols-12 lg:gap-12"
              >
                {/* Left Editorial Note */}
                <div className="flex flex-col justify-between lg:col-span-4">
                  <div>
                    <span className="font-serif text-[18px] italic text-[#787672]">
                      Collection {col.index}
                    </span>
                    <h3 className="mt-2 font-serif text-[clamp(1.75rem,2.6vw,2.35rem)] leading-[1.06] tracking-[-0.02em] text-[#eae8e3]">
                      {col.title}
                    </h3>
                    <p className="mt-1.5 text-[12.5px] italic text-[#8e8d8a]/90">
                      {col.subtitle}
                    </p>
                    <p className="mt-5 max-w-xs text-[13.5px] leading-relaxed text-[#8e8d8a]">
                      {col.description}
                    </p>
                  </div>

                  <div className="mt-8 space-y-1 font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                    <p>{String(items.length).padStart(2, '0')} Selected Covers</p>
                    <p className="text-[#6c6b68]">{col.signalLabel}</p>
                  </div>
                </div>

                {/* Right Pure Artwork Grid (max 6) */}
                <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:gap-6 lg:col-span-8">
                  {items.map((game) => (
                    <CoverCard key={game.id} game={game} onSelect={onSelectGame} />
                  ))}
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
});
