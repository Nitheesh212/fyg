export type GameGenre =
  | 'Action'
  | 'Adventure'
  | 'RPG'
  | 'Shooter'
  | 'Strategy'
  | 'Simulation'
  | 'Puzzle'
  | 'Horror'
  | 'Sci-Fi'
  | 'Indie';

export type ShelfStatus =
  | 'playing'
  | 'played'
  | 'completed'
  | 'want_to_play'
  | 'playing_completed'
  | 'favourite';

export type PrimaryShelfStatus = Exclude<ShelfStatus, 'playing_completed' | 'favourite'>;

export function hasShelfStatus(
  status: ShelfStatus | undefined,
  target: PrimaryShelfStatus
): boolean {
  if (!status) return false;
  if (target === 'playing') return status === 'playing' || status === 'playing_completed';
  if (target === 'completed') return status === 'completed' || status === 'playing_completed';
  return status === target;
}

/**
 * Allows `playing` and `completed` to be toggled together (`playing_completed`).
 * Switching to `want_to_play` clears active/completed statuses, and clicking
 * any other status while on `want_to_play` switches immediately in one click.
 */
export function computeNextShelfStatus(
  current: ShelfStatus | undefined,
  clicked: PrimaryShelfStatus
): ShelfStatus {
  if (clicked === 'want_to_play') {
    return 'want_to_play';
  }
  if (clicked === 'played') {
    return 'played';
  }
  if (clicked === 'playing') {
    if (current === 'playing_completed') return 'completed';
    if (current === 'completed') return 'playing_completed';
    return 'playing';
  }
  // clicked === 'completed'
  if (current === 'playing_completed') return 'playing';
  if (current === 'playing') return 'playing_completed';
  return 'completed';
}

export type RatingSourceId = 'critic' | 'player' | 'community';

export interface GameRatingSource {
  id: RatingSourceId;
  sourceName: string;
  score: number;
  scale: number;
  label?: string;
  reviewCount: number;
  methodologyNote: string;
}

export type RegionCode = 'IN' | 'US';
export type CurrencyCode = 'INR' | 'USD';

export interface StoreOffer {
  id: string;
  storeSlug: string;
  storeName: string;
  countryCode: RegionCode;
  currencyCode: CurrencyCode;
  currentPriceMinor: number;
  originalPriceMinor: number;
  discountPercent: number;
  historicalLowMinor?: number;
  historicalLowDate?: string;
  isHistoricalLow?: boolean;
  lastUpdated: string;
  storeUrl: string;
  provider?: 'steam' | 'cheapshark' | 'itad' | 'sample';
  isSampleData?: boolean;
}

export type ExperienceDimension =
  | 'narrativeDepth'
  | 'characterDevelopment'
  | 'emotionalStorytelling'
  | 'openWorldExploration'
  | 'worldBuilding'
  | 'playerChoice'
  | 'combatIntensity'
  | 'atmospherePacing';

export type DimensionVector = Record<ExperienceDimension, number>;

export type CollectionId =
  | 'stories-that-stay'
  | 'worlds-worth-exploring'
  | 'choices-matter'
  | 'adrenaline'
  | 'critically-acclaimed'
  | 'hidden-masterpieces'
  | 'trending-now'
  | 'most-anticipated';

export interface EditorialCollectionMeta {
  id: CollectionId;
  index: string;
  title: string;
  subtitle: string;
  description: string;
  signalLabel: string;
  signalType: 'verified_rawg' | 'rawg_adds' | 'editorial_hybrid' | 'upcoming_rawg';
}

export interface Game {
  id: string;
  catalogNumber: string;
  title: string;
  studio: string;
  publisher: string;
  year: number;
  releaseMonth: string;
  releaseDateIso: string;
  genre: GameGenre; // primary genre (UI bucket)
  genres?: GameGenre[]; // full multi-genre membership across major UI genres
  rawgGenreSlugs?: string[]; // preserved verbatim RAWG genre slugs (e.g. racing, sports, fighting, platformer)
  rawgGenreNames?: string[]; // preserved verbatim RAWG genre names (e.g. Racing, Sports, Fighting, Platformer)
  rawgTagSlugs?: string[]; // filtered English gameplay/subgenre tag slugs for accurate dynamic matching
  secondaryTag: string;
  tags: string[];
  themes: string[];
  platforms: string[]; // NEVER rendered over cover artwork
  playtimeHours: string;
  mainStoryHours?: string;
  completionistHours?: string;
  rating: number;
  metacriticScore?: number | null;
  communityRating?: number;
  ratingsCount?: number;
  addedCount?: number;
  isUpcoming?: boolean;
  tba?: boolean;
  ratings: GameRatingSource[];
  logline: string;
  synopsis: string[];
  editorialNote: string;
  moods: string[];
  accentHex: string;
  cover: string;
  featured: boolean;
  trending?: boolean;
  recentlyReleased?: boolean;
  hiddenGem?: boolean;
  hiddenGemNote?: string;
  curatedCollectionId?: 'after-midnight' | 'quiet-architecture' | 'solitary-frontiers';
  curatedCollectionIds?: CollectionId[];
  dimensions?: DimensionVector;
  dimensionOrigin?: 'rawg' | 'editorial_hybrid' | 'sample';
  director: string;
  composer: string;
  offers: StoreOffer[];
  screenshots?: string[];
  rawgSlug?: string;
  source?: 'sample' | 'rawg';
}

export interface CuratedCollection {
  id: 'after-midnight' | 'quiet-architecture' | 'solitary-frontiers';
  index: string;
  title: string;
  subtitle: string;
  description: string;
}

export interface UserGameEntry {
  gameId: string;
  status: ShelfStatus;
  isFavourite: boolean;
  personalRating: number | null;
  personalNote: string;
  addedAt: string;
  updatedAt: string;
}

export interface CustomCollection {
  id: string;
  title: string;
  description: string;
  gameIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LibraryState {
  entries: Record<string, UserGameEntry>;
  customCollections: CustomCollection[];
  seedGameIds: string[];
  onboardingDismissed: boolean;
  region: RegionCode;
}

export const SHELF_STATUS_META: Record<
  ShelfStatus,
  { label: string; shortLabel: string; description: string }
> = {
  playing: {
    label: 'Currently Playing',
    shortLabel: 'Playing',
    description: 'Active evenings in progress',
  },
  want_to_play: {
    label: 'Want to Play',
    shortLabel: 'Want to Play',
    description: 'Queued on the shelf',
  },
  played: {
    label: 'Played',
    shortLabel: 'Played',
    description: 'Spent meaningful time here',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    description: 'Seen through to the credits',
  },
  playing_completed: {
    label: 'Playing · Completed',
    shortLabel: 'Playing · Done',
    description: 'Completed and actively replaying',
  },
  favourite: {
    label: 'Favourite Only',
    shortLabel: 'Favourite',
    description: 'Marked as a favourite without a play status',
  },
};

export const DIMENSION_LABELS: Record<ExperienceDimension, string> = {
  narrativeDepth: 'narrative depth',
  characterDevelopment: 'character development',
  emotionalStorytelling: 'emotional storytelling',
  openWorldExploration: 'open-world exploration',
  worldBuilding: 'world-building',
  playerChoice: 'meaningful player choice',
  combatIntensity: 'combat intensity',
  atmospherePacing: 'atmosphere & pacing',
};
