import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from '../../types/game';

interface CollectionRackProps {
  games: Game[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onSelectGame: (game: Game) => void;
  savedIds: Set<string>;
  onToggleSave: (gameId: string) => void;
  disableKeyboard?: boolean;
}

/**
 * Physical-shelf-inspired horizontal cover rack for the Collections page.
 * Renders PURE unmodified square cover artwork:
 * zero jewel cases, zero borders, zero platform badges, zero plastic chrome.
 */
export function CollectionRack({
  games,
  activeIndex,
  onChangeIndex,
  onSelectGame,
  savedIds,
  onToggleSave,
  disableKeyboard = false,
}: CollectionRackProps) {
  const prefersReducedMotion = useReducedMotion();
  const pointerStartX = useRef<number | null>(null);
  const pointerMoved = useRef(false);
  const wheelLockRef = useRef<number>(0);
  const [hoveredOffset, setHoveredOffset] = useState<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState(1280);

  const count = games.length;
  const safeIndex = count > 0 ? Math.min(Math.max(activeIndex, 0), count - 1) : 0;
  const activeGame = games[safeIndex];

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const step = useCallback(
    (delta: number) => {
      if (count <= 1) return;
      const next = (safeIndex + delta + count) % count;
      onChangeIndex(next);
    },
    [count, onChangeIndex, safeIndex]
  );

  useEffect(() => {
    if (disableKeyboard || count <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [count, disableKeyboard, step]);

  if (!activeGame) {
    return (
      <div className="flex min-h-[380px] items-center justify-center border-y border-[#eae8e3]/[0.07] py-20 text-center">
        <div>
          <p className="font-serif text-[28px] text-[#eae8e3]/75">
            No covers match this filter.
          </p>
          <p className="mt-2 text-[13px] text-[#787672]">
            Clear your genre filter to return to the full shelf.
          </p>
        </div>
      </div>
    );
  }

  const isMobile = viewportWidth < 640;
  const isTablet = viewportWidth >= 640 && viewportWidth < 1024;
  const coverSize = isMobile
    ? Math.min(viewportWidth - 84, 286)
    : isTablet
      ? 316
      : Math.min(Math.round(viewportWidth * 0.255), 372);

  const getRelativeOffset = (index: number) => {
    let diff = index - safeIndex;
    if (count > 2) {
      if (diff > count / 2) diff -= count;
      if (diff < -count / 2) diff += count;
    }
    return diff;
  };

  const getCoverTransform = (offset: number, isHovered: boolean) => {
    const abs = Math.abs(offset);
    const sign = Math.sign(offset);

    if (offset === 0) {
      return {
        x: 0,
        y: isHovered && !prefersReducedMotion ? -8 : -4,
        scale: isHovered && !prefersReducedMotion ? 1.03 : 1,
        rotateY: 0,
        opacity: 1,
        brightness: 1,
        zIndex: 40,
      };
    }

    // Calmer, shelf-like horizontal spread displaying up to 7 covers simultaneously
    const baseGap = isMobile ? coverSize * 0.64 : isTablet ? coverSize * 0.72 : coverSize * 0.8;
    const stepGap = isMobile ? coverSize * 0.34 : isTablet ? coverSize * 0.44 : coverSize * 0.48;
    const x = sign * (baseGap + (abs - 1) * stepGap);
    const scale = Math.max(0.58, 0.84 - (abs - 1) * 0.11);
    const rotateY = prefersReducedMotion ? 0 : -sign * Math.min(20 + (abs - 1) * 7, 34);
    const y = isHovered && !prefersReducedMotion ? -10 : abs * 6;
    const opacity = abs === 1 ? 0.96 : abs === 2 ? 0.72 : abs === 3 ? 0.42 : 0;
    const brightness = abs === 1 ? 0.74 : abs === 2 ? 0.52 : 0.34;

    return {
      x,
      y,
      scale: isHovered && !prefersReducedMotion ? scale * 1.04 : scale,
      rotateY,
      opacity,
      brightness: isHovered ? Math.min(1, brightness + 0.18) : brightness,
      zIndex: 40 - abs * 6,
    };
  };

  const isSaved = savedIds.has(activeGame.id);

  return (
    <div className="relative overflow-hidden py-6 md:py-10">
      {/* Subtle atmospheric color reflection beneath the shelf */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 bottom-0 -z-10"
        animate={{
          background: `radial-gradient(54% 62% at 50% 48%, ${activeGame.accentHex}22 0%, rgba(8,8,9,0) 74%)`,
        }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.9 }}
      />

      {/* Horizontal Cover Stage */}
      <div
        onWheel={(e) => {
          const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
          if (Math.abs(horizontal) < 16) return;
          const now = Date.now();
          if (now - wheelLockRef.current < 240) return;
          wheelLockRef.current = now;
          step(horizontal > 0 ? 1 : -1);
        }}
        onPointerDown={(e) => {
          pointerStartX.current = e.clientX;
          pointerMoved.current = false;
        }}
        onPointerMove={(e) => {
          if (pointerStartX.current === null) return;
          if (Math.abs(e.clientX - pointerStartX.current) > 10) {
            pointerMoved.current = true;
          }
        }}
        onPointerUp={(e) => {
          if (pointerStartX.current === null) return;
          const delta = e.clientX - pointerStartX.current;
          pointerStartX.current = null;
          if (Math.abs(delta) > 42) {
            step(delta < 0 ? 1 : -1);
          }
          window.setTimeout(() => {
            pointerMoved.current = false;
          }, 30);
        }}
        onPointerLeave={() => {
          pointerStartX.current = null;
          setHoveredOffset(null);
        }}
        className="rack-perspective relative mx-auto flex w-full max-w-[1600px] select-none items-center justify-center touch-pan-y"
        style={{ height: coverSize + 72 }}
      >
        {/* Minimalist side rail controls */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous cover in collection"
              className="absolute left-3 top-1/2 z-50 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] bg-[#080809]/70 text-[#8e8d8a] backdrop-blur-md transition-all hover:border-[#eae8e3]/[0.32] hover:text-[#eae8e3] md:left-8 md:flex"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next cover in collection"
              className="absolute right-3 top-1/2 z-50 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] bg-[#080809]/70 text-[#8e8d8a] backdrop-blur-md transition-all hover:border-[#eae8e3]/[0.32] hover:text-[#eae8e3] md:right-8 md:flex"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </>
        )}

        {/* Shelf Ground Shadow */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full blur-3xl"
          animate={{ backgroundColor: activeGame.accentHex, opacity: 0.18 }}
          transition={{ duration: 0.8 }}
          style={{ bottom: 14, width: coverSize * 1.6, height: 34 }}
        />

        <div className="preserve-3d relative flex h-full w-full items-center justify-center">
          {games.map((game, index) => {
            const offset = getRelativeOffset(index);
            const abs = Math.abs(offset);
            if (abs > 3) return null;

            const isCenter = offset === 0;
            const isHovered = hoveredOffset === offset;
            const t = getCoverTransform(offset, isHovered);

            return (
              <motion.div
                key={game.id}
                className="absolute cursor-pointer will-change-transform"
                style={{
                  width: coverSize,
                  height: coverSize,
                  zIndex: t.zIndex,
                }}
                initial={false}
                animate={{
                  x: t.x,
                  y: t.y,
                  scale: t.scale,
                  rotateY: t.rotateY,
                  opacity: t.opacity,
                }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.25 }
                    : { type: 'spring', stiffness: 220, damping: 28, mass: 0.88 }
                }
                onMouseEnter={() => setHoveredOffset(offset)}
                onMouseLeave={() => setHoveredOffset(null)}
                onClick={() => {
                  if (pointerMoved.current) return;
                  if (isCenter) onSelectGame(game);
                  else onChangeIndex(index);
                }}
                role="button"
                tabIndex={isCenter ? 0 : -1}
                aria-label={isCenter ? `Open ${game.title}` : `Focus ${game.title}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCenter) onSelectGame(game);
                    else onChangeIndex(index);
                  }
                }}
              >
                {/* PURE artwork only — zero borders, zero cases, zero overlays */}
                <div
                  className={`relative h-full w-full overflow-hidden bg-[#111114] transition-shadow duration-500 ${
                    isCenter
                      ? 'shadow-[0_40px_84px_-18px_rgba(0,0,0,0.98),0_12px_28px_-10px_rgba(0,0,0,0.8),0_0_50px_-20px_rgba(255,255,255,0.09)]'
                      : 'shadow-[0_24px_52px_-16px_rgba(0,0,0,0.9)]'
                  }`}
                >
                  <motion.img
                    src={game.cover}
                    alt={`${game.title} cover artwork`}
                    draggable={false}
                    animate={{ filter: `brightness(${t.brightness})` }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full object-cover"
                  />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Selected Cover Caption */}
      <div className="mx-auto mt-4 flex max-w-2xl flex-col items-center px-6 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeGame.id}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center"
          >
            <p className="font-mono text-[10.5px] tracking-[0.16em] text-[#787672] uppercase">
              <span className="tabular-nums text-[#eae8e3]">
                {String(safeIndex + 1).padStart(2, '0')}
              </span>{' '}
              / {String(count).padStart(2, '0')} · {activeGame.genre} · {activeGame.year}
            </p>
            <h2 className="mt-2 font-serif text-[clamp(2rem,4vw,3.15rem)] leading-[1.02] tracking-[-0.02em] text-[#eae8e3]">
              {activeGame.title}
            </h2>
            <p className="mt-1.5 text-[12.5px] text-[#8e8d8a]">
              {activeGame.studio} · {activeGame.mainStoryHours ?? activeGame.playtimeHours}
            </p>
            <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-[#8e8d8a]/95">
              {activeGame.logline}
            </p>
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectGame(activeGame)}
                className="group inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
              >
                <span>Open Page</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleSave(activeGame.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] transition-colors ${
                  isSaved
                    ? 'border-[#eae8e3]/35 bg-[#eae8e3]/10 text-[#eae8e3]'
                    : 'border-[#eae8e3]/[0.14] text-[#8e8d8a] hover:border-[#eae8e3]/[0.3] hover:text-[#eae8e3]'
                }`}
              >
                {isSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>In Shelf</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-3.5 w-3.5" strokeWidth={1.6} />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Divider tick scrubber */}
        <div
          className="mt-7 flex flex-wrap items-center justify-center gap-1.5"
          role="tablist"
          aria-label="Collection index ticks"
        >
          {games.map((game, i) => {
            const active = i === safeIndex;
            return (
              <button
                key={game.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Select ${game.title}`}
                onClick={() => onChangeIndex(i)}
                className="group flex h-6 items-center px-0.5 focus-visible:outline-none"
              >
                <span
                  className={`block transition-all duration-300 ${
                    active
                      ? 'h-[16px] w-[2px] bg-[#eae8e3]'
                      : 'h-[8px] w-[1.5px] bg-[#eae8e3]/22 group-hover:h-[12px] group-hover:bg-[#eae8e3]/55'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Mobile arrows */}
        {count > 1 && (
          <div className="mt-4 flex items-center gap-6 md:hidden">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous cover"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] text-[#8e8d8a]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <span className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
              Drag or swipe
            </span>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next cover"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] text-[#8e8d8a]"
            >
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
