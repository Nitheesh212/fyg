import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from '../types/game';

interface FeaturedCarouselProps {
  games: Game[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onSelectGame: (game: Game) => void;
  savedIds: Set<string>;
  onToggleSave: (gameId: string) => void;
  isModalOpen: boolean;
  kickerLabel?: string;
}

/**
 * Primary FYG browsing experience.
 * Emulates flipping through a curated physical CD collection using ONLY
 * pure borderless square cover artwork with perspective, depth, and tactile spring physics.
 */
export function FeaturedCarousel({
  games,
  activeIndex,
  onChangeIndex,
  onSelectGame,
  savedIds,
  onToggleSave,
  isModalOpen,
  kickerLabel,
}: FeaturedCarouselProps) {
  const prefersReducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const pointerStartX = useRef<number | null>(null);
  const pointerMoved = useRef(false);
  const wheelLockRef = useRef<number>(0);
  const [hoveredOffset, setHoveredOffset] = useState<number | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 820 });

  const count = games.length;
  const safeIdx = count > 0 ? Math.min(Math.max(activeIndex, 0), count - 1) : 0;
  const activeGame = games[safeIdx];
  const isSaved = activeGame ? savedIds.has(activeGame.id) : false;

  // Measure viewport so covers and controls always fit above the fold on short laptops
  useEffect(() => {
    const updateSize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    updateSize();
    window.addEventListener('resize', updateSize, { passive: true });
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const step = useCallback(
    (delta: number) => {
      const next = (activeIndex + delta + count) % count;
      onChangeIndex(next);
    },
    [activeIndex, count, onChangeIndex]
  );

  // Keyboard navigation (disabled when search/detail modal is open)
  useEffect(() => {
    if (isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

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
  }, [isModalOpen, step]);

  // Gentle horizontal trackpad / wheel scrubbing on carousel stage
  const handleWheel = (e: React.WheelEvent) => {
    const dominantDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (Math.abs(dominantDelta) < 16) return;

    const now = Date.now();
    if (now - wheelLockRef.current < 260) return;
    wheelLockRef.current = now;
    step(dominantDelta > 0 ? 1 : -1);
  };

  // Pointer drag / touch swipe
  const handlePointerDown = (e: React.PointerEvent) => {
    pointerStartX.current = e.clientX;
    pointerMoved.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pointerStartX.current === null) return;
    if (Math.abs(e.clientX - pointerStartX.current) > 10) {
      pointerMoved.current = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (pointerStartX.current === null) return;
    const diff = e.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(diff) > 48) {
      step(diff < 0 ? 1 : -1);
    }
    window.setTimeout(() => {
      pointerMoved.current = false;
    }, 30);
  };

  if (!activeGame) return null;

  // Responsive geometry for pure square cover artwork stack (clamped by both width & height)
  const isMobile = viewport.width < 640;
  const isTablet = viewport.width >= 640 && viewport.width < 1024;
  const widthCap = isMobile
    ? Math.min(viewport.width - 76, 290)
    : isTablet
      ? 330
      : Math.min(Math.round(viewport.width * 0.285), 408);
  const heightCap = isMobile
    ? Math.max(210, viewport.height - 430)
    : Math.max(240, viewport.height - 432);
  const coverSize = Math.min(widthCap, heightCap);

  // Shortest circular offset in [-floor(count/2), +floor(count/2)]
  const getRelativeOffset = (index: number) => {
    let diff = index - activeIndex;
    if (diff > count / 2) diff -= count;
    if (diff < -count / 2) diff += count;
    return diff;
  };

  // Spatial rack transform reminiscent of flipping CD sleeves upright
  const getTransformForOffset = (offset: number, isHovered: boolean) => {
    const abs = Math.abs(offset);
    const sign = Math.sign(offset);

    if (offset === 0) {
      return {
        x: 0,
        y: isHovered && !prefersReducedMotion ? -8 : 0,
        z: 40,
        scale: isHovered && !prefersReducedMotion ? 1.028 : 1,
        rotateY: 0,
        opacity: 1,
        brightness: 1,
        zIndex: 30,
      };
    }

    const baseGap = isMobile ? coverSize * 0.58 : isTablet ? coverSize * 0.6 : coverSize * 0.68;
    const tightStep = isMobile ? coverSize * 0.25 : isTablet ? coverSize * 0.28 : coverSize * 0.31;
    const x = sign * (baseGap + (abs - 1) * tightStep);
    const scale = Math.max(0.56, 0.8 - (abs - 1) * 0.085);
    const rotateY = prefersReducedMotion ? 0 : -sign * Math.min(34 + (abs - 1) * 7, 48);
    const y = isHovered && !prefersReducedMotion ? -10 : abs * 4;
    const opacity = abs === 1 ? 0.92 : abs === 2 ? 0.62 : abs === 3 ? 0.3 : 0;
    const brightness = abs === 1 ? 0.68 : abs === 2 ? 0.44 : 0.26;

    return {
      x,
      y,
      z: -abs * 110,
      scale: isHovered && !prefersReducedMotion ? scale * 1.035 : scale,
      rotateY,
      opacity,
      brightness: isHovered ? Math.min(1, brightness + 0.18) : brightness,
      zIndex: 30 - abs * 4,
    };
  };

  return (
    <section
      id="top"
      aria-label="Featured game collection"
      className="relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-16 pb-7 md:pt-20 md:pb-8"
    >
      {/* Ultra-restrained ambient atmospheric wash tinted to the active cover */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        animate={{
          background: `radial-gradient(62% 52% at 50% 42%, ${activeGame.accentHex}24 0%, rgba(8,8,9,0) 72%)`,
        }}
        transition={{ duration: prefersReducedMotion ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* Quiet hairline top metadata rail */}
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-6 md:px-10">
        <div className="flex items-center gap-3 font-mono text-[10.5px] tracking-[0.16em] text-[#8e8d8a] uppercase">
          <span className="tabular-nums text-[#eae8e3]">
            {String(activeIndex + 1).padStart(2, '0')}
          </span>
          <span className="text-[#565553]">/</span>
          <span className="tabular-nums text-[#787672]">
            {String(count).padStart(2, '0')}
          </span>
          <span className="ml-2 hidden text-[#787672] sm:inline">—</span>
          <span className="hidden text-[#8e8d8a] sm:inline">Selected Archive</span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase">
          <span>{activeGame.genre}</span>
          <span>·</span>
          <span className="tabular-nums">{activeGame.year}</span>
        </div>
      </div>

      {/* Physical Collection Carousel Stage */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          pointerStartX.current = null;
          setHoveredOffset(null);
        }}
        className="rack-perspective relative mx-auto my-auto flex w-full max-w-[1520px] select-none items-center justify-center touch-pan-y"
        style={{ height: coverSize + 56 }}
      >
        {/* Subtle floor light reflection plane beneath the selected cover */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full blur-3xl"
          animate={{
            backgroundColor: activeGame.accentHex,
            opacity: 0.16,
          }}
          transition={{ duration: 0.9 }}
          style={{
            bottom: 10,
            width: coverSize * 1.15,
            height: 44,
          }}
        />

        {/* Side navigation arrows — understated gallery controls */}
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label="Previous cover"
          className="absolute left-3 top-1/2 z-40 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] bg-[#080809]/65 text-[#8e8d8a] backdrop-blur-md transition-all duration-300 hover:border-[#eae8e3]/[0.3] hover:text-[#eae8e3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/60 md:left-8 md:flex"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => step(1)}
          aria-label="Next cover"
          className="absolute right-3 top-1/2 z-40 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] bg-[#080809]/65 text-[#8e8d8a] backdrop-blur-md transition-all duration-300 hover:border-[#eae8e3]/[0.3] hover:text-[#eae8e3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/60 md:right-8 md:flex"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
        </button>

        {/* Covers */}
        <div className="preserve-3d relative flex h-full w-full items-center justify-center">
          {games.map((game, index) => {
            const offset = getRelativeOffset(index);
            const abs = Math.abs(offset);
            if (abs > 3) return null;

            const isCenter = offset === 0;
            const isHovered = hoveredOffset === offset;
            const t = getTransformForOffset(offset, isHovered);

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
                    : { type: 'spring', stiffness: 210, damping: 28, mass: 0.9 }
                }
                onMouseEnter={() => setHoveredOffset(offset)}
                onMouseLeave={() => setHoveredOffset(null)}
                onClick={() => {
                  if (pointerMoved.current) return;
                  if (isCenter) {
                    onSelectGame(game);
                  } else {
                    onChangeIndex(index);
                  }
                }}
                role="button"
                tabIndex={isCenter ? 0 : -1}
                aria-label={
                  isCenter
                    ? `Open ${game.title} details`
                    : `Select ${game.title}`
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isCenter) onSelectGame(game);
                    else onChangeIndex(index);
                  }
                }}
              >
                {/* PURE original cover artwork — zero cases, zero borders, zero chrome */}
                <div
                  className={`relative h-full w-full overflow-hidden bg-[#111114] transition-shadow duration-500 ${
                    isCenter
                      ? 'shadow-[0_42px_90px_-20px_rgba(0,0,0,0.98),0_10px_28px_-8px_rgba(0,0,0,0.8),0_0_48px_-18px_rgba(255,255,255,0.08)]'
                      : 'shadow-[0_24px_54px_-18px_rgba(0,0,0,0.88)]'
                  }`}
                >
                  <motion.img
                    src={game.cover}
                    alt={`${game.title} cover artwork`}
                    draggable={false}
                    animate={{ filter: `brightness(${t.brightness})` }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full object-cover"
                  />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Editorial Caption & Index Scrubber beneath the selected cover */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center px-6 text-center md:px-10">
        <motion.div
          key={activeGame.id}
          initial={prefersReducedMotion ? { opacity: 0.7 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="flex max-w-xl flex-col items-center"
        >
          {kickerLabel && (
            <span className="mb-3 inline-flex items-center rounded-full border border-[#eae8e3]/[0.14] bg-[#eae8e3]/[0.04] px-3 py-0.5 font-mono text-[10px] tracking-[0.14em] text-[#eae8e3]/75 uppercase">
              {kickerLabel}
            </span>
          )}
          <h1 className="font-serif text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[0.98] tracking-[-0.02em] text-[#eae8e3]">
              {activeGame.title}
            </h1>
            <p className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] tracking-[0.02em] text-[#8e8d8a]">
              <span>{activeGame.studio}</span>
              <span className="text-[#565553]">·</span>
              <span className="font-mono text-[11px] tabular-nums">
                {activeGame.mainStoryHours ?? activeGame.playtimeHours}
              </span>
              <span className="text-[#565553]">·</span>
              <span className="font-mono text-[11px] tabular-nums text-[#eae8e3]/75">
                {activeGame.rating}/100
              </span>
            </p>
            <p className="mt-3.5 max-w-md text-[13.5px] leading-relaxed text-[#8e8d8a]/95">
              {activeGame.logline}
            </p>

            {/* Restrained Actions */}
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectGame(activeGame)}
                className="group inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium tracking-[0.01em] text-[#080809] transition-all duration-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#eae8e3]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080809]"
              >
                <span>Inspect</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>

              <button
                type="button"
                onClick={() => onToggleSave(activeGame.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-4.5 py-2.5 text-[12px] tracking-[0.01em] transition-all duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/60 ${
                  isSaved
                    ? 'border-[#eae8e3]/35 bg-[#eae8e3]/10 text-[#eae8e3]'
                    : 'border-[#eae8e3]/[0.12] bg-transparent text-[#8e8d8a] hover:border-[#eae8e3]/[0.3] hover:text-[#eae8e3]'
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

        {/* Physical divider-tab style index ruler */}
        <div
          className="mt-6 flex items-center justify-center gap-1.5 sm:gap-2"
          role="tablist"
          aria-label="Browse collection index"
        >
          {games.map((game, i) => {
            const active = i === activeIndex;
            return (
              <button
                key={game.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Jump to ${game.title}`}
                onClick={() => onChangeIndex(i)}
                className="group flex h-7 items-center px-0.5 focus-visible:outline-none"
              >
                <span
                  className={`block transition-all duration-400 ${
                    active
                      ? 'h-[18px] w-[2px] bg-[#eae8e3]'
                      : 'h-[9px] w-[1.5px] bg-[#eae8e3]/20 group-hover:h-[13px] group-hover:bg-[#eae8e3]/55'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Mobile arrows */}
        <div className="mt-4 flex items-center gap-6 md:hidden">
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous cover"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] text-[#8e8d8a] active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <span className="font-mono text-[10.5px] tracking-[0.14em] text-[#565553] uppercase">
            Swipe
          </span>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next cover"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#eae8e3]/[0.12] text-[#8e8d8a] active:scale-95"
          >
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </section>
  );
}
