import { RegionCode, StoreOffer } from '../types/game';

export interface GamePricesResponse {
  title: string;
  country: RegionCode;
  offers: StoreOffer[];
  sources: string[];
  updatedAt: string;
}

export interface BatchPricesResponse {
  country: RegionCode;
  itadConfigured: boolean;
  results: Record<string, StoreOffer[]>;
  updatedAt: string;
}

export interface LiveDealRecord {
  id: string;
  title: string;
  steamAppId?: string | null;
  metacriticScore: number | null;
  steamRatingPercent: number | null;
  cover: string;
  offer: StoreOffer;
}

export interface LiveDealsFeedResponse {
  country: RegionCode;
  deals: LiveDealRecord[];
  updatedAt: string;
}

const sessionOfferCache = new Map<string, { expiresAt: number; data: GamePricesResponse }>();
const sessionLiveDealsCache = new Map<
  string,
  { expiresAt: number; data: LiveDealsFeedResponse }
>();
const SESSION_TTL_MS = 15 * 60 * 1000;

export async function fetchLiveDealsFeed(
  country: RegionCode
): Promise<LiveDealsFeedResponse | null> {
  const cached = sessionLiveDealsCache.get(country);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  try {
    const res = await fetch(`/api/prices/live-deals?country=${country}`);
    if (!res.ok) return null;
    const data = (await res.json()) as LiveDealsFeedResponse;
    if (Array.isArray(data.deals) && data.deals.length > 0) {
      sessionLiveDealsCache.set(country, {
        expiresAt: Date.now() + SESSION_TTL_MS,
        data,
      });
    }
    return data;
  } catch {
    return null;
  }
}

export async function fetchGameLivePrices(
  title: string,
  country: RegionCode
): Promise<GamePricesResponse | null> {
  const key = `${country}:${title.toLowerCase().trim()}`;
  const cached = sessionOfferCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const res = await fetch(
      `/api/prices/game?title=${encodeURIComponent(title)}&country=${country}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GamePricesResponse;
    if (data.offers.length > 0) {
      sessionOfferCache.set(key, { expiresAt: Date.now() + SESSION_TTL_MS, data });
    }
    return data;
  } catch {
    return null;
  }
}

export async function fetchBatchLivePrices(
  games: Array<{ id: string; title: string }>,
  country: RegionCode
): Promise<BatchPricesResponse | null> {
  try {
    const res = await fetch('/api/prices/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ games, country }),
    });
    if (!res.ok) return null;
    return (await res.json()) as BatchPricesResponse;
  } catch {
    return null;
  }
}
