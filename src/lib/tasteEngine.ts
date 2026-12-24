import {
  DIMENSION_LABELS,
  DimensionVector,
  ExperienceDimension,
  Game,
  UserGameEntry,
} from '../types/game';

/**
 * FYG Hybrid Content-Based Recommendation Engine.
 * Combines:
 *   1. Real RAWG genre & subgenre/gameplay tag similarity (so Racing, Sports,
 *      Fighting, Platformer, Arcade, Card, Strategy, Horror, RPG, etc. all
 *      match accurately without collapsing into generic "Action").
 *   2. 8-dimension experiential similarity (narrative depth, character development,
 *      emotional storytelling, open-world exploration, world-building, player choice,
 *      combat intensity, atmosphere & pacing).
 *   3. Cleaned TF-IDF cosine similarity over real genres, filtered tags, themes,
 *      moods, logline, and description_raw text.
 *
 * Strictly zero invented scores or hallucinated reasons: every explanation names
 * real shared genres, gameplay tags, or experiential dimensions.
 */

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by',
  'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during',
  'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out',
  'on', 'off', 'over', 'under', 'again', 'further', 'once', 'here', 'there',
  'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
  'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does',
  'did', 'that', 'this', 'these', 'those', 'their', 'your', 'you', 'its', 'they',
  'them', 'who', 'whom', 'which', 'what', 'whose', 'as', 'of', 'it', 'one',
  'two', 'three', 'every', 'never', 'nothing', 'across', 'around', 'along',
  'within', 'without', 'until', 'while', 'even', 'much', 'many', 'still', 'yet',
  'also', 'like', 'feels', 'feel', 'game', 'games', 'player', 'players', 'world',
  'worlds', 'time', 'turn', 'turns', 'makes', 'rather', 'play', 'take', 'new',
  'rawg', 'release', 'tracked', 'singleplayer', 'multiplayer', 'steam', 'cloud',
  'achievements', 'controller', 'support', 'full', 'partial', 'online', 'local',
]);

/**
 * Boilerplate platform/mode/meta tags that should NOT make two unrelated genres
 * look similar (e.g. Need for Speed and The Witcher 3 both having "singleplayer"
 * or "great-soundtrack").
 */
export const GENERIC_TAG_SLUGS = new Set([
  'singleplayer',
  'multiplayer',
  'co-op',
  'online-co-op',
  'local-co-op',
  'coop',
  'pvp',
  'online-pvp',
  'local-multiplayer',
  'cross-platform-multiplayer',
  'split-screen',
  'steam-achievements',
  'steam-cloud',
  'steam-trading-cards',
  'steam-leaderboards',
  'steam-workshop',
  'full-controller-support',
  'partial-controller-support',
  'controller',
  'gamepad',
  'in-app-purchases',
  'microtransactions',
  'achievements',
  'leaderboards',
  'stats',
  'captions-available',
  'includes-level-editor',
  'level-editor',
  'moddable',
  'great-soundtrack',
  'soundtrack',
  'classic',
  'remake',
  'remaster',
  'hd',
  '3d',
  '2d',
  'first-person',
  'third-person',
  'short',
  'replay-value',
  'difficult',
  'colorful',
  'dark',
  'atmospheric',
  'exclusive',
  'vr',
]);

/**
 * Specialized genres where cross-genre drift (e.g. recommending an RPG for a
 * racing game seed) feels jarring unless genres or core gameplay tags overlap.
 */
const SPECIALIZED_GENRE_SLUGS = new Set([
  'racing',
  'sports',
  'fighting',
  'platformer',
  'puzzle',
  'card',
  'board-games-card',
  'educational',
  'music',
  'family',
  'arcade',
]);

const DIMENSION_KEYS: ExperienceDimension[] = [
  'narrativeDepth',
  'characterDevelopment',
  'emotionalStorytelling',
  'openWorldExploration',
  'worldBuilding',
  'playerChoice',
  'combatIntensity',
  'atmospherePacing',
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

function getEffectiveGenreSlugs(game: Game): string[] {
  if (game.rawgGenreSlugs && game.rawgGenreSlugs.length > 0) {
    return game.rawgGenreSlugs.map((g) => g.toLowerCase());
  }
  const fromSecondary = (game.secondaryTag || '')
    .split('/')
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, '-'))
    .filter((s) => s && s !== 'curated-release');
  if (fromSecondary.length > 0) return fromSecondary;
  return [game.genre.toLowerCase()];
}

function getEffectiveGenreNames(game: Game): string[] {
  if (game.rawgGenreNames && game.rawgGenreNames.length > 0) {
    return game.rawgGenreNames;
  }
  const fromSecondary = (game.secondaryTag || '')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== 'curated release');
  if (fromSecondary.length > 0) return fromSecondary;
  return [game.genre];
}

function getEffectiveTagSlugs(game: Game): string[] {
  const raw =
    game.rawgTagSlugs && game.rawgTagSlugs.length > 0
      ? game.rawgTagSlugs
      : game.tags.map((t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));

  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawSlug of raw) {
    const slug = rawSlug.toLowerCase().trim();
    if (!slug || GENERIC_TAG_SLUGS.has(slug) || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

function prettifySlug(slug: string): string {
  return slug
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Picks the most distinctive RAWG gameplay tags for a seed game so dynamic
 * catalogue queries pull genuine peers (e.g. `driving`, `street-racing`,
 * `souls-like`, `metroidvania`, `roguelike`, `deckbuilder`).
 */
export function getSignatureTagSlugs(game: Game, max = 3): string[] {
  return getEffectiveTagSlugs(game)
    .filter(
      (slug) =>
        slug !== 'open-world' &&
        slug !== 'story-rich' &&
        slug !== 'action' &&
        slug !== 'adventure' &&
        slug !== 'indie' &&
        slug !== 'rpg' &&
        slug !== 'fantasy' &&
        slug !== 'sci-fi' &&
        slug !== 'comedy' &&
        slug !== 'funny' &&
        slug !== 'retro'
    )
    .slice(0, max);
}

export function getRealGenreSlugs(game: Game): string[] {
  return getEffectiveGenreSlugs(game);
}

function buildWeightedTokens(game: Game): string[] {
  const realGenreTokens = getEffectiveGenreNames(game).flatMap((g) => tokenize(g));
  const cleanTagTokens = getEffectiveTagSlugs(game).flatMap((t) => tokenize(t.replace(/-/g, ' ')));
  const themeTokens = game.themes
    .filter((t) => !GENERIC_TAG_SLUGS.has(t.toLowerCase().replace(/[^a-z0-9]+/g, '-')))
    .flatMap((t) => tokenize(t));
  const moodTokens = game.moods
    .filter((m) => !GENERIC_TAG_SLUGS.has(m.toLowerCase().replace(/[^a-z0-9]+/g, '-')))
    .flatMap((m) => tokenize(m));
  const secondaryTokens = tokenize(game.secondaryTag);
  const proseTokens = tokenize([game.logline, ...game.synopsis].join(' '));

  return [
    // Real RAWG genres carry strong structural signal
    ...realGenreTokens,
    ...realGenreTokens,
    ...realGenreTokens,
    ...realGenreTokens,
    ...cleanTagTokens,
    ...cleanTagTokens,
    ...cleanTagTokens,
    ...themeTokens,
    ...themeTokens,
    ...moodTokens,
    ...secondaryTokens,
    ...secondaryTokens,
    ...proseTokens,
  ];
}

export interface TfIdfModel {
  vectors: Map<string, Map<string, number>>;
  norms: Map<string, number>;
  idf: Map<string, number>;
  gamesById: Map<string, Game>;
}

export function buildTfIdfModel(games: Game[]): TfIdfModel {
  const docCount = games.length;
  const docFreq = new Map<string, number>();
  const rawTf = new Map<string, Map<string, number>>();
  const gamesById = new Map<string, Game>();

  for (const game of games) {
    gamesById.set(game.id, game);
    const tokens = buildWeightedTokens(game);
    const tf = new Map<string, number>();
    const uniqueInDoc = new Set<string>();

    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
      uniqueInDoc.add(token);
    }

    for (const term of uniqueInDoc) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }

    rawTf.set(game.id, tf);
  }

  const idf = new Map<string, number>();
  for (const [term, df] of docFreq.entries()) {
    idf.set(term, Math.log((docCount + 1) / (df + 1)) + 1);
  }

  const vectors = new Map<string, Map<string, number>>();
  const norms = new Map<string, number>();

  for (const game of games) {
    const tf = rawTf.get(game.id)!;
    const vec = new Map<string, number>();
    let sumSq = 0;

    for (const [term, count] of tf.entries()) {
      const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1);
      vec.set(term, weight);
      sumSq += weight * weight;
    }

    vectors.set(game.id, vec);
    norms.set(game.id, Math.sqrt(sumSq));
  }

  return { vectors, norms, idf, gamesById };
}

export function cosineSimilarity(
  vecA: Map<string, number>,
  normA: number,
  vecB: Map<string, number>,
  normB: number
): { score: number; topTerms: Array<{ term: string; contribution: number }> } {
  if (normA === 0 || normB === 0) return { score: 0, topTerms: [] };

  let dot = 0;
  const contributions: Array<{ term: string; contribution: number }> = [];

  for (const [term, weightA] of vecA.entries()) {
    const weightB = vecB.get(term);
    if (weightB !== undefined) {
      const c = weightA * weightB;
      dot += c;
      contributions.push({ term, contribution: c });
    }
  }

  contributions.sort((a, b) => b.contribution - a.contribution);
  return {
    score: dot / (normA * normB),
    topTerms: contributions.slice(0, 6),
  };
}

function dimensionCosine(
  a?: DimensionVector,
  b?: DimensionVector
): { score: number; topDimensions: ExperienceDimension[]; magA: number; magB: number } {
  if (!a || !b) return { score: 0, topDimensions: [], magA: 0, magB: 0 };

  let dot = 0;
  let normA = 0;
  let normB = 0;
  const contrib: Array<{ key: ExperienceDimension; value: number }> = [];

  for (const key of DIMENSION_KEYS) {
    const va = a[key] ?? 0;
    const vb = b[key] ?? 0;
    const prod = va * vb;
    dot += prod;
    normA += va * va;
    normB += vb * vb;
    if (va >= 0.6 && vb >= 0.6) {
      contrib.push({ key, value: prod });
    }
  }

  const magA = Math.sqrt(normA);
  const magB = Math.sqrt(normB);
  const denom = magA * magB;
  contrib.sort((x, y) => y.value - x.value);

  return {
    score: denom > 0 ? dot / denom : 0,
    topDimensions: contrib.slice(0, 3).map((c) => c.key),
    magA,
    magB,
  };
}

function jaccard(a: string[], b: string[]): { score: number; shared: string[] } {
  if (a.length === 0 || b.length === 0) return { score: 0, shared: [] };
  const setA = new Set(a);
  const setB = new Set(b);
  const shared: string[] = [];
  for (const item of setA) {
    if (setB.has(item)) shared.push(item);
  }
  const unionSize = setA.size + setB.size - shared.length;
  return {
    score: unionSize > 0 ? shared.length / unionSize : 0,
    shared,
  };
}

function intersectCaseInsensitive(a: string[], b: string[]): string[] {
  const setB = new Set(b.map((x) => x.toLowerCase()));
  return a.filter((x) => setB.has(x.toLowerCase()));
}

function formatList(items: string[], max = 3): string {
  const sliced = items.slice(0, max);
  if (sliced.length === 0) return '';
  if (sliced.length === 1) return sliced[0];
  if (sliced.length === 2) return `${sliced[0]} and ${sliced[1]}`;
  return `${sliced.slice(0, -1).join(', ')}, and ${sliced[sliced.length - 1]}`;
}

export interface SimilarityBreakdown {
  gameId: string;
  targetId: string;
  score: number; // hybrid score [0, 1]
  tfidfScore: number;
  dimensionScore: number;
  sharedDimensions: ExperienceDimension[];
  sharedGenres: string[];
  sharedThemes: string[];
  sharedTags: string[];
  sharedMoods: string[];
  sharedTerms: string[];
  reasonSummary: string;
}

export function explainPairSimilarity(
  model: TfIdfModel,
  sourceId: string,
  targetId: string
): SimilarityBreakdown {
  const source = model.gamesById.get(sourceId);
  const target = model.gamesById.get(targetId);

  if (!source || !target) {
    return {
      gameId: sourceId,
      targetId,
      score: 0,
      tfidfScore: 0,
      dimensionScore: 0,
      sharedDimensions: [],
      sharedGenres: [],
      sharedThemes: [],
      sharedTags: [],
      sharedMoods: [],
      sharedTerms: [],
      reasonSummary: 'No overlapping metadata found.',
    };
  }

  const vecA = model.vectors.get(sourceId)!;
  const vecB = model.vectors.get(targetId)!;
  const normA = model.norms.get(sourceId)!;
  const normB = model.norms.get(targetId)!;

  const { score: tfidfScore, topTerms } = cosineSimilarity(vecA, normA, vecB, normB);
  const {
    score: dimensionScore,
    topDimensions,
    magA,
  } = dimensionCosine(source.dimensions, target.dimensions);

  const sourceGenreSlugs = getEffectiveGenreSlugs(source);
  const targetGenreSlugs = getEffectiveGenreSlugs(target);
  const genreMatch = jaccard(sourceGenreSlugs, targetGenreSlugs);

  const sourceTagSlugs = getEffectiveTagSlugs(source);
  const targetTagSlugs = getEffectiveTagSlugs(target);
  const tagMatch = jaccard(sourceTagSlugs, targetTagSlugs);

  const rawGenreTagScore = Math.min(1, genreMatch.score * 0.65 + tagMatch.score * 0.55);

  const hasSpecializedSeed = sourceGenreSlugs.some((slug) =>
    SPECIALIZED_GENRE_SLUGS.has(slug)
  );
  const isNarrativeHeavySeed = magA >= 0.9;
  const hasDims = Boolean(source.dimensions && target.dimensions);

  let score: number;
  if (!hasDims) {
    score = rawGenreTagScore * 0.55 + tfidfScore * 0.45;
  } else if (hasSpecializedSeed && !isNarrativeHeavySeed) {
    // Non-narrative genre-driven games (Racing, Sports, Fighting, Platformer, Puzzle, Card…)
    // anchor heavily on real RAWG genre & gameplay tag overlap.
    score = rawGenreTagScore * 0.52 + tfidfScore * 0.34 + dimensionScore * 0.14;
  } else {
    // Narrative / RPG / Open-World / Combat games blend all three signals smoothly
    score = dimensionScore * 0.42 + tfidfScore * 0.28 + rawGenreTagScore * 0.3;
  }

  // Prevent specialized genres (e.g. Racing, Sports, Fighting) from drifting into
  // completely unrelated genres sharing only generic tags like "Open World".
  const sharesSpecializedGenre = sourceGenreSlugs.some(
    (g) => SPECIALIZED_GENRE_SLUGS.has(g) && targetGenreSlugs.includes(g)
  );
  if (hasSpecializedSeed && !sharesSpecializedGenre && tagMatch.shared.length < 2) {
    score *= 0.35;
  }

  // Convert matched slugs to human-readable labels
  const sourceNameBySlug = new Map<string, string>();
  const rawSlugs = getEffectiveGenreSlugs(source);
  const rawNames = getEffectiveGenreNames(source);
  rawSlugs.forEach((slug, i) => {
    sourceNameBySlug.set(slug, rawNames[i] ?? prettifySlug(slug));
  });

  const sharedGenres = genreMatch.shared.map(
    (slug) => sourceNameBySlug.get(slug) ?? prettifySlug(slug)
  );
  const sharedTags = tagMatch.shared.slice(0, 5).map(prettifySlug);
  const sharedThemes = intersectCaseInsensitive(source.themes, target.themes).filter(
    (t) => !GENERIC_TAG_SLUGS.has(t.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  );
  const sharedMoods = intersectCaseInsensitive(source.moods, target.moods).filter(
    (m) => !GENERIC_TAG_SLUGS.has(m.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  );
  const sharedTerms = topTerms.map((t) => t.term);

  const dimLabels = topDimensions.map((d) => DIMENSION_LABELS[d]);

  let reasonSummary: string;
  if (hasSpecializedSeed && !isNarrativeHeavySeed && sharedGenres.length > 0) {
    const bits = [...sharedGenres.slice(0, 2), ...sharedTags.slice(0, 2)];
    reasonSummary = `Shares ${formatList(Array.from(new Set(bits)), 3)}.`;
  } else if (dimLabels.length >= 2) {
    reasonSummary = `Shares strong ${formatList(dimLabels, 3)}.`;
  } else if (sharedGenres.length > 0 && sharedTags.length > 0) {
    reasonSummary = `Connects on ${sharedGenres[0]} and ${formatList(sharedTags, 2)}.`;
  } else if (dimLabels.length === 1 && sharedTags.length > 0) {
    reasonSummary = `Connects on ${dimLabels[0]} and ${formatList(sharedTags, 2)}.`;
  } else if (sharedTags.length > 0) {
    reasonSummary = `Linked by ${formatList(sharedTags, 3)}.`;
  } else if (sharedGenres.length > 0) {
    reasonSummary = `Same genre register (${formatList(sharedGenres, 2)}).`;
  } else if (sharedThemes.length > 0) {
    reasonSummary = `Shares ${formatList(sharedThemes, 3)}.`;
  } else if (sharedTerms.length > 0) {
    reasonSummary = `Descriptive overlap: ${formatList(sharedTerms, 3)}.`;
  } else {
    reasonSummary = 'Light thematic overlap across metadata.';
  }

  return {
    gameId: sourceId,
    targetId,
    score: Math.min(1, score),
    tfidfScore,
    dimensionScore,
    sharedDimensions: topDimensions,
    sharedGenres,
    sharedThemes,
    sharedTags,
    sharedMoods,
    sharedTerms,
    reasonSummary,
  };
}

export function getSimilarGames(
  model: TfIdfModel,
  gameId: string,
  limit = 4
): Array<{ game: Game; breakdown: SimilarityBreakdown }> {
  const results: Array<{ game: Game; breakdown: SimilarityBreakdown }> = [];

  for (const [candidateId, candidate] of model.gamesById.entries()) {
    if (candidateId === gameId || candidate.isUpcoming) continue;
    const breakdown = explainPairSimilarity(model, gameId, candidateId);
    results.push({ game: candidate, breakdown });
  }

  return results
    .sort((a, b) => b.breakdown.score - a.breakdown.score)
    .slice(0, limit);
}

export interface MultiSeedRecommendation {
  game: Game;
  averageScore: number;
  connectedSeeds: Array<{ seed: Game; breakdown: SimilarityBreakdown }>;
  bridgeBonus: boolean;
  sharedDimensions: ExperienceDimension[];
  sharedThemes: string[];
  sharedMoods: string[];
  sharedTags: string[];
  explanation: string;
}

function getShelfWeight(entry?: UserGameEntry): number {
  if (!entry) return 1.0;

  let w = 1.0;
  if (entry.status === 'playing_completed') w = 1.25;
  else if (entry.status === 'completed') w = 1.2;
  else if (entry.status === 'playing') w = 1.1;
  else if (entry.status === 'played') w = 0.9;
  else w = 0.65;

  if (entry.isFavourite) w *= 1.4;

  if (entry.personalRating !== null) {
    if (entry.personalRating >= 8) w *= 1.25;
    else if (entry.personalRating <= 4) w *= 0.2;
  }

  return w;
}

/**
 * Recommends candidate games connecting one or more selected seed titles.
 * Supports weighted Personal Shelf signals (favourites, personal ratings, status),
 * rewards genuine cross-seed bridges, and preserves specialized genre matches
 * (e.g. Racing, Sports, Fighting, Platformer) cleanly alongside narrative titles.
 */
export function getRecommendationsForSeeds(
  model: TfIdfModel,
  seedIds: string[],
  options?: {
    excludeIds?: Set<string>;
    limit?: number;
    entries?: Record<string, UserGameEntry>;
  }
): MultiSeedRecommendation[] {
  const validSeeds = seedIds.filter((id) => model.gamesById.has(id));
  if (validSeeds.length === 0) return [];

  const exclude = options?.excludeIds ?? new Set<string>(validSeeds);
  const candidates: MultiSeedRecommendation[] = [];

  for (const [candidateId, candidate] of model.gamesById.entries()) {
    if (
      validSeeds.includes(candidateId) ||
      exclude.has(candidateId) ||
      candidate.isUpcoming
    ) {
      continue;
    }

    const connectedSeeds = validSeeds
      .map((seedId) => ({
        seed: model.gamesById.get(seedId)!,
        breakdown: explainPairSimilarity(model, seedId, candidateId),
        weight: getShelfWeight(options?.entries?.[seedId]),
      }))
      .sort((a, b) => b.breakdown.score * b.weight - a.breakdown.score * a.weight);

    const totalWeight = connectedSeeds.reduce((acc, s) => acc + s.weight, 0);
    const weightedAvg =
      totalWeight > 0
        ? connectedSeeds.reduce((acc, s) => acc + s.breakdown.score * s.weight, 0) /
          totalWeight
        : 0;

    const meaningfulLinks = connectedSeeds.filter((s) => s.breakdown.score >= 0.34);
    const uniqueDims = Array.from(
      new Set(connectedSeeds.flatMap((c) => c.breakdown.sharedDimensions))
    );
    const uniqueGenres = Array.from(
      new Set(connectedSeeds.flatMap((c) => c.breakdown.sharedGenres))
    );
    const uniqueThemes = Array.from(
      new Set(connectedSeeds.flatMap((c) => c.breakdown.sharedThemes))
    );
    const uniqueMoods = Array.from(
      new Set(connectedSeeds.flatMap((c) => c.breakdown.sharedMoods))
    );
    const uniqueTags = Array.from(
      new Set(connectedSeeds.flatMap((c) => c.breakdown.sharedTags))
    );

    const topSeed = connectedSeeds[0];
    const dimText = formatList(uniqueDims.map((d) => DIMENSION_LABELS[d]), 3);
    const genreTagText = formatList(
      Array.from(new Set([...uniqueGenres.slice(0, 2), ...uniqueTags.slice(0, 2)])),
      3
    );
    const bridgeBonus = validSeeds.length > 1 && meaningfulLinks.length >= 2;

    let explanation: string;
    if (bridgeBonus && dimText) {
      explanation = `Bridges ${connectedSeeds.slice(0, 2).map((c) => c.seed.title).join(' & ')} via ${dimText}.`;
    } else if (bridgeBonus && genreTagText) {
      explanation = `Bridges ${connectedSeeds.slice(0, 2).map((c) => c.seed.title).join(' & ')} via ${genreTagText}.`;
    } else if (topSeed && dimText) {
      explanation = `Matches ${topSeed.seed.title}: ${dimText}.`;
    } else if (topSeed && topSeed.breakdown.reasonSummary) {
      explanation = `Matches ${topSeed.seed.title}: ${topSeed.breakdown.reasonSummary}`;
    } else {
      explanation = 'Connected via shared metadata.';
    }

    candidates.push({
      game: candidate,
      averageScore: weightedAvg,
      connectedSeeds: connectedSeeds.map(({ seed, breakdown }) => ({
        seed,
        breakdown,
      })),
      bridgeBonus,
      sharedDimensions: uniqueDims,
      sharedThemes: uniqueThemes,
      sharedMoods: uniqueMoods,
      sharedTags: uniqueTags,
      explanation,
    });
  }

  return candidates
    .sort((a, b) => {
      if (a.bridgeBonus !== b.bridgeBonus) return a.bridgeBonus ? -1 : 1;
      return b.averageScore - a.averageScore;
    })
    .slice(0, options?.limit ?? 8);
}
