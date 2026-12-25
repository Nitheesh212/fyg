import { motion } from 'framer-motion';
import { memo } from 'react';
import { Game } from '../types/game';

interface CoverCardProps {
  game: Game;
  onSelect: (game: Game) => void;
  size?: 'sm' | 'md' | 'lg';
  showIndex?: boolean;
  showMeta?: boolean;
  className?: string;
}

/**
 * Pure, unmodified square game cover artwork.
 * Zero borders, zero jewel cases, zero platform badges, zero plastic chrome.
 * Depth and separation come strictly from outer shadow and subtle elevation.
 */
export const CoverCard = memo(function CoverCard({
  game,
  onSelect,
  showIndex = false,
  showMeta = true,
  className = '',
}: CoverCardProps) {
  return (
    <motion.button
      type="button"
      onClick={() => onSelect(game)}
      whileHover={{ y: -6, scale: 1.022 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.8 }}
      className={`group relative flex w-full flex-col text-left focus-visible:outline-none ${className}`}
      aria-label={`Inspect ${game.title} (${game.year})`}
    >
      {/* Pure borderless artwork — soft outer shadow lifts cover off obsidian surface */}
      <div className="relative aspect-square w-full overflow-hidden bg-[#111114] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.88),0_2px_10px_rgba(255,255,255,0.025)] transition-shadow duration-500 group-hover:shadow-[0_28px_54px_-14px_rgba(0,0,0,0.96),0_4px_20px_rgba(255,255,255,0.045)] group-focus-visible:outline group-focus-visible:outline-1 group-focus-visible:outline-offset-4 group-focus-visible:outline-[#eae8e3]/60">
        <img
          src={game.cover}
          alt={`${game.title} cover artwork`}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform group-hover:scale-[1.035]"
        />
      </div>

      {showMeta && (
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[13.5px] font-medium tracking-[-0.01em] text-[#eae8e3]/90 transition-colors duration-300 group-hover:text-[#eae8e3]">
              {game.title}
            </h3>
            <p className="mt-0.5 truncate text-[11.5px] text-[#8e8d8a]">
              {game.studio}
            </p>
          </div>
          <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[#787672] transition-colors duration-300 group-hover:text-[#a8a6a1]">
            {showIndex ? game.catalogNumber : game.year}
          </span>
        </div>
      )}
    </motion.button>
  );
});
