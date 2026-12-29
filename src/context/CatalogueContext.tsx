import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ERA_FILTERS,
  FLAGSHIP_SLUGS,
  GENRE_API_QUERY,
  HERO_FEATURED_SLUGS,
  MIN_GAMES_PER_GENRE,
  PLATFORM_FILTERS,
  SORT_API_ORDERING,
} from '../data/curation';
import { GAMES as SAMPLE_GAMES } from '../data/games';
import {
  getHiddenGemScore,
  isValidRawgEntry,
  normalizeBaseTitle,
  normalizeRawgGame,
  RawgGameDetail,
  RawgGameListItem,
  resolveCoverUrl,
} from '../lib/rawgAdapter';
import { supabase } from '../lib/supabase';
import {
  buildTfIdfModel,
  getRealGenreSlugs,
  getSignatureTagSlugs,
  TfIdfModel,
} from '../lib/tasteEngine';
import { CollectionId, Game, GameGenre } from '../types/game';

interface CatalogueCachePayload {
  version: number;
  savedAt: number;
  flagship: Game[];
  discoveryPool: Game[];
  hiddenGemsPool?: Game[];
  trending: Game[];
  upcoming: Game[];
  genrePools?: Partial<Record<GameGenre, Game[]>>;
}

export interface DynamicQueryParams {
  genre?: 'All' | GameGenre;
  rawgGenres?: string; // arbitrary comma-separated RAWG genre slugs (e.g. 'racing', 'fighting', 'sports')
  rawgTags?: string; // arbitrary comma-separated RAWG tag slugs (e.g. 'driving', 'street-racing', 'souls-like')
  platformId?: string;
  eraId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface DynamicQueryResult {
  items: Game[];
  hasNext: boolean;
  totalCount: number;
}

interface CatalogueContextValue {
  games: Game[];
  dynamicCount: number;
  featuredGames: Game[];
  featuredSource: 'community' | 'global' | 'sample';
  featuredLogCounts: Record<string, number>;
  hiddenGems: Game[];
  trendingGames: Game[];
  upcomingGames: Game[];
  recentGames: Game[];
  tasteModel: TfIdfModel;
  source: 'sample' | 'rawg';
  isLoading: boolean;
  isLoadingMore: boolean;
  loadingGenre: GameGenre | null;
  hasMore: boolean;
  error: string | null;
  getGameById: (id: string) => Game | undefined;
  getGamesForGenre: (genre: 'All' | GameGenre) => Game[];
  ensureGenreLoaded: (genre: GameGenre) => Promise<void>;
  getCollectionGames: (id: CollectionId, limit?: number) => Game[];
  fetchGameDetail: (slug: string) => Promise<Game | null>;
  searchRemote: (query: string) => Promise<Game[]>;
  queryCatalogue: (params: DynamicQueryParams) => Promise<DynamicQueryResult>;
  exploreRandomSlice: () => Promise<Game[]>;
  expandTastePoolForSeeds: (
    seedGames: Game[],
    options?: { deep?: boolean }
  ) => Promise<number>;
  loadMoreGames: () => Promise<void>;
  refreshMostLogged: () => Promise<void>;
  reloadCatalogue: () => void;
}

const CatalogueContext = createContext<CatalogueContextValue | null>(null);
const CACHE_KEY = 'fyg_rawg_catalogue_v7';
const CACHE_VERSION = 7;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const SAVED_META_KEY = 'fyg_rawg_meta_cache_v6';

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dedupeGames(list: Game[]): Game[] {
  const seen = new Set<string>();
  const out: Game[] = [];
  for (const g of list) {
    const key = normalizeBaseTitle(g.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(g);
  }
  return out;
}

async function fetchFlagshipBatch(slugs: string[]): Promise<Game[]> {
  const results: Game[] = [];
  const batchSize = 6;

  for (let i = 0; i < slugs.length; i += batchSize) {
    const slice = slugs.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      slice.map(async (slug, localIdx) => {
        const res = await fetch(`/api/rawg/games/${encodeURIComponent(slug)}`);
        if (!res.ok) return null;
        const detail = (await res.json()) as RawgGameDetail;
        if (!detail.background_image) return null;
        return normalizeRawgGame(detail, i + localIdx, detail, false);
      })
    );

    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        results.push(r.value);
      }
    }
  }

  return dedupeGames(results);
}

function applyCoverOverride(g: Game): Game {
  const overridden = resolveCoverUrl(g.id, g.cover);
  return overridden === g.cover ? g : { ...g, cover: overridden };
}

function readCachedCatalogue(): CatalogueCachePayload | null {
  try {
    const rawCache = window.localStorage.getItem(CACHE_KEY);
    if (!rawCache) return null;
    const cached = JSON.parse(rawCache) as CatalogueCachePayload;
    if (
      cached.version === CACHE_VERSION &&
      Array.isArray(cached.flagship) &&
      cached.flagship.length >= 10
    ) {
      const normalizedPools: Partial<Record<GameGenre, Game[]>> = {};
      if (cached.genrePools) {
        for (const [k, list] of Object.entries(cached.genrePools)) {
          if (Array.isArray(list)) {
            normalizedPools[k as GameGenre] = list.map(applyCoverOverride);
          }
        }
      }
      return {
        ...cached,
        flagship: cached.flagship.map(applyCoverOverride),
        discoveryPool: Array.isArray(cached.discoveryPool)
          ? cached.discoveryPool.map(applyCoverOverride)
          : [],
        hiddenGemsPool: Array.isArray(cached.hiddenGemsPool)
          ? cached.hiddenGemsPool.map(applyCoverOverride)
          : [],
        trending: Array.isArray(cached.trending)
          ? cached.trending.map(applyCoverOverride)
          : [],
        upcoming: Array.isArray(cached.upcoming)
          ? cached.upcoming.map(applyCoverOverride)
          : [],
        genrePools: normalizedPools,
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function CatalogueProvider({ children }: { children: ReactNode }) {
  // Synchronously hydrate from localStorage so frame 1 renders real games with zero flash
  const [initialCache] = useState<CatalogueCachePayload | null>(() => readCachedCatalogue());
  const [source, setSource] = useState<'sample' | 'rawg'>(() =>
    initialCache ? 'rawg' : 'sample'
  );
  const [flagshipGames, setFlagshipGames] = useState<Game[]>(() =>
    initialCache ? initialCache.flagship : []
  );
  const [discoveryPool, setDiscoveryPool] = useState<Game[]>(() =>
    initialCache && Array.isArray(initialCache.discoveryPool)
      ? initialCache.discoveryPool
      : []
  );
  const [hiddenGemsPool, setHiddenGemsPool] = useState<Game[]>(() =>
    initialCache && Array.isArray(initialCache.hiddenGemsPool)
      ? initialCache.hiddenGemsPool
      : []
  );
  const [trendingRail, setTrendingRail] = useState<Game[]>(() =>
    initialCache ? initialCache.trending : []
  );
  const [upcomingRail, setUpcomingRail] = useState<Game[]>(() =>
    initialCache ? initialCache.upcoming : []
  );
  const [genrePools, setGenrePools] = useState<Partial<Record<GameGenre, Game[]>>>(() =>
    initialCache?.genrePools ?? {}
  );
  // In-memory dynamic pool holds unlimited live-discovered games beyond the localStorage snapshot
  const [dynamicPool, setDynamicPool] = useState<Game[]>([]);
  const queryCacheRef = useRef<Map<string, DynamicQueryResult>>(new Map());
  const [loadingGenre, setLoadingGenre] = useState<GameGenre | null>(null);
  const inFlightGenresRef = useRef<Set<GameGenre>>(new Set());
  const genrePoolsRef = useRef<Partial<Record<GameGenre, Game[]>>>(genrePools);
  genrePoolsRef.current = genrePools;
  const [nextPage, setNextPage] = useState(2);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [detailCache, setDetailCache] = useState<Record<string, Game>>(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, Game>;
        const normalized: Record<string, Game> = {};
        for (const [k, g] of Object.entries(parsed)) {
          if (g && typeof g === 'object') {
            normalized[k] = applyCoverOverride(g);
          }
        }
        return normalized;
      }
    } catch {
      // Ignore storage access errors
    }
    return {};
  });
  // Only show loading when there is NO cached catalogue to render immediately
  const [isLoading, setIsLoading] = useState<boolean>(() => !initialCache);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [communityTop, setCommunityTop] = useState<Array<{ game_slug: string; log_count: number }>>([]);
  const detailCacheRef = useRef<Record<string, Game>>(detailCache);
  const inFlightDetailRef = useRef<Set<string>>(new Set());
  detailCacheRef.current = detailCache;

  // Fetch anonymous aggregate most-logged counts from Supabase when RPC 0004 is installed
  const mostLoggedTimerRef = useRef<number | null>(null);
  const refreshMostLogged = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error: rpcError } = await supabase.rpc('get_most_logged_games', {
        max_results: 15,
      });
      if (rpcError || !Array.isArray(data)) return;
      const parsed = data
        .filter(
          (row): row is { game_slug: string; log_count: number | string } =>
            Boolean(row && typeof row.game_slug === 'string')
        )
        .map((row) => ({
          game_slug: row.game_slug,
          log_count: Number(row.log_count) || 0,
        }))
        .filter((row) => row.log_count > 0);
      setCommunityTop((prev) => {
        if (
          prev.length === parsed.length &&
          prev.every(
            (p, i) =>
              p.game_slug === parsed[i].game_slug &&
              p.log_count === parsed[i].log_count
          )
        ) {
          return prev;
        }
        return parsed;
      });
    } catch {
      // Silently ignore transient errors so homepage stays responsive
    }
  }, []);

  useEffect(() => {
    void refreshMostLogged();
    const onLibraryChanged = () => {
      if (mostLoggedTimerRef.current !== null) {
        window.clearTimeout(mostLoggedTimerRef.current);
      }
      mostLoggedTimerRef.current = window.setTimeout(() => {
        mostLoggedTimerRef.current = null;
        void refreshMostLogged();
      }, 400);
    };
    window.addEventListener('fyg:library-changed', onLibraryChanged);
    return () => {
      window.removeEventListener('fyg:library-changed', onLibraryChanged);
      if (mostLoggedTimerRef.current !== null) {
        window.clearTimeout(mostLoggedTimerRef.current);
      }
    };
  }, [refreshMostLogged]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_META_KEY, JSON.stringify(detailCache));
    } catch {
      // Ignore quota errors
    }
  }, [detailCache]);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      // If we already hydrated a fresh cache synchronously, skip blocking UI & background fetch
      const existingCache = refreshToken === 0 ? readCachedCatalogue() : null;
      if (existingCache && Date.now() - existingCache.savedAt < CACHE_TTL_MS) {
        if (!cancelled) {
          setIsLoading(false);
        }
        return;
      }

      if (!existingCache) setIsLoading(true);
      setError(null);

      try {
        const now = new Date();
        const yearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const twoYearsOut = new Date(now.getTime() + 730 * 24 * 60 * 60 * 1000);

        const heroSet = new Set(HERO_FEATURED_SLUGS);
        const remainingSlugs = FLAGSHIP_SLUGS.filter((s) => !heroSet.has(s));

        // Phase 1 (fast parallel — NO blocking /status waterfall!):
        // Fetch hero featured titles + broad popular list immediately so the homepage paints fast.
        const heroPromise = fetchFlagshipBatch(HERO_FEATURED_SLUGS);
        const broadPromise = fetch(
          `/api/rawg/games?dates=2014-01-01,${formatIsoDate(now)}&ordering=-added&page_size=24&page=1`
        ).catch(() => null);

        // Start remaining background rails immediately in parallel too
        const restFlagshipPromise = fetchFlagshipBatch(remainingSlugs);
        const hiddenGemsPromise = fetch(
          `/api/rawg/games?dates=2015-01-01,${formatIsoDate(now)}&genres=indie&metacritic=80,91&ordering=-rating&page_size=40&page=1`
        ).catch(() => null);
        const trendingPromise = fetch(
          `/api/rawg/games?dates=${formatIsoDate(yearAgo)},${formatIsoDate(now)}&ordering=-added&page_size=14`
        ).catch(() => null);
        const upcomingPromise = fetch(
          `/api/rawg/games?dates=${formatIsoDate(tomorrow)},${formatIsoDate(twoYearsOut)}&ordering=-added&page_size=12`
        ).catch(() => null);

        // Paint as soon as Phase 1 lands (eliminates waiting on 30+ detail fetches!)
        const [heroFlagship, broadRes] = await Promise.all([heroPromise, broadPromise]);

        if (broadRes && broadRes.status === 503 && heroFlagship.length === 0) {
          if (!cancelled && !existingCache) {
            setSource('sample');
            setFlagshipGames([]);
            setTrendingRail([]);
            setUpcomingRail([]);
            setIsLoading(false);
          }
          return;
        }

        let initialDiscovery: Game[] = [];
        if (broadRes && broadRes.ok) {
          const payload = (await broadRes.json()) as { results?: RawgGameListItem[] };
          initialDiscovery = dedupeGames(
            (payload.results ?? [])
              .filter((item) => isValidRawgEntry(item, false))
              .map((item, idx) => normalizeRawgGame(item, 40 + idx, undefined, false))
          );
        }

        if (!cancelled && (heroFlagship.length > 0 || initialDiscovery.length > 0)) {
          setFlagshipGames(heroFlagship);
          setDiscoveryPool(initialDiscovery);
          setSource('rawg');
          setIsLoading(false);
        }

        // Phase 2: stream remaining flagship details, hidden gems, trending & upcoming silently
        const [restFlagship, hiddenGemsRes, trendingRes, upcomingRes] = await Promise.all([
          restFlagshipPromise,
          hiddenGemsPromise,
          trendingPromise,
          upcomingPromise,
        ]);

        const flagship = dedupeGames([...heroFlagship, ...restFlagship]);
        let parsedDiscovery: Game[] = [...initialDiscovery];
        let parsedHiddenGems: Game[] = [];

        if (hiddenGemsRes && hiddenGemsRes.ok) {
          const payload = (await hiddenGemsRes.json()) as { results?: RawgGameListItem[] };
          const normalizedIndie = dedupeGames(
            (payload.results ?? [])
              .filter((item) => isValidRawgEntry(item, false))
              .map((item, idx) => normalizeRawgGame(item, 70 + idx, undefined, false))
          );
          parsedDiscovery.push(...normalizedIndie);
          parsedHiddenGems = normalizedIndie
            .filter((g) => g.hiddenGem)
            .sort((a, b) => getHiddenGemScore(b) - getHiddenGemScore(a));
        }
        parsedDiscovery = dedupeGames(parsedDiscovery);

        let parsedTrending: Game[] = [];
        if (trendingRes && trendingRes.ok) {
          const payload = (await trendingRes.json()) as { results?: RawgGameListItem[] };
          parsedTrending = dedupeGames(
            (payload.results ?? [])
              .filter((item) => isValidRawgEntry(item, false))
              .map((item, idx) => normalizeRawgGame(item, 140 + idx, undefined, false))
          ).slice(0, 10);
        }

        let parsedUpcoming: Game[] = [];
        if (upcomingRes && upcomingRes.ok) {
          const payload = (await upcomingRes.json()) as { results?: RawgGameListItem[] };
          parsedUpcoming = dedupeGames(
            (payload.results ?? [])
              .filter((item) => isValidRawgEntry(item, true))
              .map((item, idx) => normalizeRawgGame(item, 200 + idx, undefined, true))
          ).slice(0, 10);
        }

        if (!cancelled) {
          if (flagship.length > 0 || parsedDiscovery.length > 0) {
            setFlagshipGames(flagship);
            setDiscoveryPool(parsedDiscovery);
            setHiddenGemsPool(parsedHiddenGems);
            setTrendingRail(parsedTrending);
            setUpcomingRail(parsedUpcoming);
            setSource('rawg');
            try {
              const toStore: CatalogueCachePayload = {
                version: CACHE_VERSION,
                savedAt: Date.now(),
                flagship,
                discoveryPool: parsedDiscovery,
                hiddenGemsPool: parsedHiddenGems,
                trending: parsedTrending,
                upcoming: parsedUpcoming,
              };
              window.localStorage.setItem(CACHE_KEY, JSON.stringify(toStore));
            } catch {
              // Ignore quota errors
            }
          } else {
            setSource('sample');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not load RAWG catalogue'
          );
          setSource('sample');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  // Unified catalogue merges cached seed + genre pools + trending + unlimited dynamic live results
  const games = useMemo(() => {
    if (
      source !== 'rawg' ||
      (flagshipGames.length === 0 && discoveryPool.length === 0 && dynamicPool.length === 0)
    ) {
      return SAMPLE_GAMES;
    }
    const extraGenreGames = Object.values(genrePools).flatMap((list) => list ?? []);
    return dedupeGames([
      ...flagshipGames,
      ...discoveryPool,
      ...trendingRail,
      ...extraGenreGames,
      ...dynamicPool,
    ]).map((g) => {
      const overridden = resolveCoverUrl(g.id, g.cover);
      return overridden === g.cover ? g : { ...g, cover: overridden };
    });
  }, [discoveryPool, dynamicPool, flagshipGames, genrePools, source, trendingRail]);

  const mergeIntoDynamicPool = useCallback((incoming: Game[]) => {
    if (incoming.length === 0) return;
    setDynamicPool((prev) => dedupeGames([...prev, ...incoming]));
  }, []);

  // Accurate multi-genre filtering (falls back to single genre match on offline samples)
  const getGamesForGenre = useCallback(
    (genre: 'All' | GameGenre): Game[] => {
      if (genre === 'All') return games;
      const pool = genrePools[genre] ?? [];
      const matchingMain = games.filter(
        (g) => g.genre === genre || (g.genres?.includes(genre) ?? false)
      );
      return dedupeGames([...matchingMain, ...pool]);
    },
    [games, genrePools]
  );

  // Guarantees at least MIN_GAMES_PER_GENRE (50) real games when a genre tab is selected
  const ensureGenreLoaded = useCallback(
    async (genre: GameGenre) => {
      if (source !== 'rawg') return;
      const currentMatches = getGamesForGenre(genre);
      if (currentMatches.length >= MIN_GAMES_PER_GENRE) return;
      if (inFlightGenresRef.current.has(genre)) return;

      inFlightGenresRef.current.add(genre);
      setLoadingGenre(genre);

      try {
        const query = GENRE_API_QUERY[genre];
        // Fetch 2 pages of 40 in parallel (up to 80 candidates) to reliably clear 50+ deduped games
        const pages = [1, 2];
        const fetched = await Promise.all(
          pages.map((p) =>
            fetch(
              `/api/rawg/games?${query}&dates=2010-01-01,${formatIsoDate(new Date())}&ordering=-added&page_size=40&page=${p}`
            )
              .then((r) => (r.ok ? (r.json() as Promise<{ results?: RawgGameListItem[] }>) : null))
              .catch(() => null)
          )
        );

        const rawItems = fetched.flatMap((res) => res?.results ?? []);
        const normalized = dedupeGames(
          rawItems
            .filter((item) => isValidRawgEntry(item, false))
            .map((item, idx) => {
              const g = normalizeRawgGame(item, 400 + idx, undefined, false);
              // Ensure the queried genre is explicitly recorded in g.genres
              const genreSet = new Set<GameGenre>(g.genres ?? [g.genre]);
              genreSet.add(genre);
              return { ...g, genres: Array.from(genreSet) };
            })
        );

        if (normalized.length > 0) {
          const mergedPool = dedupeGames([
            ...(genrePoolsRef.current[genre] ?? []),
            ...normalized,
          ]);
          const nextPools = { ...genrePoolsRef.current, [genre]: mergedPool };
          genrePoolsRef.current = nextPools;
          setGenrePools(nextPools);

          // Persist updated genre pools into localStorage cache safely
          try {
            const raw = window.localStorage.getItem(CACHE_KEY);
            if (raw) {
              const existing = JSON.parse(raw) as CatalogueCachePayload;
              window.localStorage.setItem(
                CACHE_KEY,
                JSON.stringify({ ...existing, genrePools: nextPools })
              );
            }
          } catch {
            // Ignore quota errors cleanly
          }
        }
      } finally {
        inFlightGenresRef.current.delete(genre);
        setLoadingGenre((prev) => (prev === genre ? null : prev));
      }
    },
    [getGamesForGenre, source]
  );

  // Hero carousel showcases FYG's own most-logged games first (real Supabase RPC counts),
  // filling any remaining slots up to 9 with curated flagship covers (never fake or RAWG player counts)
  const featuredMeta = useMemo(() => {
    if (source !== 'rawg' || games.length === 0) {
      return {
        items: SAMPLE_GAMES.filter((g) => g.featured),
        origin: 'sample' as const,
        counts: {} as Record<string, number>,
      };
    }

    const byId = new Map<string, Game>();
    for (const g of games) byId.set(g.id, applyCoverOverride(g));
    for (const g of Object.values(detailCache)) {
      if (!byId.has(g.id)) byId.set(g.id, applyCoverOverride(g));
    }

    const counts: Record<string, number> = {};
    const seen = new Set<string>();
    const communityMatched: Game[] = [];

    for (const row of communityTop) {
      const game = byId.get(row.game_slug);
      if (!game || !game.cover || game.isUpcoming || seen.has(game.id)) continue;
      seen.add(game.id);
      counts[game.id] = row.log_count;
      communityMatched.push(game);
      if (communityMatched.length >= 9) break;
    }

    if (communityMatched.length > 0) {
      const fillerPool = [
        ...HERO_FEATURED_SLUGS.map((slug) => byId.get(slug)).filter((g): g is Game => Boolean(g)),
        ...flagshipGames,
      ];
      for (const candidate of fillerPool) {
        if (communityMatched.length >= 9) break;
        if (!candidate.cover || candidate.isUpcoming || seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        communityMatched.push(candidate);
      }

      return {
        items: communityMatched.map(applyCoverOverride),
        origin: 'community' as const,
        counts,
      };
    }

    const ordered = HERO_FEATURED_SLUGS.map((slug) =>
      flagshipGames.find((g) => g.id === slug)
    ).filter((g): g is Game => Boolean(g));
    return {
      items: (ordered.length >= 5 ? ordered : flagshipGames.slice(0, 9)).map(applyCoverOverride),
      origin: 'global' as const,
      counts: {} as Record<string, number>,
    };
  }, [communityTop, detailCache, flagshipGames, games, source]);

  const featuredGames = featuredMeta.items;
  const featuredSource = featuredMeta.origin;
  const featuredLogCounts = featuredMeta.counts;

  const upcomingGames = useMemo(
    () => (source === 'rawg' ? upcomingRail.map(applyCoverOverride) : []),
    [source, upcomingRail]
  );

  const trendingGames = useMemo(() => {
    if (source === 'rawg' && trendingRail.length > 0) {
      return trendingRail.map(applyCoverOverride);
    }
    return SAMPLE_GAMES.filter((g) => g.trending);
  }, [source, trendingRail]);

  const hiddenGems = useMemo(() => {
    if (source !== 'rawg' || games.length === 0) {
      return SAMPLE_GAMES.filter((g) => g.hiddenGem);
    }
    const candidates = dedupeGames([
      ...hiddenGemsPool,
      ...games.filter((g) => g.hiddenGem),
    ]).filter((g) => g.hiddenGem && !g.isUpcoming && !g.trending);
    return candidates
      .sort((a, b) => getHiddenGemScore(b) - getHiddenGemScore(a))
      .map(applyCoverOverride)
      .slice(0, 6);
  }, [games, hiddenGemsPool, source]);

  const recentGames = useMemo(
    () =>
      [...games]
        .filter((g) => !g.isUpcoming)
        .sort((a, b) => b.releaseDateIso.localeCompare(a.releaseDateIso)),
    [games]
  );

  const tasteModel = useMemo(() => buildTfIdfModel(games), [games]);

  const getCollectionGames = useCallback(
    (id: CollectionId, limit = 6): Game[] => {
      if (source !== 'rawg') {
        switch (id) {
          case 'stories-that-stay':
            return SAMPLE_GAMES.filter((g) => g.genre === 'Adventure' || g.genre === 'Indie').slice(0, limit);
          case 'worlds-worth-exploring':
            return SAMPLE_GAMES.filter((g) => g.genre === 'Adventure' || g.genre === 'Sci-Fi').slice(0, limit);
          case 'choices-matter':
            return SAMPLE_GAMES.filter((g) => g.genre === 'Puzzle' || g.genre === 'RPG').slice(0, limit);
          case 'adrenaline':
            return SAMPLE_GAMES.filter((g) => g.genre === 'Strategy' || g.genre === 'Action').slice(0, limit);
          case 'critically-acclaimed':
            return [...SAMPLE_GAMES].sort((a, b) => b.rating - a.rating).slice(0, limit);
          case 'hidden-masterpieces':
            return SAMPLE_GAMES.filter((g) => g.hiddenGem).slice(0, limit);
          case 'trending-now':
            return SAMPLE_GAMES.filter((g) => g.trending).slice(0, limit);
          case 'most-anticipated':
            return [];
        }
      }

      switch (id) {
        case 'stories-that-stay':
          return [...games]
            .filter(
              (g) =>
                !g.isUpcoming &&
                (g.dimensions?.narrativeDepth ?? 0) >= 0.8 &&
                ((g.dimensions?.emotionalStorytelling ?? 0) >= 0.78 ||
                  (g.dimensions?.characterDevelopment ?? 0) >= 0.8)
            )
            .sort(
              (a, b) =>
                (b.dimensions!.narrativeDepth +
                  b.dimensions!.characterDevelopment +
                  b.dimensions!.emotionalStorytelling) -
                (a.dimensions!.narrativeDepth +
                  a.dimensions!.characterDevelopment +
                  a.dimensions!.emotionalStorytelling)
            )
            .slice(0, limit);

        case 'worlds-worth-exploring':
          return [...games]
            .filter(
              (g) =>
                !g.isUpcoming &&
                (g.dimensions?.openWorldExploration ?? 0) >= 0.8 &&
                (g.dimensions?.worldBuilding ?? 0) >= 0.8
            )
            .sort(
              (a, b) =>
                b.dimensions!.openWorldExploration +
                b.dimensions!.worldBuilding -
                (a.dimensions!.openWorldExploration + a.dimensions!.worldBuilding)
            )
            .slice(0, limit);

        case 'choices-matter':
          return [...games]
            .filter(
              (g) => !g.isUpcoming && (g.dimensions?.playerChoice ?? 0) >= 0.75
            )
            .sort(
              (a, b) =>
                (b.dimensions?.playerChoice ?? 0) - (a.dimensions?.playerChoice ?? 0)
            )
            .slice(0, limit);

        case 'adrenaline':
          return [...games]
            .filter(
              (g) => !g.isUpcoming && (g.dimensions?.combatIntensity ?? 0) >= 0.8
            )
            .sort(
              (a, b) =>
                (b.dimensions?.combatIntensity ?? 0) - (a.dimensions?.combatIntensity ?? 0)
            )
            .slice(0, limit);

        case 'critically-acclaimed':
          return [...games]
            .filter(
              (g) =>
                !g.isUpcoming &&
                (g.metacriticScore ?? 0) >= 90 &&
                (g.ratingsCount ?? 0) >= 500
            )
            .sort((a, b) => (b.metacriticScore ?? 0) - (a.metacriticScore ?? 0))
            .slice(0, limit);

        case 'hidden-masterpieces':
          return hiddenGems.slice(0, limit);

        case 'trending-now':
          return trendingRail.slice(0, limit).map(applyCoverOverride);

        case 'most-anticipated':
          return upcomingRail.slice(0, limit).map(applyCoverOverride);
      }
    },
    [games, hiddenGems, source, trendingRail, upcomingRail]
  );

  const getGameById = useCallback(
    (id: string) => {
      const found =
        games.find((g) => g.id === id) ??
        upcomingRail.find((g) => g.id === id) ??
        detailCache[id] ??
        SAMPLE_GAMES.find((g) => g.id === id);
      if (!found) return undefined;
      const overridden = resolveCoverUrl(found.id, found.cover);
      return overridden === found.cover ? found : { ...found, cover: overridden };
    },
    [detailCache, games, upcomingRail]
  );

  const fetchGameDetail = useCallback(
    async (slug: string): Promise<Game | null> => {
      if (source !== 'rawg') {
        return SAMPLE_GAMES.find((g) => g.id === slug) ?? null;
      }

      const cachedEntry = detailCacheRef.current[slug];
      if (
        cachedEntry &&
        cachedEntry.synopsis.length > 0 &&
        cachedEntry.source === 'rawg' &&
        Array.isArray(cachedEntry.screenshots) &&
        Boolean(cachedEntry.rawgGenreSlugs && cachedEntry.rawgGenreSlugs.length > 0)
      ) {
        const overridden = resolveCoverUrl(cachedEntry.id, cachedEntry.cover);
        return overridden === cachedEntry.cover
          ? cachedEntry
          : { ...cachedEntry, cover: overridden };
      }

      // Guard against duplicate parallel fetches for the same slug
      if (inFlightDetailRef.current.has(slug)) {
        return cachedEntry ?? flagshipGames.find((g) => g.id === slug) ?? null;
      }
      inFlightDetailRef.current.add(slug);

      const existing =
        flagshipGames.find((g) => g.id === slug) ?? cachedEntry;

      try {
        const needsDetail =
          !existing ||
          existing.synopsis.length === 0 ||
          existing.source !== 'rawg' ||
          existing.isUpcoming ||
          !existing.rawgGenreSlugs ||
          existing.rawgGenreSlugs.length === 0;
        const [detailRes, shotsRes] = await Promise.all([
          needsDetail
            ? fetch(`/api/rawg/games/${encodeURIComponent(slug)}`)
            : Promise.resolve(null),
          fetch(`/api/rawg/games/${encodeURIComponent(slug)}/screenshots`).catch(() => null),
        ]);

        let screenshots: string[] = existing?.screenshots ?? [];
        if (shotsRes && shotsRes.ok) {
          const shotsPayload = (await shotsRes.json()) as {
            results?: Array<{ id: number; image: string }>;
          };
          const parsedShots = (shotsPayload.results ?? [])
            .map((s) => s.image)
            .filter((url) => Boolean(url));
          screenshots = parsedShots.slice(0, 6);
        }

        let normalized: Game | null = existing ?? null;
        if (detailRes && detailRes.ok) {
          const detail = (await detailRes.json()) as RawgGameDetail;
          const idx = games.findIndex((g) => g.id === slug);
          normalized = normalizeRawgGame(detail, idx >= 0 ? idx : 0, detail);
        }

        if (!normalized) return null;
        const enriched: Game = { ...normalized, screenshots };
        detailCacheRef.current = { ...detailCacheRef.current, [slug]: enriched };
        setDetailCache((prev) => ({ ...prev, [slug]: enriched }));
        return enriched;
      } catch {
        return existing ?? null;
      } finally {
        inFlightDetailRef.current.delete(slug);
      }
    },
    [flagshipGames, games, source]
  );

  // Hydrate any top FYG-logged slugs missing from the initial catalogue cache
  useEffect(() => {
    if (source !== 'rawg' || communityTop.length === 0) return;
    const loadedIds = new Set(games.map((g) => g.id));
    for (const row of communityTop.slice(0, 9)) {
      if (!loadedIds.has(row.game_slug) && !detailCacheRef.current[row.game_slug]) {
        void fetchGameDetail(row.game_slug);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityTop, source]);

  const searchRemote = useCallback(
    async (query: string): Promise<Game[]> => {
      const q = query.trim();
      if (source !== 'rawg' || q.length < 2) return [];
      try {
        const res = await fetch(
          `/api/rawg/games?search=${encodeURIComponent(q)}&page_size=8`
        );
        if (!res.ok) return [];
        const data = (await res.json()) as { results?: RawgGameListItem[] };
        const items = dedupeGames(
          (data.results ?? [])
            .filter((item) => Boolean(item.background_image))
            .map((item, idx) => normalizeRawgGame(item, idx))
        );
        setDetailCache((prev) => {
          const next = { ...prev };
          for (const g of items) {
            if (!next[g.id]) next[g.id] = g;
          }
          return next;
        });
        mergeIntoDynamicPool(items);
        return items;
      } catch {
        return [];
      }
    },
    [mergeIntoDynamicPool, source]
  );

  /**
   * Unified dynamic query engine over the full live catalogue.
   * Supports arbitrary genre, platform, era, ordering, search, and pagination.
   * Merges all returned games into the unified in-memory layer with deduplication.
   */
  const queryCatalogue = useCallback(
    async (params: DynamicQueryParams): Promise<DynamicQueryResult> => {
      if (source !== 'rawg') {
        return { items: [], hasNext: false, totalCount: 0 };
      }

      const qp = new URLSearchParams();
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(40, Math.max(12, params.pageSize ?? 30));
      qp.set('page', String(page));
      qp.set('page_size', String(pageSize));
      qp.set('ordering', SORT_API_ORDERING[params.sort ?? 'popular'] ?? '-added');

      if (params.rawgGenres && params.rawgGenres.trim().length > 0) {
        qp.set('genres', params.rawgGenres.trim().toLowerCase());
      } else if (params.genre && params.genre !== 'All') {
        const gq = GENRE_API_QUERY[params.genre];
        const [k, v] = gq.split('=');
        if (k && v) qp.set(k, v);
      }

      if (params.rawgTags && params.rawgTags.trim().length > 0) {
        qp.set('tags', params.rawgTags.trim().toLowerCase());
      }

      if (params.platformId && params.platformId !== 'all') {
        const pf = PLATFORM_FILTERS.find((p) => p.id === params.platformId);
        if (pf?.rawgParam) {
          const [k, v] = pf.rawgParam.split('=');
          if (k && v) qp.set(k, v);
        }
      }

      if (params.eraId && params.eraId !== 'all') {
        const ef = ERA_FILTERS.find((e) => e.id === params.eraId);
        if (ef?.dates) qp.set('dates', ef.dates);
      }

      if (params.search && params.search.trim().length >= 2) {
        qp.set('search', params.search.trim());
      }

      qp.sort();
      const cacheKey = qp.toString();
      const cached = queryCacheRef.current.get(cacheKey);
      if (cached) return cached;

      try {
        const res = await fetch(`/api/rawg/games?${cacheKey}`);
        if (!res.ok) return { items: [], hasNext: false, totalCount: 0 };
        const payload = (await res.json()) as {
          results?: RawgGameListItem[];
          next?: string | null;
          count?: number;
        };

        const items = dedupeGames(
          (payload.results ?? [])
            .filter((item) => isValidRawgEntry(item, false))
            .map((item, idx) => {
              const g = normalizeRawgGame(item, 600 + page * pageSize + idx, undefined, false);
              if (params.genre && params.genre !== 'All') {
                const gSet = new Set<GameGenre>(g.genres ?? [g.genre]);
                gSet.add(params.genre);
                return { ...g, genres: Array.from(gSet) };
              }
              return g;
            })
        );

        const result: DynamicQueryResult = {
          items,
          hasNext: Boolean(payload.next),
          totalCount: payload.count ?? items.length,
        };

        queryCacheRef.current.set(cacheKey, result);
        mergeIntoDynamicPool(items);
        return result;
      } catch {
        return { items: [], hasNext: false, totalCount: 0 };
      }
    },
    [mergeIntoDynamicPool, source]
  );

  /**
   * Varied randomized exploration feed across eras, orderings, and pages
   * so Discover never gets stuck showing the same initial cached games.
   */
  const exploreRandomSlice = useCallback(async (): Promise<Game[]> => {
    if (source !== 'rawg') return SAMPLE_GAMES.slice(0, 6);

    const eras = ['2020s', '2010s', '2000s', 'classic'] as const;
    const orderings = ['popular', 'rating', 'metacritic', 'year_desc'] as const;
    const randomEra = eras[Math.floor(Math.random() * eras.length)];
    const randomOrder = orderings[Math.floor(Math.random() * orderings.length)];
    const randomPage = 1 + Math.floor(Math.random() * 5);

    const res = await queryCatalogue({
      eraId: randomEra,
      sort: randomOrder,
      page: randomPage,
      pageSize: 24,
    });

    // Fallback to page 1 popular if a deep era/order slice returned sparse entries
    if (res.items.length < 6) {
      const fallback = await queryCatalogue({
        eraId: '2010s',
        sort: 'popular',
        page: 1 + Math.floor(Math.random() * 3),
        pageSize: 24,
      });
      return fallback.items;
    }

    return res.items;
  }, [queryCatalogue, source]);

  /**
   * Expands the unified discovery pool dynamically using each seed's REAL RAWG
   * genre slugs (including Racing, Sports, Fighting, Platformer, Arcade, Card,
   * etc.) AND distinctive gameplay tag slugs (e.g. `driving`, `street-racing`,
   * `souls-like`, `metroidvania`, `roguelike`).
   *
   * - Initial pass (`deep: false`) fetches page 1 ordered by popularity/rating so
   *   iconic peers of ANY genre immediately enter the Taste Map & Discover pool.
   * - Deep pass (`deep: true`) pulls deeper pages for fresh discoveries.
   */
  const expandTastePoolForSeeds = useCallback(
    async (
      seedGames: Game[],
      options?: { deep?: boolean }
    ): Promise<number> => {
      if (source !== 'rawg' || seedGames.length === 0) return 0;

      const isDeep = Boolean(options?.deep);
      const genreCounts = new Map<string, number>();
      const tagCounts = new Map<string, number>();

      for (const s of seedGames) {
        for (const gSlug of getRealGenreSlugs(s)) {
          // Ignore generic catch-all mapping strings
          if (!gSlug || gSlug === 'sci-fi' || gSlug === 'horror') continue;
          const normalized =
            gSlug === 'rpg' ? 'role-playing-games-rpg' : gSlug;
          genreCounts.set(normalized, (genreCounts.get(normalized) ?? 0) + 1);
        }
        for (const tSlug of getSignatureTagSlugs(s, 4)) {
          tagCounts.set(tSlug, (tagCounts.get(tSlug) ?? 0) + 1);
        }
      }

      // Prioritize specialized genres (racing, sports, fighting, platformer, puzzle, etc.)
      // ahead of ultra-broad buckets like `action` or `indie`
      const BROAD_GENRES = new Set(['action', 'adventure', 'indie']);
      const topGenres = Array.from(genreCounts.entries())
        .sort((a, b) => {
          const aSpec = BROAD_GENRES.has(a[0]) ? 0 : 1;
          const bSpec = BROAD_GENRES.has(b[0]) ? 0 : 1;
          if (aSpec !== bSpec) return bSpec - aSpec;
          return b[1] - a[1];
        })
        .slice(0, 3)
        .map(([g]) => g);

      const topTags = Array.from(tagCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([t]) => t);

      const requests: Array<Promise<DynamicQueryResult>> = [];
      const page = isDeep ? 2 + Math.floor(Math.random() * 3) : 1;
      const sort = isDeep ? 'rating' : 'popular';

      for (const rawgGenre of topGenres) {
        requests.push(
          queryCatalogue({
            rawgGenres: rawgGenre,
            sort,
            page,
            pageSize: 30,
          })
        );
        // Also pull top-rated peers for specialized genres on first auto-pass
        if (!isDeep && !BROAD_GENRES.has(rawgGenre)) {
          requests.push(
            queryCatalogue({
              rawgGenres: rawgGenre,
              sort: 'metacritic',
              page: 1,
              pageSize: 20,
            })
          );
        }
      }

      for (const rawgTag of topTags) {
        requests.push(
          queryCatalogue({
            rawgTags: rawgTag,
            sort: isDeep ? 'rating' : 'popular',
            page: isDeep ? 2 : 1,
            pageSize: 24,
          })
        );
      }

      const settled = await Promise.allSettled(requests);
      const uniqueIds = new Set<string>();
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          for (const item of res.value.items) {
            uniqueIds.add(item.id);
          }
        }
      }
      return uniqueIds.size;
    },
    [queryCatalogue, source]
  );

  const loadMoreGames = useCallback(async () => {
    if (source !== 'rawg' || isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const res = await queryCatalogue({
        sort: 'popular',
        page: nextPage,
        pageSize: 36,
      });
      if (res.items.length === 0 || !res.hasNext) {
        setHasMore(false);
      } else {
        setNextPage((p) => p + 1);
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, nextPage, queryCatalogue, source]);

  const reloadCatalogue = useCallback(() => {
    try {
      window.localStorage.removeItem(CACHE_KEY);
    } catch {
      // Ignore
    }
    setRefreshToken((t) => t + 1);
  }, []);

  const value = useMemo<CatalogueContextValue>(
    () => ({
      games,
      dynamicCount: dynamicPool.length,
      featuredGames,
      featuredSource,
      featuredLogCounts,
      hiddenGems,
      trendingGames,
      upcomingGames,
      recentGames,
      tasteModel,
      source,
      isLoading,
      isLoadingMore,
      loadingGenre,
      hasMore,
      error,
      getGameById,
      getGamesForGenre,
      ensureGenreLoaded,
      getCollectionGames,
      fetchGameDetail,
      searchRemote,
      queryCatalogue,
      exploreRandomSlice,
      expandTastePoolForSeeds,
      loadMoreGames,
      refreshMostLogged,
      reloadCatalogue,
    }),
    [
      games,
      dynamicPool.length,
      featuredGames,
      featuredSource,
      featuredLogCounts,
      hiddenGems,
      trendingGames,
      upcomingGames,
      recentGames,
      tasteModel,
      source,
      isLoading,
      isLoadingMore,
      loadingGenre,
      hasMore,
      error,
      getGameById,
      getGamesForGenre,
      ensureGenreLoaded,
      getCollectionGames,
      fetchGameDetail,
      searchRemote,
      queryCatalogue,
      exploreRandomSlice,
      expandTastePoolForSeeds,
      loadMoreGames,
      refreshMostLogged,
      reloadCatalogue,
    ]
  );

  return (
    <CatalogueContext.Provider value={value}>
      {children}
    </CatalogueContext.Provider>
  );
}

export function useCatalogue(): CatalogueContextValue {
  const ctx = useContext(CatalogueContext);
  if (!ctx) throw new Error('useCatalogue must be used within CatalogueProvider');
  return ctx;
}
