import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { memo } from 'react';
import { Game } from '../types/game';

interface HiddenGemsSectionProps {
  games: Game[];
  onSelectGame: (game: Game) => void;
}

export const HiddenGemsSection = memo(function HiddenGemsSection({ games, onSelectGame }: HiddenGemsSectionProps) {
  return (
    <section
      id="hidden-gems"
      aria-label="Hidden gems and overlooked releases"
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 560px' }}
      className="border-t border-[#eae8e3]/[0.07] bg-[#0a0a0c] py-24 md:py-32"
    >
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              02 · Indie · MC 80+ · ≥ 4.20/5 · ≤ 3.5k adds
            </p>
            <h2 className="mt-2 font-serif text-[clamp(2rem,3.6vw,3.15rem)] leading-[1.02] tracking-[-0.02em] text-[#eae8e3]">
              Hidden masterpieces
            </h2>
          </div>
          <p className="max-w-sm text-[13px] leading-relaxed text-[#8e8d8a]">
            Standalone indie releases backed by both critic (80+) and community
            (4.20+, 200–1,000 ratings) acclaim — DLC, remasters, VR, and
            compilations excluded.
          </p>
        </div>

        {/* High-whitespace 2x2 / 4-column editorial gallery */}
        <div className="mt-14 grid grid-cols-1 gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-4">
          {games.map((game, idx) => (
            <motion.article
              key={game.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.55,
                delay: idx * 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="group flex flex-col"
            >
              <button
                type="button"
                onClick={() => onSelectGame(game)}
                className="relative aspect-square w-full overflow-hidden bg-[#141417] text-left shadow-[0_18px_38px_-16px_rgba(0,0,0,0.8)] transition-all duration-500 group-hover:-translate-y-1.5 group-hover:shadow-[0_28px_52px_-16px_rgba(0,0,0,0.95)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/60"
                aria-label={`Inspect hidden gem ${game.title}`}
              >
                <img
                  src={game.cover}
                  alt={`${game.title} cover artwork`}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.045]"
                />
              </button>

              <div className="mt-5 flex items-baseline justify-between gap-3">
                <span className="font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase">
                  {game.catalogNumber} · {game.year}
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-[#8e8d8a]">
                  {game.rating}/100
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSelectGame(game)}
                className="mt-1.5 flex items-center justify-between gap-2 text-left focus-visible:outline-none"
              >
                <h3 className="font-serif text-[26px] leading-tight tracking-[-0.015em] text-[#eae8e3] transition-opacity duration-300 group-hover:opacity-80">
                  {game.title}
                </h3>
                <ArrowUpRight
                  className="h-4 w-4 shrink-0 text-[#565553] transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]"
                  strokeWidth={1.5}
                />
              </button>

              <p className="mt-0.5 text-[12px] text-[#8e8d8a]/85">{game.studio}</p>

              <p className="mt-3.5 text-[13px] leading-relaxed text-[#8e8d8a]">
                {game.hiddenGemNote ?? game.logline}
              </p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
});
