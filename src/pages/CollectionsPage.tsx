import { motion } from 'framer-motion';
import { Check, ChevronDown, Heart, LayoutGrid, Loader2, Rows3, Shuffle, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CollectionRack } from '../components/collections/CollectionRack';
import { CoverCard } from '../components/CoverCard';
import { useAuth } from '../context/AuthContext';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { ALL_GENRE_TABS, ERA_FILTERS, PLATFORM_FILTERS } from '../data/curation';
import { Game, GameGenre, hasShelfStatus, PrimaryShelfStatus } from '../types/game';

const STATE_KEY = 'fyg_collections_state_v1';

type SortOption = 'catalog' | 'year_desc' | 'title' | 'rating' | 'metacritic';
type MySortOption = 'recent' | 'title_asc' | 'title_desc';
type ViewMode = 'matrix' | 'rack';
type CollectionTab = 'mine' | 'archive';
type ShelfFilter = 'all' | 'favourites' | Exclude<PrimaryShelfStatus, 'want_to_play'>;

interface PersistedState {
  activeIndex: number;
  scrollY: number;
}

interface CollectionsPageProps {
  isModalOpen: boolean;
}

export function CollectionsPage({ isModalOpen }: CollectionsPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const {
    entries,
    savedIds,
    customCollections,
    libraryLoading,
    legacyLocalCount,
    importLegacyLocalLibrary,
    dismissLegacyLocalLibrary,
    isSyncing,
    syncError,
    clearSyncError,
    toggleSave,
    removeFromShelf,
  } = useLibrary();
  const {
    getGameById,
    fetchGameDetail,
    getGamesForGenre,
    ensureGenreLoaded,
    queryCatalogue,
    exploreRandomSlice,
    loadingGenre,
    source,
  } = useCatalogue();

  // Default to "My Collection" for signed-in users, and "Explore Archive" for guests
  const tabParam = searchParams.get('tab');
  const activeTab: CollectionTab =
    tabParam === 'archive'
      ? 'archive'
      : tabParam === 'mine'
        ? 'mine'
        : user
          ? 'mine'
          : 'archive';

  const rawShelfFilter = searchParams.get('status') ?? 'all';
  const shelfFilter: ShelfFilter =
    rawShelfFilter === 'want_to_play' ? 'all' : (rawShelfFilter as ShelfFilter);
  const viewMode: ViewMode = searchParams.get('view') === 'rack' ? 'rack' : 'matrix';
  const genreParam = (searchParams.get('genre') ?? 'All') as 'All' | GameGenre;
  const platformParam = searchParams.get('platform') ?? 'all';
  const eraParam = searchParams.get('era') ?? 'all';
  const sortParam = (searchParams.get('sort') ?? 'catalog') as SortOption;
  const mySortParam = (searchParams.get('mySort') ?? 'recent') as MySortOption;
  const onlySaved = activeTab === 'mine' || searchParams.get('saved') === '1';

  const [hydratedGames, setHydratedGames] = useState<Record<string, Game>>({});
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [dynamicItems, setDynamicItems] = useState<Game[] | null>(null);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(true);
  const [loadingQuery, setLoadingQuery] = useState(false);
  const [, setTotalAvailable] = useState<number | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [activeIndex, setActiveIndex] = useState<number>(() => {
    const paramIndex = searchParams.get('i');
    if (paramIndex !== null && !Number.isNaN(Number(paramIndex))) {
      return Math.max(0, Number(paramIndex));
    }
    try {
      const raw = window.sessionStorage.getItem(STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (typeof parsed.activeIndex === 'number') return Math.max(0, parsed.activeIndex);
      }
    } catch {
      // Ignore storage errors
    }
    return 0;
  });

  // Restore scroll position only when returning from a game detail page
  useEffect(() => {
    try {
      const returnFlag = window.sessionStorage.getItem('fyg_collections_restore');
      if (returnFlag === '1') {
        window.sessionStorage.removeItem('fyg_collections_restore');
        const raw = window.sessionStorage.getItem(STATE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedState;
          if (typeof parsed.scrollY === 'number' && parsed.scrollY > 0) {
            window.requestAnimationFrame(() => {
              window.scrollTo({ top: parsed.scrollY, behavior: 'auto' });
            });
          }
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  const isFilteredDynamically =
    platformParam !== 'all' || eraParam !== 'all' || sortParam === 'metacritic';

  // Fetch initial slice when using platform, era, or metacritic filters directly against the API
  useEffect(() => {
    if (source !== 'rawg' || onlySaved) {
      setDynamicItems(null);
      return;
    }

    if (!isFilteredDynamically) {
      setDynamicItems(null);
      setPage(1);
      setHasNextPage(true);
      setTotalAvailable(null);
      if (genreParam !== 'All') {
        ensureGenreLoaded(genreParam);
      }
      return;
    }

    let cancelled = false;
    setLoadingQuery(true);
    setPage(1);
    queryCatalogue({
      genre: genreParam,
      platformId: platformParam,
      eraId: eraParam,
      sort: sortParam,
      page: 1,
      pageSize: 36,
    })
      .then((res) => {
        if (!cancelled) {
          setDynamicItems(res.items);
          setHasNextPage(res.hasNext);
          setTotalAvailable(res.totalCount);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingQuery(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    ensureGenreLoaded,
    eraParam,
    genreParam,
    isFilteredDynamically,
    onlySaved,
    platformParam,
    queryCatalogue,
    sortParam,
    source,
  ]);

  const loadNextPage = useCallback(async () => {
    if (source !== 'rawg' || loadingQuery || !hasNextPage || onlySaved) return;
    setLoadingQuery(true);
    const next = page + 1;
    try {
      const res = await queryCatalogue({
        genre: genreParam,
        platformId: platformParam,
        eraId: eraParam,
        sort: sortParam,
        page: next,
        pageSize: 36,
      });
      if (isFilteredDynamically) {
        setDynamicItems((prev) => {
          const base = prev ?? [];
          const seen = new Set(base.map((g) => g.id));
          return [...base, ...res.items.filter((g) => !seen.has(g.id))];
        });
      }
      setPage(next);
      setHasNextPage(res.hasNext && res.items.length > 0);
      if (res.totalCount > 0) setTotalAvailable(res.totalCount);
    } finally {
      setLoadingQuery(false);
    }
  }, [
    eraParam,
    genreParam,
    hasNextPage,
    isFilteredDynamically,
    loadingQuery,
    onlySaved,
    page,
    platformParam,
    queryCatalogue,
    sortParam,
    source,
  ]);

  // Infinite scroll sentinel for Matrix browsing
  useEffect(() => {
    if (viewMode !== 'matrix' || source !== 'rawg' || onlySaved || !hasNextPage) {
      return;
    }
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadNextPage();
        }
      },
      { rootMargin: '420px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, loadNextPage, onlySaved, source, viewMode]);

  // Hydrate any owned or custom-shelf game slugs missing from the current pool
  const ownedSlugs = useMemo(() => {
    const all = new Set<string>(Object.keys(entries));
    for (const col of customCollections) {
      for (const id of col.gameIds) all.add(id);
    }
    return Array.from(all);
  }, [customCollections, entries]);

  useEffect(() => {
    if (source !== 'rawg' || activeTab !== 'mine' || ownedSlugs.length === 0) return;
    let cancelled = false;
    for (const slug of ownedSlugs) {
      if (!getGameById(slug) && !hydratedGames[slug]) {
        fetchGameDetail(slug).then((detail) => {
          if (!cancelled && detail) {
            setHydratedGames((prev) => ({ ...prev, [slug]: detail }));
          }
        });
      }
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, ownedSlugs, source]);

  const resolveOwnedGame = useCallback(
    (id: string): Game | undefined => getGameById(id) ?? hydratedGames[id],
    [getGameById, hydratedGames]
  );

  const myCollectionGames = useMemo(() => {
    let list: Game[];
    if (shelfFilter === 'favourites') {
      // Show every favourited game regardless of play status (including legacy want_to_play favourites)
      list = Object.keys(entries)
        .filter((id) => entries[id]?.isFavourite)
        .map((id) => resolveOwnedGame(id))
        .filter((g): g is Game => Boolean(g));
    } else {
      // Collection excludes pure Wishlist ("want_to_play") items — those live in Wishlist & Deals
      const all = Object.keys(entries)
        .filter((id) => entries[id]?.status !== 'want_to_play')
        .map((id) => resolveOwnedGame(id))
        .filter((g): g is Game => Boolean(g));
      list =
        shelfFilter === 'all'
          ? all
          : all.filter((g) => hasShelfStatus(entries[g.id]?.status, shelfFilter));
    }

    const sorted = list.slice();
    if (mySortParam === 'title_asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (mySortParam === 'title_desc') {
      sorted.sort((a, b) => b.title.localeCompare(a.title));
    } else {
      sorted.sort((a, b) => {
        const aTime = entries[a.id]?.addedAt ?? '';
        const bTime = entries[b.id]?.addedAt ?? '';
        return bTime.localeCompare(aTime);
      });
    }
    return sorted;
  }, [entries, mySortParam, resolveOwnedGame, shelfFilter]);

  const shelfCounts = useMemo(() => {
    const allEntries = Object.values(entries);
    const collectionEntries = allEntries.filter(
      (e) => e.status !== 'want_to_play'
    );
    const map: Record<ShelfFilter, number> = {
      all: collectionEntries.length,
      playing: 0,
      played: 0,
      completed: 0,
      favourites: 0,
    };
    for (const e of collectionEntries) {
      if (hasShelfStatus(e.status, 'playing')) map.playing += 1;
      if (hasShelfStatus(e.status, 'completed')) map.completed += 1;
      if (e.status === 'played') map.played += 1;
    }
    for (const e of allEntries) {
      if (e.isFavourite) map.favourites += 1;
    }
    return map;
  }, [entries]);

  const filteredGames = useMemo(() => {
    if (activeTab === 'mine') {
      return myCollectionGames;
    }

    let list =
      dynamicItems !== null
        ? dynamicItems.slice()
        : getGamesForGenre(genreParam).slice();

    if (onlySaved) {
      list = list.filter((g) => savedIds.has(g.id));
    }

    if (!isFilteredDynamically) {
      switch (sortParam) {
        case 'year_desc':
          list.sort((a, b) => b.releaseDateIso.localeCompare(a.releaseDateIso));
          break;
        case 'title':
          list.sort((a, b) => a.title.localeCompare(b.title));
          break;
        case 'rating':
          list.sort((a, b) => b.rating - a.rating);
          break;
        default:
          list.sort((a, b) => a.catalogNumber.localeCompare(b.catalogNumber));
      }
    }
    return list;
  }, [
    activeTab,
    dynamicItems,
    genreParam,
    getGamesForGenre,
    isFilteredDynamically,
    myCollectionGames,
    onlySaved,
    savedIds,
    sortParam,
  ]);

  useEffect(() => {
    if (activeIndex >= filteredGames.length && filteredGames.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, filteredGames.length]);

  const updateParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const handleShuffleExplore = async () => {
    setShuffling(true);
    try {
      const fresh = await exploreRandomSlice();
      if (fresh.length > 0) {
        updateParam({ genre: null, platform: null, era: null, sort: 'catalog', saved: null });
        window.requestAnimationFrame(() => {
          setDynamicItems(fresh);
          setHasNextPage(false);
          setTotalAvailable(fresh.length);
        });
      }
    } finally {
      setShuffling(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'mine' || viewMode !== 'matrix') {
      setSelectMode(false);
      setSelectedIds(new Set());
    }
  }, [activeTab, viewMode]);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkRemove = () => {
    if (selectedIds.size === 0) return;
    selectedIds.forEach((id) => removeFromShelf(id));
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  const handleSelectGame = (game: Game) => {
    if (selectMode && activeTab === 'mine') {
      toggleSelected(game.id);
      return;
    }
    try {
      const idx = filteredGames.findIndex((g) => g.id === game.id);
      const payload: PersistedState = {
        activeIndex: idx >= 0 ? idx : activeIndex,
        scrollY: window.scrollY,
      };
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify(payload));
      window.sessionStorage.setItem('fyg_collections_restore', '1');
    } catch {
      // Ignore
    }
    navigate(`/games/${game.id}`);
  };

  return (
    <main className="min-h-screen pt-24 pb-24">
      {/* Header & Minimal Controls */}
      <section className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="flex flex-col justify-between gap-6 border-b border-[#eae8e3]/[0.08] pb-8 lg:flex-row lg:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              {activeTab === 'mine'
                ? 'Collections · Personal Shelf'
                : `Collections · Archive${genreParam !== 'All' ? ` · ${genreParam}` : ''}${
                    loadingGenre === genreParam ? ` · Furnishing ${genreParam}…` : ''
                  }${loadingQuery && !loadingGenre ? ' · Loading more…' : ''}`}
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.5rem,4.8vw,3.9rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              {activeTab === 'mine' ? 'Your collection' : 'The cover matrix'}
            </h1>
            <p className="mt-3 max-w-lg text-[13.5px] leading-relaxed text-[#8e8d8a]">
              {activeTab === 'mine'
                ? 'Every game on your Personal Shelf and custom collections, arranged like a physical record matrix.'
                : 'Dynamic access across genres, platforms, and eras—keep scrolling to pull more games straight into the matrix.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* My Collection / Explore Archive switcher */}
            <div
              className="flex items-center rounded-full border border-[#eae8e3]/[0.14] bg-[#101012] p-0.5"
              role="tablist"
              aria-label="Collection source"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'mine'}
                onClick={() => {
                  setActiveIndex(0);
                  updateParam({ tab: 'mine', i: null, saved: null });
                }}
                className={`rounded-full px-3.5 py-1.5 text-[11.5px] transition-colors ${
                  activeTab === 'mine'
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                My Collection
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'archive'}
                onClick={() => {
                  setActiveIndex(0);
                  updateParam({ tab: 'archive', i: null, status: null });
                }}
                className={`rounded-full px-3.5 py-1.5 text-[11.5px] transition-colors ${
                  activeTab === 'archive'
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                Explore Archive
              </button>
            </div>

            {activeTab === 'mine' && user && myCollectionGames.length > 0 && (
              <div className="relative">
                <select
                  aria-label="Sort my collection"
                  value={mySortParam}
                  onChange={(e) => {
                    setActiveIndex(0);
                    updateParam({
                      mySort: e.target.value === 'recent' ? null : e.target.value,
                      i: null,
                    });
                  }}
                  className="appearance-none rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] py-2 pr-9 pl-4 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.24] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                >
                  <option value="recent">Recently Added</option>
                  <option value="title_asc">Alphabetical (A–Z)</option>
                  <option value="title_desc">Alphabetical (Z–A)</option>
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8e8d8a]"
                  strokeWidth={1.6}
                />
              </div>
            )}

            {activeTab === 'mine' && user && viewMode === 'matrix' && myCollectionGames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (selectMode) {
                    setSelectMode(false);
                    setSelectedIds(new Set());
                  } else {
                    setSelectMode(true);
                  }
                }}
                className={`rounded-full border px-3.5 py-2 text-[12px] transition-colors ${
                  selectMode
                    ? 'border-[#eae8e3] bg-[#eae8e3] font-medium text-[#080809]'
                    : 'border-[#eae8e3]/[0.14] text-[#eae8e3] hover:border-[#eae8e3]/[0.35]'
                }`}
              >
                {selectMode ? 'Cancel' : 'Select'}
              </button>
            )}

            {activeTab === 'archive' && (
              <>
                <div className="relative">
                  <select
                    aria-label="Filter by platform"
                    value={platformParam}
                    onChange={(e) =>
                      updateParam({
                        platform: e.target.value === 'all' ? null : e.target.value,
                      })
                    }
                    className="appearance-none rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] py-2 pr-9 pl-4 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.24] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                  >
                    {PLATFORM_FILTERS.map((pf) => (
                      <option key={pf.id} value={pf.id}>
                        {pf.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8e8d8a]"
                    strokeWidth={1.6}
                  />
                </div>

                <div className="relative">
                  <select
                    aria-label="Filter by release era"
                    value={eraParam}
                    onChange={(e) =>
                      updateParam({
                        era: e.target.value === 'all' ? null : e.target.value,
                      })
                    }
                    className="appearance-none rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] py-2 pr-9 pl-4 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.24] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                  >
                    {ERA_FILTERS.map((ef) => (
                      <option key={ef.id} value={ef.id}>
                        {ef.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8e8d8a]"
                    strokeWidth={1.6}
                  />
                </div>

                <div className="relative">
                  <select
                    aria-label="Sort collection"
                    value={sortParam}
                    onChange={(e) => updateParam({ sort: e.target.value })}
                    className="appearance-none rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] py-2 pr-9 pl-4 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.24] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                  >
                    <option value="catalog">Archive Order</option>
                    <option value="year_desc">Newest First</option>
                    <option value="rating">Highest Rated</option>
                    <option value="metacritic">Metacritic</option>
                    <option value="title">Alphabetical</option>
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8e8d8a]"
                    strokeWidth={1.6}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleShuffleExplore}
                  disabled={shuffling}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#eae8e3]/[0.12] px-3.5 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.32] disabled:opacity-50"
                >
                  <Shuffle className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>{shuffling ? 'Shuffling…' : 'Surprise'}</span>
                </button>
              </>
            )}

            {/* Matrix / Rack Switcher */}
            <div
              className="flex items-center rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] p-0.5"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'matrix'}
                onClick={() => updateParam({ view: null })}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] ${
                  viewMode === 'matrix'
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Matrix</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'rack'}
                onClick={() => updateParam({ view: 'rack' })}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] ${
                  viewMode === 'rack'
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Rack</span>
              </button>
            </div>
          </div>
        </div>

        {/* Status Pills (My Collection) OR Genre Tabs (Explore Archive) */}
        {activeTab === 'mine' ? (
          user && (
            <>
              {syncError && (
                <div
                  role="alert"
                  className="mt-6 flex items-center justify-between gap-4 border border-rose-400/25 bg-rose-950/30 px-4 py-3 text-[12.5px] text-rose-200"
                >
                  <span>Could not sync change: {syncError}</span>
                  <button
                    type="button"
                    onClick={clearSyncError}
                    aria-label="Dismiss error"
                    className="text-rose-200/70 hover:text-rose-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {legacyLocalCount > 0 && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[#eae8e3]/[0.14] bg-[#0c0c0f] px-5 py-3.5">
                  <p className="text-[12.5px] text-[#eae8e3]/90">
                    Found <span className="font-mono">{legacyLocalCount}</span>{' '}
                    pre-sign-in {legacyLocalCount === 1 ? 'item' : 'items'} in
                    this browser. Import them into your collection?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={dismissLegacyLocalLibrary}
                      className="rounded-full border border-[#eae8e3]/[0.14] px-3 py-1 text-[11.5px] text-[#8e8d8a] hover:text-[#eae8e3]"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void importLegacyLocalLibrary()}
                      className="rounded-full bg-[#eae8e3] px-3.5 py-1 text-[11.5px] font-medium text-[#080809] hover:bg-white disabled:opacity-50"
                    >
                      Import
                    </button>
                  </div>
                </div>
              )}

              <div
                className="no-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-2"
                role="tablist"
                aria-label="Filter my collection by status"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'playing', label: 'Currently Playing' },
                    { id: 'played', label: 'Played' },
                    { id: 'completed', label: 'Completed' },
                    { id: 'favourites', label: 'Favourites' },
                  ] as Array<{ id: ShelfFilter; label: string }>
                ).map((tab) => {
                  const active = shelfFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setActiveIndex(0);
                        updateParam({
                          status: tab.id === 'all' ? null : tab.id,
                          i: null,
                        });
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] transition-colors ${
                        active
                          ? 'bg-[#eae8e3] text-[#080809]'
                          : 'border border-[#eae8e3]/[0.12] text-[#8e8d8a] hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]'
                      }`}
                    >
                      {tab.id === 'favourites' && (
                        <Heart className="h-3 w-3" strokeWidth={1.8} />
                      )}
                      <span>{tab.label}</span>
                      <span className="font-mono text-[10px] opacity-70 tabular-nums">
                        {String(shelfCounts[tab.id]).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )
        ) : (
          <div
            className="no-scrollbar mt-6 flex items-center gap-6 overflow-x-auto pb-2"
            role="tablist"
            aria-label="Filter collection by genre"
          >
            {ALL_GENRE_TABS.map((genre) => {
              const active = genreParam === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveIndex(0);
                    setDynamicItems(null);
                    setHasNextPage(true);
                    updateParam({ genre: genre === 'All' ? null : genre, i: null });
                  }}
                  className={`relative shrink-0 pb-1.5 text-[12px] tracking-[0.02em] transition-colors ${
                    active ? 'text-[#eae8e3]' : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                  }`}
                >
                  {genre}
                  {active && (
                    <motion.span
                      layoutId="collectionsGenreUnderline"
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                      className="absolute inset-x-0 bottom-0 h-[1px] bg-[#eae8e3]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Guest sign-in view when viewing My Collection while signed out */}
      {activeTab === 'mine' && !authLoading && !user ? (
        <section className="mx-auto mt-14 max-w-lg px-6">
          <div className="border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              My Collection
            </p>
            <h2 className="mt-3 font-serif text-[34px] leading-tight text-[#eae8e3]">
              Sign in to see your shelf
            </h2>
            <p className="mt-3 text-[13px] leading-relaxed text-[#8e8d8a]">
              Save games, mark favourites, and organize custom collections synced
              privately to your account.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/auth"
                className="rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
              >
                Sign in
              </Link>
              <button
                type="button"
                onClick={() => updateParam({ tab: 'archive', i: null })}
                className="rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38]"
              >
                Explore Archive
              </button>
            </div>
          </div>
        </section>
      ) : activeTab === 'mine' && libraryLoading ? (
        <section className="mx-auto mt-14 max-w-[1440px] px-6 md:px-10">
          <div className="flex items-center justify-center border border-[#eae8e3]/[0.07] py-24 text-[#8e8d8a]">
            <Loader2 className="mr-2.5 h-4 w-4 animate-spin" />
            <span className="font-mono text-[11px] tracking-[0.14em] uppercase">
              Loading your collection
            </span>
          </div>
        </section>
      ) : viewMode === 'matrix' ? (
        <section
          aria-label="Game cover matrix"
          className="mx-auto mt-10 max-w-[1440px] px-6 md:px-10"
        >
          {filteredGames.length === 0 && !loadingQuery ? (
            <div className="border border-[#eae8e3]/[0.07] py-24 text-center">
              <p className="font-serif text-[28px] text-[#eae8e3]/75">
                {activeTab === 'mine'
                  ? shelfCounts.all === 0
                    ? 'Your collection is quiet.'
                    : 'No records under this status yet.'
                  : 'No covers match these filters.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'mine') {
                    if (shelfCounts.all === 0) {
                      updateParam({ tab: 'archive', i: null, status: null });
                    } else {
                      updateParam({ status: null });
                    }
                  } else {
                    setDynamicItems(null);
                    updateParam({
                      genre: null,
                      platform: null,
                      era: null,
                      saved: null,
                      sort: null,
                    });
                  }
                }}
                className="mt-5 rounded-full border border-[#eae8e3]/[0.2] px-5 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.4]"
              >
                {activeTab === 'mine'
                  ? shelfCounts.all === 0
                    ? 'Explore Archive'
                    : 'Show all'
                  : 'Reset filters'}
              </button>
            </div>
          ) : (
            <>
              {selectMode && activeTab === 'mine' && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border border-[#eae8e3]/[0.14] bg-[#0c0c0f] px-4 py-3">
                  <p className="font-mono text-[11px] tracking-[0.08em] text-[#eae8e3] uppercase">
                    {selectedIds.size} selected
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedIds.size === filteredGames.length) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(filteredGames.map((g) => g.id)));
                        }
                      }}
                      className="rounded-full border border-[#eae8e3]/[0.14] px-3 py-1 text-[11.5px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
                    >
                      {selectedIds.size === filteredGames.length
                        ? 'Clear'
                        : 'Select all'}
                    </button>
                    <button
                      type="button"
                      disabled={selectedIds.size === 0}
                      onClick={handleBulkRemove}
                      className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/90 px-3.5 py-1 text-[11.5px] font-medium text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.8} />
                      <span>Remove{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode(false);
                        setSelectedIds(new Set());
                      }}
                      className="rounded-full border border-[#eae8e3]/[0.14] px-3 py-1 text-[11.5px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-[10px] sm:grid-cols-3 md:grid-cols-4 md:gap-[12px] lg:grid-cols-6">
                {filteredGames.map((game, idx) => {
                  const isSelected = selectMode && selectedIds.has(game.id);
                  return (
                    <motion.button
                      key={game.id}
                      type="button"
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: isSelected ? 0.96 : 1 }}
                      whileHover={{ y: -4, scale: selectMode ? 0.99 : 1.032, zIndex: 20 }}
                      transition={{
                        opacity: { duration: 0.24 },
                        scale: { type: 'spring', stiffness: 300, damping: 26 },
                        y: { type: 'spring', stiffness: 300, damping: 26 },
                        layout: { duration: 0.3 },
                      }}
                      onClick={() => handleSelectGame(game)}
                      aria-label={
                        selectMode
                          ? `${isSelected ? 'Deselect' : 'Select'} ${game.title}`
                          : `Open ${game.title} (${game.year})`
                      }
                      aria-pressed={selectMode ? isSelected : undefined}
                      className={`group relative z-10 aspect-square w-full overflow-hidden bg-[#111114] text-left shadow-[0_10px_24px_-12px_rgba(0,0,0,0.8)] transition-shadow duration-300 hover:shadow-[0_28px_56px_-14px_rgba(0,0,0,0.98)] focus-visible:z-20 focus-visible:outline-none ${
                        isSelected ? 'ring-2 ring-[#eae8e3]' : ''
                      }`}
                    >
                      <img
                        src={game.cover}
                        alt={`${game.title} cover artwork`}
                        loading="lazy"
                        draggable={false}
                        className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                      />

                      {selectMode && activeTab === 'mine' && (
                        <div
                          className={`absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? 'border-[#eae8e3] bg-[#eae8e3] text-[#080809]'
                              : 'border-white/60 bg-black/50 text-transparent backdrop-blur-sm'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                        </div>
                      )}

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-black/88 via-black/48 to-transparent px-3.5 pb-3 pt-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
                        <span className="font-mono text-[9px] tracking-[0.12em] text-[#eae8e3]/70 uppercase">
                          {String(idx + 1).padStart(2, '0')} · {game.year}
                        </span>
                        <span className="mt-0.5 truncate font-serif text-[19px] leading-tight text-[#eae8e3]">
                          {game.title}
                        </span>
                      </div>
                    </motion.button>
                  );
                })}
              </div>
            </>
          )}

          {/* Custom Shelves displayed inside My Collection */}
          {activeTab === 'mine' && customCollections.length > 0 && (
            <div className="mt-20 space-y-14 border-t border-[#eae8e3]/[0.08] pt-14">
              {customCollections.map((col) => {
                const colGames = col.gameIds
                  .map((id) => resolveOwnedGame(id))
                  .filter((g): g is Game => Boolean(g));
                return (
                  <div key={col.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div>
                        <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                          Custom Shelf · {String(colGames.length).padStart(2, '0')}
                        </p>
                        <h2 className="mt-1 font-serif text-[28px] leading-tight text-[#eae8e3]">
                          {col.title}
                        </h2>
                        {col.description && (
                          <p className="mt-1 text-[13px] text-[#8e8d8a]">
                            {col.description}
                          </p>
                        )}
                      </div>
                      <Link
                        to="/shelf"
                        className="text-[11.5px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
                      >
                        Edit shelf →
                      </Link>
                    </div>
                    {colGames.length === 0 ? (
                      <p className="mt-4 text-[13px] text-[#787672]">
                        No covers added yet.
                      </p>
                    ) : (
                      <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                        {colGames.map((g) => (
                          <CoverCard
                            key={g.id}
                            game={g}
                            onSelect={handleSelectGame}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Infinite Scroll Sentinel + Manual Fallback Button (Archive tab only) */}
          {activeTab === 'archive' && source === 'rawg' && hasNextPage && (
            <div ref={sentinelRef} className="mt-14 flex justify-center">
              <button
                type="button"
                disabled={loadingQuery}
                onClick={loadNextPage}
                className="rounded-full border border-[#eae8e3]/[0.16] px-6 py-2.5 font-mono text-[11px] tracking-[0.12em] text-[#eae8e3] uppercase transition-colors hover:border-[#eae8e3]/[0.38] disabled:opacity-50"
              >
                {loadingQuery ? 'Loading more discs…' : 'Load more games'}
              </button>
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Interactive cover rack" className="mt-4">
          {filteredGames.length === 0 ? (
            <div className="mx-auto mt-10 max-w-[1440px] px-6 md:px-10">
              <div className="border border-[#eae8e3]/[0.07] py-24 text-center">
                <p className="font-serif text-[28px] text-[#eae8e3]/75">
                  No records in this view yet.
                </p>
              </div>
            </div>
          ) : (
            <CollectionRack
              games={filteredGames}
              activeIndex={activeIndex}
              onChangeIndex={(nextIdx) => {
                setActiveIndex(nextIdx);
                try {
                  window.sessionStorage.setItem(
                    STATE_KEY,
                    JSON.stringify({ activeIndex: nextIdx, scrollY: window.scrollY })
                  );
                } catch {
                  // Ignore
                }
              }}
              onSelectGame={handleSelectGame}
              savedIds={savedIds}
              onToggleSave={toggleSave}
              disableKeyboard={isModalOpen}
            />
          )}
        </section>
      )}
    </main>
  );
}
