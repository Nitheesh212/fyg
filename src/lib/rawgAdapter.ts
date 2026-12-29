import {
  DIMENSION_KEYWORDS,
  EDITORIAL_DIMENSION_OVERLAYS,
  HERO_FEATURED_SLUGS,
  NOISE_TAG_PATTERNS,
  PLAYTIME_BREAKDOWNS,
} from '../data/curation';
import {
  CollectionId,
  DimensionVector,
  ExperienceDimension,
  Game,
  GameGenre,
  GameRatingSource,
} from '../types/game';

interface RawgNamed {
  id: number;
  name: string;
  slug: string;
  language?: string;
}

interface RawgPlatformEntry {
  platform: RawgNamed;
}

interface RawgScreenshot {
  id: number;
  image: string;
}

export interface RawgGameListItem {
  id: number;
  slug: string;
  name: string;
  released: string | null;
  tba?: boolean;
  background_image: string | null;
  rating: number; // 0..5
  ratings_count: number;
  metacritic: number | null;
  added?: number;
  playtime: number;
  genres: RawgNamed[];
  tags?: RawgNamed[];
  platforms?: RawgPlatformEntry[];
  short_screenshots?: RawgScreenshot[];
  dominant_color?: string;
}

export interface RawgGameDetail extends RawgGameListItem {
  description_raw?: string;
  developers?: RawgNamed[];
  publishers?: RawgNamed[];
  stores?: Array<{
    id: number;
    url?: string;
    store: { id: number; name: string; slug: string; domain?: string };
  }>;
}

/**
 * Curated official textless main cover overrides (cropped 1:1 from official Steam
 * library_hero key art when available, or clean textless RAWG artwork) for games
 * whose default RAWG key art carries baked-in logos or text.
 */
export const COVER_OVERRIDES: Record<string, string> = {
  'clair-obscur-expedition-33': '/covers/clair-obscur-expedition-33.jpg?v=2',
  'detroit-become-human': '/covers/detroit-become-human.jpg',
  'dispatch-2': '/covers/dispatch.jpg',
  'ea-sports-fc-26': '/covers/ea-sports-fc-26.jpg',
};

export function resolveCoverUrl(slug: string, fallbackUrl: string): string {
  return COVER_OVERRIDES[slug] ?? fallbackUrl;
}

const ACCENT_PALETTE = [
  '#4a6b7a',
  '#6c7c72',
  '#7d8a92',
  '#506468',
  '#3f6a56',
  '#6f6c66',
  '#4f6e7d',
  '#8d6447',
  '#3f7673',
  '#5a89a8',
  '#8d7a58',
];

function pickAccentHex(slug: string, rawDominant?: string): string {
  if (
    rawDominant &&
    /^[0-9a-fA-F]{6}$/.test(rawDominant) &&
    rawDominant.toLowerCase() !== '0f0f0f'
  ) {
    return `#${rawDominant}`;
  }
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

function extractMajorGenres(
  rawGenres: RawgNamed[],
  rawTags: RawgNamed[]
): GameGenre[] {
  const gSlugs = new Set(rawGenres.map((g) => g.slug.toLowerCase()));
  const tSlugs = new Set(rawTags.map((t) => t.slug.toLowerCase()));
  const out: GameGenre[] = [];

  if (gSlugs.has('action')) out.push('Action');
  if (gSlugs.has('adventure')) out.push('Adventure');
  if (gSlugs.has('role-playing-games-rpg')) out.push('RPG');
  if (gSlugs.has('shooter')) out.push('Shooter');
  if (gSlugs.has('strategy')) out.push('Strategy');
  if (gSlugs.has('simulation')) out.push('Simulation');
  if (gSlugs.has('puzzle')) out.push('Puzzle');
  if (gSlugs.has('indie')) out.push('Indie');
  if (tSlugs.has('horror') || tSlugs.has('survival-horror') || tSlugs.has('psychological-horror')) {
    out.push('Horror');
  }
  if (tSlugs.has('sci-fi') || tSlugs.has('cyberpunk') || tSlugs.has('space')) {
    out.push('Sci-Fi');
  }

  return out.length > 0 ? out : ['Action'];
}

function formatMonth(iso: string | null): string {
  if (!iso) return 'TBA';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBA';
  return d.toLocaleString('en-US', { month: 'long' });
}

function shortenPlatform(name: string): string {
  return name
    .replace('PlayStation ', 'PS')
    .replace('Nintendo Switch', 'Switch')
    .replace('Xbox Series S/X', 'Xbox Series')
    .replace('macOS', 'Mac');
}

function isNoiseTag(tag: RawgNamed): boolean {
  if (tag.language && tag.language !== 'eng') return true;
  return NOISE_TAG_PATTERNS.some(
    (re) => re.test(tag.slug) || re.test(tag.name)
  );
}

/**
 * Computes genuine experiential dimension scores strictly from cleaned RAWG tags,
 * genres, and description_raw text. Overlays are applied ONLY when explicitly
 * defined in EDITORIAL_DIMENSION_OVERLAYS and labeled 'editorial_hybrid'.
 */
export function computeDimensions(
  slug: string,
  genres: string[],
  cleanTagSlugs: string[],
  description: string
): { dimensions: DimensionVector; origin: 'rawg' | 'editorial_hybrid' } {
  const descLower = description.toLowerCase();
  const tokenSet = new Set([
    ...genres.map((g) => g.toLowerCase()),
    ...cleanTagSlugs.map((t) => t.toLowerCase()),
  ]);

  const keys = Object.keys(DIMENSION_KEYWORDS) as ExperienceDimension[];
  const computed = {} as DimensionVector;

  for (const key of keys) {
    const keywords = DIMENSION_KEYWORDS[key];
    let hits = 0;

    for (const kw of keywords) {
      if (tokenSet.has(kw) || tokenSet.has(kw.replace(/\s+/g, '-'))) {
        hits += 1.0;
      } else if (descLower.length > 0 && descLower.includes(kw.replace(/-/g, ' '))) {
        hits += 0.45;
      }
    }

    // Soft saturation curve maps hits cleanly into [0, 0.92]
    computed[key] = Math.min(0.92, Number((hits / (hits + 2.4)).toFixed(3)));
  }

  const overlay = EDITORIAL_DIMENSION_OVERLAYS[slug];
  if (overlay) {
    const merged = { ...computed };
    for (const [k, v] of Object.entries(overlay) as Array<[ExperienceDimension, number]>) {
      merged[k] = v;
    }
    return { dimensions: merged, origin: 'editorial_hybrid' };
  }

  return { dimensions: computed, origin: 'rawg' };
}

/**
 * Shared thresholds and standalone check for Hidden Masterpieces so both
 * `assignCollections()` and `CatalogueContext` apply one consistent rule.
 */
export const HIDDEN_GEM_THRESHOLDS = {
  minMetacritic: 80,
  maxMetacritic: 91,
  minCommunityRating: 4.2,
  minRatingsCount: 200,
  maxRatingsCount: 1000,
  maxAddedCount: 3500,
} as const;

const NON_STANDALONE_TITLE_RE =
  /\b(dlc|expansion|edition|collection|remaster(?:ed)?|remake|bundle|trilogy|anthology|complete|goty|game of the year|director'?s cut|final cut|definitive|deluxe|special|enhanced|redux|reloaded|reborn|anniversary|afterbirth|frozen wilds|ringed city|ashes of ariandel|octo expansion|phantom liberty|shadow of the erdtree|blood and wine|hearts of stone|left behind|the following|iceborne|delicious last course|nonary games|pack|season pass|soundtrack|prologue|demo|3d|hd|vr)\b|\+\s*$/i;

const EXCLUDED_HIDDEN_GEM_TAGS = new Set([
  'vr',
  'vr-only',
  'dlc',
  'expansion',
  'mod',
]);

export function isStandaloneRawgRelease(
  title: string,
  rawTagSlugs: string[] = [],
  platformKeys: string[] = []
): boolean {
  if (NON_STANDALONE_TITLE_RE.test(title)) return false;
  if (rawTagSlugs.some((t) => EXCLUDED_HIDDEN_GEM_TAGS.has(t.toLowerCase()))) {
    return false;
  }
  if (
    platformKeys.length > 0 &&
    platformKeys.every((p) => /^(ios|android)$/i.test(p))
  ) {
    return false;
  }
  return true;
}

export function isHiddenMasterpieceCandidate(input: {
  title: string;
  rawgGenreSlugs?: string[];
  rawTagSlugs?: string[];
  platformKeys?: string[];
  metacriticScore: number | null | undefined;
  communityRating: number;
  ratingsCount: number;
  addedCount: number;
  isUpcoming: boolean;
}): boolean {
  if (input.isUpcoming) return false;
  const isIndie = (input.rawgGenreSlugs ?? []).some(
    (g) => g.toLowerCase() === 'indie'
  );
  if (!isIndie) return false;
  if (
    !isStandaloneRawgRelease(
      input.title,
      input.rawTagSlugs,
      input.platformKeys
    )
  ) {
    return false;
  }
  const mc = input.metacriticScore;
  if (mc === null || mc === undefined) return false;
  return (
    mc >= HIDDEN_GEM_THRESHOLDS.minMetacritic &&
    mc <= HIDDEN_GEM_THRESHOLDS.maxMetacritic &&
    input.communityRating >= HIDDEN_GEM_THRESHOLDS.minCommunityRating &&
    input.ratingsCount >= HIDDEN_GEM_THRESHOLDS.minRatingsCount &&
    input.ratingsCount <= HIDDEN_GEM_THRESHOLDS.maxRatingsCount &&
    input.addedCount <= HIDDEN_GEM_THRESHOLDS.maxAddedCount
  );
}

/**
 * Balanced acclaim score combining community rating (65%) and Metacritic (35%).
 */
export function getHiddenGemScore(game: {
  communityRating?: number;
  metacriticScore?: number | null;
}): number {
  const community100 = (game.communityRating ?? 0) * 20;
  const mc = game.metacriticScore ?? community100;
  return community100 * 0.65 + mc * 0.35;
}

/**
 * Derives collection membership purely from computed dimensions and verified RAWG metrics.
 * Zero array-index modulo assignments!
 */
export function assignCollections(game: {
  id: string;
  title?: string;
  rawgGenreSlugs?: string[];
  rawTagSlugs?: string[];
  platformKeys?: string[];
  dimensions: DimensionVector;
  metacriticScore: number | null;
  communityRating: number;
  ratingsCount: number;
  addedCount: number;
  isUpcoming: boolean;
  releaseDateIso: string;
}): CollectionId[] {
  const ids: CollectionId[] = [];
  const d = game.dimensions;

  if (game.isUpcoming) {
    if (game.addedCount >= 30) ids.push('most-anticipated');
    return ids;
  }

  if (d.narrativeDepth >= 0.8 && (d.emotionalStorytelling >= 0.78 || d.characterDevelopment >= 0.8)) {
    ids.push('stories-that-stay');
  }
  if (d.openWorldExploration >= 0.8 && d.worldBuilding >= 0.8) {
    ids.push('worlds-worth-exploring');
  }
  if (d.playerChoice >= 0.75) {
    ids.push('choices-matter');
  }
  if (d.combatIntensity >= 0.8) {
    ids.push('adrenaline');
  }
  if (game.metacriticScore !== null && game.metacriticScore >= 90 && game.ratingsCount >= 500) {
    ids.push('critically-acclaimed');
  }
  if (
    isHiddenMasterpieceCandidate({
      title: game.title ?? '',
      rawgGenreSlugs: game.rawgGenreSlugs,
      rawTagSlugs: game.rawTagSlugs,
      platformKeys: game.platformKeys,
      metacriticScore: game.metacriticScore,
      communityRating: game.communityRating,
      ratingsCount: game.ratingsCount,
      addedCount: game.addedCount,
      isUpcoming: game.isUpcoming,
    })
  ) {
    ids.push('hidden-masterpieces');
  }

  const releaseMs = new Date(game.releaseDateIso).getTime();
  const twelveMonthsAgo = Date.now() - 365 * 24 * 60 * 60 * 1000;
  if (!Number.isNaN(releaseMs) && releaseMs >= twelveMonthsAgo && releaseMs <= Date.now()) {
    ids.push('trending-now');
  }

  return ids;
}

/**
 * Strips known duplicate/patch/re-release junk titles (e.g. "Soulcalibur (1998)"
 * with 0 ratings or "Half-Life 2: Update").
 */
export function isValidRawgEntry(item: RawgGameListItem, allowUpcoming = false): boolean {
  if (!item.background_image) return false;
  if (/\bupdate\b|\bremaster test\b|\bdemo\b/i.test(item.name)) return false;

  const isFuture =
    Boolean(item.tba) ||
    (item.released ? new Date(item.released).getTime() > Date.now() : false);

  if (isFuture) {
    return allowUpcoming && (item.added ?? 0) >= 20;
  }

  // Released games MUST have real community ratings (prevents 0-review duplicates!)
  return (item.ratings_count ?? 0) >= 25 && (item.rating ?? 0) > 0;
}

export function normalizeBaseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(\d{4}\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeRawgGame(
  item: RawgGameListItem,
  index = 0,
  detail?: RawgGameDetail,
  forceUpcoming = false
): Game {
  const releasedIso = item.released ?? '';
  const releaseTime = releasedIso ? new Date(releasedIso).getTime() : NaN;
  const isUpcoming =
    forceUpcoming ||
    Boolean(item.tba) ||
    (!Number.isNaN(releaseTime) && releaseTime > Date.now());

  const year = releasedIso
    ? Number(releasedIso.slice(0, 4)) || (isUpcoming ? 2027 : 2024)
    : isUpcoming
      ? 2027
      : 2024;

  const genreList = (detail?.genres ?? item.genres ?? []).map((g) => g.name);
  const rawgGenreSlugs = (detail?.genres ?? item.genres ?? [])
    .map((g) => g.slug.toLowerCase())
    .filter(Boolean);
  const rawgGenreNames = genreList.filter(Boolean);

  // Scan ALL tags, drop utility/noise BEFORE slicing!
  const rawTags = detail?.tags ?? item.tags ?? [];
  const filteredTags = rawTags.filter((t) => !isNoiseTag(t));
  const cleanTagNames = filteredTags.map((t) => t.name).slice(0, 12);
  const cleanTagSlugs = filteredTags.map((t) => t.slug.toLowerCase()).slice(0, 20);

  const ratings: GameRatingSource[] = [];
  const metacriticScore =
    typeof item.metacritic === 'number' && item.metacritic > 0
      ? item.metacritic
      : null;

  if (metacriticScore !== null) {
    ratings.push({
      id: 'critic',
      sourceName: 'Metacritic',
      score: metacriticScore,
      scale: 100,
      label:
        metacriticScore >= 90
          ? 'Universal Acclaim'
          : metacriticScore >= 75
            ? 'Generally Favorable'
            : 'Mixed or Average',
      reviewCount: 0,
      methodologyNote: 'Published critic aggregate score.',
    });
  }

  if (typeof item.rating === 'number' && item.rating > 0 && (item.ratings_count ?? 0) > 0) {
    ratings.push({
      id: 'community',
      sourceName: 'Community Rating',
      score: item.rating,
      scale: 5,
      label:
        item.rating >= 4.4
          ? 'Exceptional'
          : item.rating >= 4.0
            ? 'Recommended'
            : 'Notable',
      reviewCount: item.ratings_count || 0,
      methodologyNote: 'Five-point verified community average.',
    });
  }

  const rawDescription = (detail?.description_raw ?? '').trim();
  const paragraphs = rawDescription
    ? rawDescription
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const logline =
    paragraphs[0]?.split(/(?<=[.!?])\s+/)[0] ||
    (isUpcoming
      ? `Scheduled for ${formatMonth(item.released)} ${year}.`
      : genreList.length > 0
        ? `${genreList.slice(0, 2).join(' · ')} · ${cleanTagNames.slice(0, 2).join(', ') || 'Curated Archive'}.`
        : 'Curated title in the archive.');

  const developer =
    detail?.developers && detail.developers.length > 0
      ? detail.developers.map((d) => d.name).join(', ')
      : genreList[0] ?? 'Independent Studio';

  const publisher =
    detail?.publishers && detail.publishers.length > 0
      ? detail.publishers.map((p) => p.name).join(', ')
      : 'See store listing';

  const platforms = (detail?.platforms ?? item.platforms ?? [])
    .map((p) => shortenPlatform(p.platform.name))
    .slice(0, 5);

  const screenshots = (item.short_screenshots ?? [])
    .map((s) => s.image)
    .filter((url) => Boolean(url) && url !== item.background_image)
    .slice(0, 6);

  const { dimensions, origin } = computeDimensions(
    item.slug,
    genreList,
    cleanTagSlugs,
    rawDescription
  );

  const ratingsCount = item.ratings_count ?? 0;
  const addedCount = item.added ?? 0;
  const communityRating = item.rating ?? 0;

  const rawTagSlugs = rawTags.map((t) => t.slug.toLowerCase()).filter(Boolean);
  const platformKeys = (detail?.platforms ?? item.platforms ?? [])
    .map((p) => p.platform.slug.toLowerCase())
    .filter(Boolean);

  const curatedCollectionIds = assignCollections({
    id: item.slug,
    title: item.name,
    rawgGenreSlugs,
    rawTagSlugs,
    platformKeys,
    dimensions,
    metacriticScore,
    communityRating,
    ratingsCount,
    addedCount,
    isUpcoming,
    releaseDateIso: releasedIso,
  });

  const displayScore =
    metacriticScore !== null
      ? metacriticScore
      : communityRating > 0
        ? Math.round(communityRating * 20)
        : 0;

  const isHiddenGem = curatedCollectionIds.includes('hidden-masterpieces');

  const playtimeBreakdown = PLAYTIME_BREAKDOWNS[item.slug];

  const majorGenres = extractMajorGenres(detail?.genres ?? item.genres ?? [], rawTags);

  return {
    id: item.slug,
    rawgSlug: item.slug,
    source: 'rawg',
    catalogNumber: `FYG-${String(index + 1).padStart(3, '0')}`,
    title: item.name,
    studio: developer,
    publisher,
    year,
    releaseMonth: formatMonth(item.released),
    releaseDateIso: releasedIso || `${year}-12-31`,
    genre: majorGenres[0],
    genres: majorGenres,
    rawgGenreSlugs,
    rawgGenreNames,
    rawgTagSlugs: cleanTagSlugs,
    secondaryTag: genreList.slice(0, 2).join(' / ') || 'Curated Release',
    tags: cleanTagNames.slice(0, 6),
    themes: cleanTagNames.slice(0, 4),
    platforms: platforms.length > 0 ? platforms : ['PC'],
    playtimeHours:
      playtimeBreakdown?.mainStory ??
      (item.playtime > 0 ? `~${item.playtime} hrs` : isUpcoming ? 'Upcoming' : 'Varies'),
    mainStoryHours: playtimeBreakdown?.mainStory,
    completionistHours: playtimeBreakdown?.completionist,
    rating: displayScore,
    metacriticScore,
    communityRating,
    ratingsCount,
    addedCount,
    isUpcoming,
    tba: Boolean(item.tba),
    ratings,
    logline,
    synopsis:
      paragraphs.length > 0
        ? paragraphs
        : [
            isUpcoming
              ? `Upcoming release tracked by ${addedCount.toLocaleString()} players.`
              : 'Open this title to read its full synopsis and view screenshots.',
          ],
    editorialNote:
      cleanTagNames.length > 0
        ? `Defining elements: ${cleanTagNames.slice(0, 4).join(', ')}.`
        : `${genreList.join(', ') || 'Interactive release'} (${year}).`,
    moods: cleanTagNames.slice(0, 4),
    accentHex: pickAccentHex(item.slug, item.dominant_color),
    cover: resolveCoverUrl(item.slug, item.background_image ?? screenshots[0] ?? ''),
    featured: HERO_FEATURED_SLUGS.includes(item.slug),
    trending: curatedCollectionIds.includes('trending-now'),
    recentlyReleased: curatedCollectionIds.includes('trending-now'),
    hiddenGem: isHiddenGem,
    hiddenGemNote: isHiddenGem
      ? `${communityRating.toFixed(2)}/5 across ${ratingsCount.toLocaleString()} ratings${
          metacriticScore !== null ? ` · Metacritic ${metacriticScore}/100` : ''
        } · ${addedCount.toLocaleString()} adds.`
      : undefined,
    curatedCollectionIds,
    dimensions,
    dimensionOrigin: origin,
    director: developer,
    composer: '—',
    screenshots,
    offers: [],
  };
}
