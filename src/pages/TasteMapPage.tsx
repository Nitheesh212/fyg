import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Bookmark, Check, ChevronDown, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DiscoverySections } from '../components/DiscoverySections';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { buildTfIdfModel, getRecommendationsForSeeds } from '../lib/tasteEngine';
import { DIMENSION_LABELS, Game, SHELF_STATUS_META } from '../types/game';

interface NodePos {
  id: string;
  x: number;
  y: number;
  role: 'seed' | 'bridge' | 'candidate';
}

const ELIGIBLE_STATUSES = new Set([
  'playing',
  'played',
  'completed',
  'playing_completed',
  'want_to_play',
]);

/**
 * FYG Taste Map — quiet, uncrowded network driven strictly by games the user
 * has marked as Currently Playing, Played, or Completed on their Personal Shelf.
 */
export function TasteMapPage() {
  const prefersReducedMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const {
    savedIds,
    toggleSave,
    entries,
    libraryLoading,
    onboardingDismissed,
    seedGameIds,
  } = useLibrary();
  const { games, getGameById, fetchGameDetail, source, expandTastePoolForSeeds } =
    useCatalogue();

  const [showOnboarding, setShowOnboarding] = useState(
    !onboardingDismissed && seedGameIds.length < 3 && Object.keys(entries).length === 0
  );

  const [hydratedShelfGames, setHydratedShelfGames] = useState<Record<string, Game>>({});
  const [expanding, setExpanding] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [shelfPickerOpen, setShelfPickerOpen] = useState(false);
  const [shelfSearch, setShelfSearch] = useState('');
  const [shelfStatusFilter, setShelfStatusFilter] = useState<'all' | 'playing' | 'played' | 'completed' | 'want_to_play'>('all');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const autoExpandedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const canvasRef = useRef<HTMLDivElement>(null);
  const coverRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [measuredEdges, setMeasuredEdges] = useState<
    Array<{
      key: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      score: number;
      targetId: string;
      seedId: string;
    }>
  >([]);

  // Only games the user is Playing, has Played, or has Completed act as Taste Map seeds
  const eligibleShelfIds = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => ELIGIBLE_STATUSES.has(e.status))
        .map((e) => e.gameId),
    [entries]
  );

  // Ensure every eligible Shelf game is hydrated with full RAWG genres & tags
  useEffect(() => {
    if (source !== 'rawg' || eligibleShelfIds.length === 0) return;
    let cancelled = false;
    for (const id of eligibleShelfIds) {
      const existing = games.find((g) => g.id === id);
      const alreadyHydrated = hydratedShelfGames[id];
      const needsGenres =
        !alreadyHydrated &&
        (!existing ||
          !existing.rawgGenreSlugs ||
          existing.rawgGenreSlugs.length === 0 ||
          !existing.rawgTagSlugs ||
          existing.rawgTagSlugs.length === 0);
      if (needsGenres) {
        fetchGameDetail(id).then((detail) => {
          if (!cancelled && detail) {
            setHydratedShelfGames((prev) => ({ ...prev, [id]: detail }));
          }
        });
      }
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligibleShelfIds, source]);

  // Build local Taste Model combining the catalogue + hydrated Shelf games
  const combinedGames = useMemo(() => {
    const seen = new Set<string>();
    const out: Game[] = [];
    for (const g of [...Object.values(hydratedShelfGames), ...games]) {
      if (!seen.has(g.id)) {
        seen.add(g.id);
        out.push(g);
      }
    }
    return out;
  }, [games, hydratedShelfGames]);

  const localModel = useMemo(() => buildTfIdfModel(combinedGames), [combinedGames]);

  const eligibleShelfGames = useMemo(
    () =>
      eligibleShelfIds
        .map((id) => localModel.gamesById.get(id) ?? getGameById(id))
        .filter((g): g is Game => Boolean(g)),
    [eligibleShelfIds, getGameById, localModel]
  );

  const [selectedSeeds, setSelectedSeeds] = useState<string[]>([]);

  // Keep selected seeds synced cleanly to the user's actual played/playing Shelf games
  useEffect(() => {
    const validSet = new Set(eligibleShelfGames.map((g) => g.id));
    const querySeed = searchParams.get('seed');

    setSelectedSeeds((prev) => {
      const stillValid = prev.filter((id) => validSet.has(id));
      if (stillValid.length > 0) return stillValid;
      if (querySeed && validSet.has(querySeed)) return [querySeed];
      return eligibleShelfGames.slice(0, 4).map((g) => g.id);
    });
  }, [eligibleShelfGames, searchParams]);

  const toggleSeed = (gameId: string) => {
    setSelectedSeeds((prev) => {
      if (prev.includes(gameId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== gameId);
      }
      if (prev.length >= 4) return [...prev.slice(1), gameId];
      return [...prev, gameId];
    });
  };

  // Automatically expand the Taste pool dynamically using the real RAWG genres
  // and distinctive gameplay tags of the active seed games (e.g. Racing, Sports,
  // Fighting, Platformer, etc. — never limited to the initial cached games).
  const activeSeedGames = useMemo(
    () =>
      selectedSeeds
        .map((id) => localModel.gamesById.get(id))
        .filter((g): g is Game => Boolean(g)),
    [localModel, selectedSeeds]
  );

  const filteredPickerGames = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    return eligibleShelfGames.filter((game) => {
      const status = entries[game.id]?.status;
      if (shelfStatusFilter !== 'all') {
        if (shelfStatusFilter === 'playing') {
          if (status !== 'playing' && status !== 'playing_completed') return false;
        } else if (shelfStatusFilter === 'completed') {
          if (status !== 'completed' && status !== 'playing_completed') return false;
        } else if (status !== shelfStatusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        game.title.toLowerCase().includes(q) ||
        (game.genre ?? '').toLowerCase().includes(q) ||
        (game.rawgGenreNames ?? []).some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [eligibleShelfGames, entries, shelfSearch, shelfStatusFilter]);

  const seedExpansionKey = useMemo(() => {
    if (activeSeedGames.length === 0) return '';
    return activeSeedGames
      .map(
        (g) =>
          `${g.id}:${(g.rawgGenreSlugs ?? []).join(',')}`
      )
      .sort()
      .join('|');
  }, [activeSeedGames]);

  useEffect(() => {
    if (source !== 'rawg' || !seedExpansionKey) return;
    if (autoExpandedKeysRef.current.has(seedExpansionKey)) return;
    autoExpandedKeysRef.current.add(seedExpansionKey);

    let cancelled = false;
    setExpanding(true);
    expandTastePoolForSeeds(activeSeedGames, { deep: false }).finally(() => {
      if (!cancelled) setExpanding(false);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedExpansionKey, source]);

  // Strictly recommend games NOT already on the user's Shelf
  const recommendations = useMemo(
    () =>
      getRecommendationsForSeeds(localModel, selectedSeeds, {
        excludeIds: new Set([...savedIds, ...selectedSeeds]),
        limit: 8,
        entries,
      }),
    [entries, localModel, savedIds, selectedSeeds]
  );

  const { nodes, edgeDefs } = useMemo(() => {
    const builtNodes: NodePos[] = [];
    const posMap = new Map<string, NodePos>();

    const seedCount = selectedSeeds.length;
    selectedSeeds.forEach((id, idx) => {
      const y = isMobile
        ? seedCount === 1
          ? 50
          : 18 + (idx / Math.max(seedCount - 1, 1)) * 64
        : seedCount === 1
          ? 50
          : 15 + (idx / Math.max(seedCount - 1, 1)) * 70;
      const x = isMobile ? 18 : seedCount === 1 ? 22 : 12 + (idx % 2) * 14;
      const node: NodePos = { id, x, y, role: 'seed' };
      builtNodes.push(node);
      posMap.set(id, node);
    });

    const visibleRecs = recommendations.slice(0, 6);
    visibleRecs.forEach((rec, idx) => {
      const colShift = idx % 2 === 0 ? 0 : 22;
      const x = isMobile ? 80 : Math.min(84, 56 + colShift);
      const y = isMobile
        ? visibleRecs.length === 1
          ? 50
          : 15 + (idx / Math.max(visibleRecs.length - 1, 1)) * 72
        : 16 + (idx / Math.max(visibleRecs.length - 1, 1)) * 68;
      const node: NodePos = {
        id: rec.game.id,
        x,
        y,
        role: rec.bridgeBonus ? 'bridge' : 'candidate',
      };
      builtNodes.push(node);
      posMap.set(rec.game.id, node);
    });

    const builtDefs: Array<{
      key: string;
      score: number;
      targetId: string;
      seedId: string;
    }> = [];

    for (const rec of visibleRecs) {
      if (!posMap.has(rec.game.id)) continue;
      for (const link of rec.connectedSeeds) {
        if (link.breakdown.score < 0.12) continue;
        if (!posMap.has(link.seed.id)) continue;
        builtDefs.push({
          key: `${link.seed.id}->${rec.game.id}`,
          score: link.breakdown.score,
          targetId: rec.game.id,
          seedId: link.seed.id,
        });
      }
    }

    return { nodes: builtNodes, edgeDefs: builtDefs };
  }, [isMobile, recommendations, selectedSeeds]);

  // Measure the exact pixel edges of every cover artwork so SVG connectors lock on tightly
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      setCanvasSize({ width: rect.width, height: rect.height });

      const nextEdges: Array<{
        key: string;
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        score: number;
        targetId: string;
        seedId: string;
      }> = [];

      for (const def of edgeDefs) {
        const fromEl = coverRefs.current[def.seedId];
        const toEl = coverRefs.current[def.targetId];
        if (!fromEl || !toEl) continue;

        const r1 = fromEl.getBoundingClientRect();
        const r2 = toEl.getBoundingClientRect();

        // Exit cleanly from the right-center edge of the seed cover,
        // enter cleanly at the left-center edge of the discovery cover.
        nextEdges.push({
          key: def.key,
          x1: r1.right - rect.left,
          y1: r1.top - rect.top + r1.height / 2,
          x2: r2.left - rect.left,
          y2: r2.top - rect.top + r2.height / 2,
          score: def.score,
          targetId: def.targetId,
          seedId: def.seedId,
        });
      }

      setMeasuredEdges(nextEdges);
    };

    measure();
    // Re-measure after spring scale/layout frame settles
    const rafId = window.requestAnimationFrame(measure);
    const timerId = window.setTimeout(measure, 320);

    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    window.addEventListener('resize', measure);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [edgeDefs, nodes, focusedId]);

  const activeRec = useMemo(() => {
    if (focusedId) {
      const match = recommendations.find((r) => r.game.id === focusedId);
      if (match) return match;
    }
    return recommendations[0] ?? null;
  }, [focusedId, recommendations]);

  const activeGame = activeRec?.game;

  return (
    <main className="min-h-screen pt-24 pb-28">
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Header */}
        <header className="flex flex-col justify-between gap-6 border-b border-[#eae8e3]/[0.08] pb-8 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Taste Map &amp; Discovery
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.5rem,4.8vw,3.9rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              Follow the threads
            </h1>
            <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-[#8e8d8a]">
              An interactive map built from your shelf, paired with curated
              recommendations, genres, and fresh archive cuts below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowOnboarding((prev) => !prev)}
              className="rounded-full border border-[#eae8e3]/[0.14] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.34]"
            >
              {showOnboarding ? 'Hide Taste Picker' : 'Tune Taste'}
            </button>
            {source === 'rawg' && eligibleShelfGames.length > 0 && (
              <button
                type="button"
                disabled={expanding}
                onClick={async () => {
                  setExpanding(true);
                  try {
                    const seeds = selectedSeeds
                      .map((id) => localModel.gamesById.get(id))
                      .filter((g): g is Game => Boolean(g));
                    await expandTastePoolForSeeds(seeds, { deep: true });
                  } finally {
                    setExpanding(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>{expanding ? 'Finding matches…' : 'Discover deeper'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Calm Loading / Empty State when user hasn't added Played / Playing / Completed games yet */}
        {libraryLoading && eligibleShelfGames.length === 0 ? (
          <section className="mx-auto mt-16 max-w-xl border border-[#eae8e3]/[0.08] bg-[#0b0b0e] px-8 py-20 text-center">
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Loading your shelf…
            </p>
          </section>
        ) : eligibleShelfGames.length === 0 ? (
          <section className="mx-auto mt-16 max-w-xl border border-[#eae8e3]/[0.08] bg-[#0b0b0e] px-8 py-20 text-center">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              Personal Shelf Empty
            </p>
            <h2 className="mt-3 font-serif text-[32px] leading-tight text-[#eae8e3]">
              Your Taste Map waits for your first game.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-[13.5px] leading-relaxed text-[#8e8d8a]">
              Add any game and mark it{' '}
              <span className="text-[#eae8e3]">Currently Playing</span>,{' '}
              <span className="text-[#eae8e3]">Want to Play</span>,{' '}
              <span className="text-[#eae8e3]">Played</span>, or{' '}
              <span className="text-[#eae8e3]">Completed</span>. We’ll map real
              connections and recommend titles you haven’t added yet.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/collections?tab=archive"
                className="rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
              >
                Explore Archive
              </Link>
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38]"
              >
                Tune Taste
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Compact Seed Selector — shows only active seeds by default; expands full shelf on click */}
            <section className="mt-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Active seeds · {selectedSeeds.length} / 4 selected
                </p>
                <Link
                  to="/shelf"
                  className="text-[11.5px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
                >
                  Manage shelf →
                </Link>
              </div>

              {/* Active seeds row + toggle button */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                {activeSeedGames.map((game) => {
                  const status = entries[game.id]?.status;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => toggleSeed(game.id)}
                      title={
                        selectedSeeds.length > 1
                          ? `Remove ${game.title} from active seeds`
                          : 'At least 1 seed stays active'
                      }
                      className="group flex shrink-0 items-center gap-2 rounded-full border border-[#eae8e3]/45 bg-[#eae8e3]/10 py-1 pr-3 pl-1 text-[#eae8e3] transition-colors hover:border-[#eae8e3]/70"
                    >
                      <img
                        src={game.cover}
                        alt=""
                        decoding="async"
                        className="h-7 w-7 rounded-full object-cover"
                      />
                      <span className="max-w-[160px] truncate text-[12px]">{game.title}</span>
                      {status && (
                        <span className="hidden font-mono text-[9px] tracking-[0.06em] text-[#eae8e3]/60 uppercase sm:inline">
                          {SHELF_STATUS_META[status].shortLabel}
                        </span>
                      )}
                      {selectedSeeds.length > 1 && (
                        <X className="h-3 w-3 text-[#eae8e3]/55 transition-colors group-hover:text-[#eae8e3]" strokeWidth={1.8} />
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-expanded={shelfPickerOpen}
                  onClick={() => setShelfPickerOpen((prev) => !prev)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-[12px] transition-colors ${
                    shelfPickerOpen
                      ? 'border-[#eae8e3]/40 bg-[#eae8e3]/[0.08] text-[#eae8e3]'
                      : 'border-[#eae8e3]/[0.16] text-[#8e8d8a] hover:border-[#eae8e3]/[0.35] hover:text-[#eae8e3]'
                  }`}
                >
                  <span>
                    {shelfPickerOpen
                      ? 'Hide full shelf'
                      : `Choose from shelf (${eligibleShelfGames.length})`}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      shelfPickerOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.6}
                  />
                </button>
              </div>

              {/* Expandable Full Shelf Picker */}
              <AnimatePresence initial={false}>
                {shelfPickerOpen && (
                  <motion.div
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-3.5 border border-[#eae8e3]/[0.1] bg-[#0b0b0e] p-4 sm:p-5"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="relative flex-1 sm:max-w-xs">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#787672]"
                          strokeWidth={1.6}
                        />
                        <input
                          type="text"
                          value={shelfSearch}
                          onChange={(e) => setShelfSearch(e.target.value)}
                          placeholder="Filter your shelf…"
                          aria-label="Filter your shelf games"
                          className="w-full border border-[#eae8e3]/[0.12] bg-[#080809] py-2 pr-8 pl-9 text-[12.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                        />
                        {shelfSearch && (
                          <button
                            type="button"
                            onClick={() => setShelfSearch('')}
                            aria-label="Clear filter"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#787672] hover:text-[#eae8e3]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'playing', label: 'Playing' },
                            { id: 'played', label: 'Played' },
                            { id: 'completed', label: 'Completed' },
                            { id: 'want_to_play', label: 'Want to Play' },
                          ] as const
                        ).map((tab) => {
                          const active = shelfStatusFilter === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setShelfStatusFilter(tab.id)}
                              className={`shrink-0 rounded-full px-3 py-1 font-mono text-[9.5px] tracking-[0.06em] uppercase transition-colors ${
                                active
                                  ? 'bg-[#eae8e3] text-[#080809]'
                                  : 'border border-[#eae8e3]/[0.1] text-[#8e8d8a] hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]'
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-4 max-h-[280px] overflow-y-auto pr-1">
                      {filteredPickerGames.length === 0 ? (
                        <p className="py-8 text-center text-[12.5px] text-[#787672]">
                          No games on your shelf match this filter.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {filteredPickerGames.map((game) => {
                            const isSeed = selectedSeeds.includes(game.id);
                            const status = entries[game.id]?.status;
                            return (
                              <button
                                key={game.id}
                                type="button"
                                onClick={() => toggleSeed(game.id)}
                                className={`group flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3 pl-1 transition-colors ${
                                  isSeed
                                    ? 'border-[#eae8e3]/55 bg-[#eae8e3]/12 text-[#eae8e3]'
                                    : 'border-[#eae8e3]/[0.1] text-[#8e8d8a] hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]'
                                }`}
                              >
                                <img
                                  src={game.cover}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  className="h-6 w-6 rounded-full object-cover"
                                />
                                <span className="max-w-[180px] truncate text-[12px]">
                                  {game.title}
                                </span>
                                {status && (
                                  <span className="font-mono text-[9px] tracking-[0.06em] text-[#787672] uppercase">
                                    {SHELF_STATUS_META[status].shortLabel}
                                  </span>
                                )}
                                {isSeed && (
                                  <Check className="h-3 w-3 shrink-0 text-[#eae8e3]" strokeWidth={2.2} />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#eae8e3]/[0.07] pt-3 text-[11.5px]">
                      <span className="font-mono text-[10px] tracking-[0.1em] text-[#787672] uppercase">
                        Showing {filteredPickerGames.length} of {eligibleShelfGames.length} · Select up to 4
                      </span>
                      <button
                        type="button"
                        onClick={() => setShelfPickerOpen(false)}
                        className="rounded-full bg-[#eae8e3] px-4 py-1 text-[11.5px] font-medium text-[#080809] transition-colors hover:bg-white"
                      >
                        Done
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Interactive Graph Canvas + Connection Dossier */}
            <section className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div
                ref={canvasRef}
                className="relative block min-h-[580px] overflow-hidden border border-[#eae8e3]/[0.08] bg-[#0a0a0d] md:min-h-[660px] lg:col-span-8"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(46% 52% at 24% 50%, rgba(234,232,227,0.04) 0%, rgba(8,8,9,0) 70%), radial-gradient(44% 52% at 72% 50%, rgba(234,232,227,0.03) 0%, rgba(8,8,9,0) 72%)',
                  }}
                />

                <span className="absolute left-4 top-4 font-mono text-[9px] tracking-[0.16em] text-[#787672] uppercase md:left-6 md:top-5 md:text-[9.5px] md:tracking-[0.18em]">
                  <span className="md:hidden">Your Shelf</span>
                  <span className="hidden md:inline">Your Played Games</span>
                </span>
                <span className="absolute right-4 top-4 font-mono text-[9px] tracking-[0.16em] text-[#787672] uppercase md:right-6 md:top-5 md:text-[9.5px] md:tracking-[0.18em]">
                  <span className="md:hidden">Next Up</span>
                  <span className="hidden md:inline">Recommended Next</span>
                </span>

                {canvasSize.width > 0 && canvasSize.height > 0 && (
                  <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    {measuredEdges.map((edge) => {
                      const isHighlighted =
                        activeRec?.game.id === edge.targetId ||
                        focusedId === edge.seedId;
                      const dx = Math.max(isMobile ? 26 : 48, (edge.x2 - edge.x1) * 0.48);
                      const path = `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx} ${edge.y1}, ${edge.x2 - dx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
                      const strokeOpacity = isHighlighted
                        ? Math.min(0.85, 0.36 + edge.score * 0.65)
                        : 0.14;
                      return (
                        <g key={edge.key}>
                          <path
                            d={path}
                            fill="none"
                            stroke="#eae8e3"
                            strokeOpacity={strokeOpacity}
                            strokeWidth={isHighlighted ? 1.5 : 1}
                            style={{
                              transition: prefersReducedMotion
                                ? 'none'
                                : 'stroke-opacity 280ms ease, stroke-width 280ms ease',
                            }}
                          />
                          <circle
                            cx={edge.x1}
                            cy={edge.y1}
                            r={isHighlighted ? 2.5 : 1.75}
                            fill="#eae8e3"
                            fillOpacity={strokeOpacity}
                          />
                          <circle
                            cx={edge.x2}
                            cy={edge.y2}
                            r={isHighlighted ? 2.5 : 1.75}
                            fill="#eae8e3"
                            fillOpacity={strokeOpacity}
                          />
                        </g>
                      );
                    })}
                  </svg>
                )}

                {nodes.map((node) => {
                  const game = localModel.gamesById.get(node.id);
                  if (!game) return null;
                  const isSeed = node.role === 'seed';
                  const isFocused = activeRec?.game.id === node.id;
                  const sizePx = isMobile
                    ? isSeed
                      ? 52
                      : node.role === 'bridge'
                        ? 48
                        : 44
                    : isSeed
                      ? 84
                      : node.role === 'bridge'
                        ? 78
                        : 68;

                  return (
                    <div
                      key={node.id}
                      style={{
                        left: `${node.x}%`,
                        top: `${node.y}%`,
                        transform: `translate(-50%, -${sizePx / 2}px)`,
                      }}
                      className="absolute flex flex-col items-center"
                    >
                      <motion.button
                        type="button"
                        initial={false}
                        animate={{
                          scale: isFocused ? 1.08 : 1,
                        }}
                        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                        onClick={() => {
                          if (!isSeed) setFocusedId(node.id);
                        }}
                        onMouseEnter={() => {
                          if (!isSeed) setFocusedId(node.id);
                        }}
                        className={`group flex flex-col items-center focus-visible:outline-none ${
                          isSeed ? 'cursor-default' : 'cursor-pointer'
                        }`}
                        aria-label={`${game.title}${isSeed ? ' (from your shelf)' : ' (recommended)'}`}
                      >
                        <div
                          ref={(el) => {
                            coverRefs.current[node.id] = el;
                          }}
                          style={{ width: sizePx, height: sizePx }}
                          className={`relative aspect-square overflow-hidden bg-[#111114] shadow-[0_18px_36px_-10px_rgba(0,0,0,0.95)] transition-shadow duration-300 ${
                            isFocused
                              ? 'shadow-[0_24px_50px_-8px_rgba(0,0,0,1),0_0_32px_-12px_rgba(234,232,227,0.22)]'
                              : ''
                          }`}
                        >
                          <img
                            src={game.cover}
                            alt={game.title}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      </motion.button>
                      <span
                        className={`pointer-events-none mt-1.5 line-clamp-2 max-w-[92px] text-center font-mono text-[8.5px] leading-tight tracking-[0.03em] md:mt-2 md:line-clamp-none md:max-w-[144px] md:text-[9.5px] md:tracking-[0.04em] ${
                          isSeed || isFocused ? 'text-[#eae8e3]' : 'text-[#8e8d8a]'
                        }`}
                      >
                        {game.title}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Connection Dossier */}
              <aside className="flex flex-col border border-[#eae8e3]/[0.09] bg-[#0c0c0f] p-6 lg:col-span-4">
                {activeRec && activeGame ? (
                  <>
                    <div className="flex items-start gap-4">
                      <img
                        src={activeGame.cover}
                        alt={activeGame.title}
                        className="h-24 w-24 shrink-0 object-cover shadow-[0_16px_32px_-12px_rgba(0,0,0,0.95)]"
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-[9.5px] tracking-[0.14em] text-[#787672] uppercase">
                          {activeRec.bridgeBonus
                            ? 'Cross-Seed Bridge'
                            : 'Recommended Next'}
                        </p>
                        <h2 className="mt-1 font-serif text-[28px] leading-tight text-[#eae8e3]">
                          {activeGame.title}
                        </h2>
                        <p className="mt-0.5 text-[12px] text-[#8e8d8a]">
                          {activeGame.studio} · {activeGame.year}
                        </p>
                      </div>
                    </div>

                    <p className="mt-5 text-[13px] leading-relaxed text-[#8e8d8a]">
                      {activeGame.logline}
                    </p>

                    <div className="mt-6 border-t border-[#eae8e3]/[0.08] pt-5">
                      <p className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                        Why it connects to your shelf
                      </p>
                      <ul className="mt-3 space-y-3">
                        {activeRec.connectedSeeds.map(({ seed, breakdown }) => (
                          <li
                            key={seed.id}
                            className="border-l border-[#eae8e3]/[0.14] pl-3.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[12.5px] font-medium text-[#eae8e3]">
                                {seed.title}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-[#787672]">
                                sim {breakdown.score.toFixed(2)}
                              </span>
                            </div>
                            <p className="mt-1 text-[12px] leading-relaxed text-[#8e8d8a]">
                              {breakdown.reasonSummary}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {(activeRec.sharedDimensions.length > 0 ||
                      activeRec.sharedTags.length > 0) && (
                      <div className="mt-5 flex flex-wrap gap-1.5">
                        {activeRec.sharedDimensions.map((dim) => (
                          <span
                            key={dim}
                            className="rounded-full border border-[#eae8e3]/[0.24] bg-[#eae8e3]/[0.06] px-2.5 py-0.5 text-[10.5px] text-[#eae8e3]"
                          >
                            {DIMENSION_LABELS[dim]}
                          </span>
                        ))}
                        {activeRec.sharedTags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-[#eae8e3]/[0.1] px-2.5 py-0.5 text-[10.5px] text-[#8e8d8a]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-auto flex items-center gap-3 pt-8">
                      <button
                        type="button"
                        onClick={() => toggleSave(activeGame.id, 'want_to_play')}
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[12px] font-medium transition-colors ${
                          savedIds.has(activeGame.id)
                            ? 'border border-[#eae8e3]/35 bg-[#eae8e3]/10 text-[#eae8e3]'
                            : 'bg-[#eae8e3] text-[#080809] hover:bg-white'
                        }`}
                      >
                        {savedIds.has(activeGame.id) ? (
                          <>
                            <Check className="h-3.5 w-3.5" strokeWidth={2} />
                            <span>On Shelf</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-3.5 w-3.5" strokeWidth={1.6} />
                            <span>Add to Shelf</span>
                          </>
                        )}
                      </button>
                      <Link
                        to={`/games/${activeGame.id}`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#eae8e3]/[0.16] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.4]"
                        aria-label={`Open ${activeGame.title} page`}
                      >
                        <ArrowUpRight className="h-4 w-4" strokeWidth={1.6} />
                      </Link>
                    </div>
                  </>
                ) : (
                  <p className="text-[13px] text-[#8e8d8a]">
                    Try clicking “Discover deeper” to pull fresh matches for your
                    played games.
                  </p>
                )}
              </aside>
            </section>
          </>
        )}

        {/* Unified Discovery Sections below the interactive Taste Map */}
        <DiscoverySections
          showOnboarding={showOnboarding}
          onToggleOnboarding={setShowOnboarding}
        />
      </div>
    </main>
  );
}
