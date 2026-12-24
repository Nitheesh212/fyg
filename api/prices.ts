import type { IncomingMessage, ServerResponse } from 'node:http';

interface NormalizedOffer {
  id: string;
  storeSlug: string;
  storeName: string;
  countryCode: 'IN' | 'US';
  currencyCode: 'INR' | 'USD';
  currentPriceMinor: number;
  originalPriceMinor: number;
  discountPercent: number;
  historicalLowMinor?: number;
  historicalLowDate?: string;
  isHistoricalLow?: boolean;
  lastUpdated: string;
  storeUrl: string;
  provider: 'steam' | 'cheapshark' | 'itad';
  isSampleData: false;
}

interface LiveDealRecord {
  id: string;
  title: string;
  steamAppId?: string | null;
  metacriticScore: number | null;
  steamRatingPercent: number | null;
  cover: string;
  offer: NormalizedOffer;
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const PRICE_TTL_MS = 30 * 60 * 1000;
const LIVE_DEALS_TTL_MS = 20 * 60 * 1000;
const ID_MAP_TTL_MS = 24 * 60 * 60 * 1000;
const USER_AGENT = 'FYG-FindYourGame/1.0';

const CHEAPSHARK_STORES = new Map<string, string>([
  ['1', 'Steam'],
  ['2', 'GamersGate'],
  ['3', 'GreenManGaming'],
  ['7', 'GOG'],
  ['8', 'Origin'],
  ['11', 'Humble Store'],
  ['13', 'Uplay'],
  ['15', 'Fanatical'],
  ['21', 'WinGameStore'],
  ['23', 'GameBillet'],
  ['24', 'Voidu'],
  ['25', 'Epic Games Store'],
  ['27', 'Gamesplanet'],
  ['28', 'Gamesload'],
  ['29', '2Game'],
  ['30', 'IndieGala'],
  ['31', 'Blizzard Shop'],
  ['33', 'DLGamer'],
  ['34', 'Noctre'],
  ['35', 'DreamGame'],
]);

const ROMAN_TO_ARABIC: Record<string, string> = {
  i: '1', ii: '2', iii: '3', iv: '4', v: '5',
  vi: '6', vii: '7', viii: '8', ix: '9', x: '10',
};

const STORE_JUNK_RE =
  /\b(soundtrack|ost|artbook|demo|dlc|season pass|expansion|bundle|starter pack|upgrade)\b/i;

const EDITION_SUFFIX_RE =
  /\s+(?:game of the year edition|definitive edition|directors cut|director s cut|anniversary edition|complete edition|ultimate edition|standard edition|special edition|premium online edition|premium edition|deluxe edition|gold edition|pc edition|goty edition|goty|remastered|enhanced|legacy|hd|edition)$/i;

const priceCache = new Map<string, CacheEntry<{ offers: NormalizedOffer[]; sources: string[]; updatedAt: string }>>();
const liveDealsCache = new Map<string, CacheEntry<{ deals: LiveDealRecord[]; updatedAt: string }>>();
const steamIdCache = new Map<string, CacheEntry<number | null>>();
const itadUuidCache = new Map<string, CacheEntry<string | null>>();

function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[®™©]/g, '')
    .replace(/\(\d{4}\)/g, '')
    .replace(/['’]/g, '')
    .replace(/[:\-_/.&,!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalTitleKey(s: string, stripEdition = false): string {
  const base = normalizeTitle(s);
  if (!base) return '';
  let key = base
    .split(' ')
    .map((tok) => ROMAN_TO_ARABIC[tok] ?? tok)
    .join(' ');
  if (stripEdition) {
    let prev = '';
    while (key !== prev) {
      prev = key;
      key = key.replace(EDITION_SUFFIX_RE, '').trim();
    }
  }
  return key;
}

function matchStoreTitleRank(requested: string, candidate: string): 0 | 1 | 2 {
  if (!requested || !candidate) return 0;
  if (!STORE_JUNK_RE.test(requested) && STORE_JUNK_RE.test(candidate)) return 0;
  const reqExact = canonicalTitleKey(requested, false);
  const candExact = canonicalTitleKey(candidate, false);
  if (!reqExact || !candExact) return 0;
  if (reqExact === candExact) return 2;
  const reqBase = canonicalTitleKey(requested, true);
  const candBase = canonicalTitleKey(candidate, true);
  if (reqBase && candBase && reqBase === candBase) return 1;
  return 0;
}

function slugifyStore(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('steam')) return 'steam';
  if (n.includes('gog')) return 'gog';
  if (n.includes('epic')) return 'epic';
  if (n.includes('itch')) return 'itch';
  return n.replace(/[^a-z0-9]+/g, '-');
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  cacheControl = 'no-store'
) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.length > 0) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

async function resolveSteamAppId(title: string): Promise<number | null> {
  const key = normalizeTitle(title);
  const cached = steamIdCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  try {
    const cleanTerm = title.replace(/\(\d{4}\)/g, '').trim();
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(cleanTerm)}&l=english&cc=in`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return null;
    const json = (await res.json()) as { items?: Array<{ id: number; name: string }> };
    const items = json.items ?? [];
    const ranked = items
      .map((item) => ({ item, rank: matchStoreTitleRank(title, item.name) }))
      .filter((x) => x.rank > 0)
      .sort((a, b) => b.rank - a.rank);
    const appId = ranked[0]?.item.id ?? null;
    steamIdCache.set(key, { data: appId, expiresAt: Date.now() + ID_MAP_TTL_MS });
    return appId;
  } catch {
    return null;
  }
}

async function fetchSteamOffer(title: string, country: 'IN' | 'US'): Promise<NormalizedOffer | null> {
  const appId = await resolveSteamAppId(title);
  if (!appId) return null;
  const cc = country === 'IN' ? 'in' : 'us';
  const expectedCurrency = country === 'IN' ? 'INR' : 'USD';
  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=${cc}&l=english&filters=price_overview`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) return null;
    const json = (await res.json()) as Record<
      string,
      { success: boolean; data?: { price_overview?: { currency: string; initial: number; final: number; discount_percent: number } } }
    >;
    const overview = json[String(appId)]?.data?.price_overview;
    if (!overview || overview.currency !== expectedCurrency) return null;
    return {
      id: `steam-${appId}-${country}`,
      storeSlug: 'steam',
      storeName: 'Steam',
      countryCode: country,
      currencyCode: expectedCurrency,
      currentPriceMinor: overview.final,
      originalPriceMinor: overview.initial,
      discountPercent: overview.discount_percent,
      lastUpdated: todayIso(),
      storeUrl: `https://store.steampowered.com/app/${appId}/`,
      provider: 'steam',
      isSampleData: false,
    };
  } catch {
    return null;
  }
}

async function fetchCheapSharkOffersUs(title: string): Promise<NormalizedOffer[]> {
  try {
    const cleanTerm = title.replace(/\(\d{4}\)/g, '').trim();
    const searchRes = await fetch(
      `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(cleanTerm)}&limit=5`,
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (!searchRes.ok) return [];
    const candidates = (await searchRes.json()) as Array<{ gameID: string; external: string }>;
    const ranked = (candidates ?? [])
      .map((c) => ({ c, rank: matchStoreTitleRank(title, c.external) }))
      .filter((x) => x.rank > 0)
      .sort((a, b) => b.rank - a.rank);
    const chosen = ranked[0]?.c;
    if (!chosen?.gameID) return [];

    const detailRes = await fetch(
      `https://www.cheapshark.com/api/1.0/games?id=${encodeURIComponent(chosen.gameID)}`,
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (!detailRes.ok) return [];
    const detail = (await detailRes.json()) as {
      cheapestPriceEver?: { price: string; date: number };
      deals?: Array<{ storeID: string; dealID: string; price: string; retailPrice: string; savings: string }>;
    };
    const lowMinor = detail.cheapestPriceEver
      ? Math.round(parseFloat(detail.cheapestPriceEver.price) * 100)
      : undefined;
    const lowDate = detail.cheapestPriceEver?.date
      ? new Date(detail.cheapestPriceEver.date * 1000).toISOString().slice(0, 10)
      : undefined;

    const seenStores = new Set<string>();
    const offers: NormalizedOffer[] = [];
    for (const d of detail.deals ?? []) {
      const storeName = CHEAPSHARK_STORES.get(d.storeID);
      if (!storeName || seenStores.has(storeName)) continue;
      seenStores.add(storeName);
      const currentMinor = Math.round(parseFloat(d.price) * 100);
      const origMinor = Math.round(parseFloat(d.retailPrice) * 100);
      const disc = Math.round(parseFloat(d.savings));
      if (Number.isNaN(currentMinor) || Number.isNaN(origMinor)) continue;
      offers.push({
        id: `cs-${d.storeID}-${chosen.gameID}`,
        storeSlug: slugifyStore(storeName),
        storeName,
        countryCode: 'US',
        currencyCode: 'USD',
        currentPriceMinor: currentMinor,
        originalPriceMinor: origMinor,
        discountPercent: Math.max(0, disc),
        historicalLowMinor: lowMinor,
        historicalLowDate: lowDate,
        isHistoricalLow: lowMinor !== undefined && currentMinor <= lowMinor + 1 && disc > 0,
        lastUpdated: todayIso(),
        storeUrl: `https://www.cheapshark.com/redirect?dealID=${d.dealID}`,
        provider: 'cheapshark',
        isSampleData: false,
      });
    }
    return offers.sort((a, b) => a.currentPriceMinor - b.currentPriceMinor).slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchItadOffers(title: string, country: 'IN' | 'US', apiKey: string): Promise<NormalizedOffer[]> {
  const key = normalizeTitle(title);
  const expectedCurrency = country === 'IN' ? 'INR' : 'USD';
  try {
    let uuid: string | null = null;
    const cachedUuid = itadUuidCache.get(key);
    if (cachedUuid && cachedUuid.expiresAt > Date.now()) {
      uuid = cachedUuid.data;
    } else {
      const lookupRes = await fetch(
        `https://api.isthereanydeal.com/games/lookup/v1?title=${encodeURIComponent(title.replace(/\(\d{4}\)/g, '').trim())}&key=${encodeURIComponent(apiKey)}`,
        { headers: { 'User-Agent': USER_AGENT } }
      );
      if (!lookupRes.ok) return [];
      const lookupJson = (await lookupRes.json()) as { found?: boolean; game?: { id: string } };
      uuid = lookupJson.found && lookupJson.game?.id ? lookupJson.game.id : null;
      itadUuidCache.set(key, { data: uuid, expiresAt: Date.now() + ID_MAP_TTL_MS });
    }
    if (!uuid) return [];

    const pricesRes = await fetch(
      `https://api.isthereanydeal.com/games/prices/v3?country=${country}&key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify([uuid]),
      }
    );
    if (!pricesRes.ok) return [];
    const payload = (await pricesRes.json()) as Array<{
      historyLow?: { all?: { amountInt: number; currency: string } };
      deals?: Array<{
        shop: { id: number; name: string };
        price: { amountInt: number; currency: string };
        regular: { amountInt: number; currency: string };
        cut: number;
        url: string;
        timestamp?: string;
      }>;
    }>;
    const entry = payload?.[0];
    if (!entry?.deals?.length) return [];
    const lowObj = entry.historyLow?.all;
    const validLow = lowObj && lowObj.currency === expectedCurrency ? lowObj.amountInt : undefined;

    const offers: NormalizedOffer[] = [];
    for (const d of entry.deals) {
      if (d.price.currency !== expectedCurrency) continue;
      offers.push({
        id: `itad-${d.shop.id}-${uuid}-${country}`,
        storeSlug: slugifyStore(d.shop.name),
        storeName: d.shop.name,
        countryCode: country,
        currencyCode: expectedCurrency,
        currentPriceMinor: d.price.amountInt,
        originalPriceMinor: d.regular.amountInt,
        discountPercent: d.cut,
        historicalLowMinor: validLow,
        isHistoricalLow: validLow !== undefined && d.price.amountInt <= validLow && d.cut > 0,
        lastUpdated: d.timestamp ? d.timestamp.slice(0, 10) : todayIso(),
        storeUrl: d.url,
        provider: 'itad',
        isSampleData: false,
      });
    }
    return offers.sort((a, b) => a.currentPriceMinor - b.currentPriceMinor).slice(0, 6);
  } catch {
    return [];
  }
}

async function resolveOffersForGame(title: string, country: 'IN' | 'US', itadKey: string) {
  const cacheKey = `${country}:${normalizeTitle(title)}`;
  const cached = priceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const sources: string[] = [];
  let combined: NormalizedOffer[] = [];

  if (itadKey) {
    const itadOffers = await fetchItadOffers(title, country, itadKey);
    if (itadOffers.length > 0) {
      combined.push(...itadOffers);
      sources.push('itad');
    }
  }

  if (!combined.some((o) => o.storeSlug === 'steam')) {
    const steamOffer = await fetchSteamOffer(title, country);
    if (steamOffer) {
      combined.push(steamOffer);
      sources.push('steam');
    }
  }

  if (country === 'US' && combined.length < 3) {
    const csOffers = await fetchCheapSharkOffersUs(title);
    if (csOffers.length > 0) {
      const existingStores = new Set(combined.map((o) => o.storeName.toLowerCase()));
      for (const o of csOffers) {
        if (!existingStores.has(o.storeName.toLowerCase())) {
          combined.push(o);
          existingStores.add(o.storeName.toLowerCase());
        } else {
          const match = combined.find((c) => c.storeName.toLowerCase() === o.storeName.toLowerCase());
          if (match && match.historicalLowMinor === undefined && o.historicalLowMinor !== undefined) {
            match.historicalLowMinor = o.historicalLowMinor;
            match.historicalLowDate = o.historicalLowDate;
            match.isHistoricalLow =
              match.currentPriceMinor <= o.historicalLowMinor + 1 && match.discountPercent > 0;
          }
        }
      }
      sources.push('cheapshark');
    }
  }

  combined = combined.sort((a, b) => a.currentPriceMinor - b.currentPriceMinor);
  const result = { offers: combined, sources, updatedAt: todayIso() };
  if (combined.length > 0) {
    priceCache.set(cacheKey, { data: result, expiresAt: Date.now() + PRICE_TTL_MS });
  }
  return result;
}

async function fetchLiveDealsFeed(country: 'IN' | 'US') {
  const cached = liveDealsCache.get(country);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  interface CsDealItem {
    title: string;
    dealID: string;
    storeID: string;
    gameID: string;
    salePrice: string;
    normalPrice: string;
    savings: string;
    metacriticScore?: string;
    steamRatingPercent?: string;
    steamAppID?: string | null;
    thumb?: string;
  }

  const fetchCs = async (url: string): Promise<CsDealItem[]> => {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) return [];
      const json = (await res.json()) as CsDealItem[];
      return Array.isArray(json) ? json : [];
    } catch {
      return [];
    }
  };

  const [deepCs, ratedCs, popularCs] = await Promise.all([
    fetchCs('https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&sortBy=Savings&pageSize=60&metacritic=65'),
    fetchCs('https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&sortBy=Metacritic&pageSize=60&metacritic=85'),
    fetchCs('https://www.cheapshark.com/api/1.0/deals?onSale=1&sortBy=Deal%20Rating&pageSize=40&metacritic=70'),
  ]);

  const today = todayIso();

  if (country === 'US') {
    const byTitle = new Map<string, LiveDealRecord>();
    for (const d of [...deepCs, ...ratedCs, ...popularCs]) {
      const storeName = CHEAPSHARK_STORES.get(d.storeID);
      if (!storeName) continue;
      const disc = Math.round(parseFloat(d.savings));
      const currentMinor = Math.round(parseFloat(d.salePrice) * 100);
      const origMinor = Math.round(parseFloat(d.normalPrice) * 100);
      if (Number.isNaN(disc) || disc <= 0 || Number.isNaN(currentMinor)) continue;
      const key = normalizeTitle(d.title);
      const existing = byTitle.get(key);
      if (existing && existing.offer.currentPriceMinor <= currentMinor) continue;
      const mc = d.metacriticScore ? parseInt(d.metacriticScore, 10) : NaN;
      const sr = d.steamRatingPercent ? parseInt(d.steamRatingPercent, 10) : NaN;
      const steamAppId = d.steamAppID || null;
      byTitle.set(key, {
        id: `live-us-${d.gameID}-${d.storeID}`,
        title: d.title,
        steamAppId,
        metacriticScore: !Number.isNaN(mc) && mc > 0 ? mc : null,
        steamRatingPercent: !Number.isNaN(sr) && sr > 0 ? sr : null,
        cover: steamAppId
          ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
          : d.thumb || '',
        offer: {
          id: `cs-live-${d.storeID}-${d.gameID}`,
          storeSlug: slugifyStore(storeName),
          storeName,
          countryCode: 'US',
          currencyCode: 'USD',
          currentPriceMinor: currentMinor,
          originalPriceMinor: origMinor,
          discountPercent: disc,
          lastUpdated: today,
          storeUrl: `https://www.cheapshark.com/redirect?dealID=${d.dealID}`,
          provider: 'cheapshark',
          isSampleData: false,
        },
      });
    }
    const deals = Array.from(byTitle.values()).sort((a, b) => b.offer.discountPercent - a.offer.discountPercent);
    const payload = { deals, updatedAt: today };
    if (deals.length > 0) liveDealsCache.set(country, { data: payload, expiresAt: Date.now() + LIVE_DEALS_TTL_MS });
    return payload;
  }

  const metaByAppId = new Map<string, { title: string; metacritic: number | null; steamRating: number | null }>();
  for (const d of [...deepCs, ...ratedCs]) {
    if (!d.steamAppID || metaByAppId.has(d.steamAppID)) continue;
    const mc = d.metacriticScore ? parseInt(d.metacriticScore, 10) : NaN;
    const sr = d.steamRatingPercent ? parseInt(d.steamRatingPercent, 10) : NaN;
    metaByAppId.set(d.steamAppID, {
      title: d.title,
      metacritic: !Number.isNaN(mc) && mc > 0 ? mc : null,
      steamRating: !Number.isNaN(sr) && sr > 0 ? sr : null,
    });
  }

  const steamDealsByAppId = new Map<string, LiveDealRecord>();
  try {
    const featRes = await fetch(
      'https://store.steampowered.com/api/featuredcategories?cc=in&l=english',
      { headers: { 'User-Agent': USER_AGENT } }
    );
    if (featRes.ok) {
      const featJson = (await featRes.json()) as {
        specials?: {
          items?: Array<{ id: number; name: string; discount_percent: number; original_price: number; final_price: number; currency: string; header_image?: string }>;
        };
      };
      for (const item of featJson.specials?.items ?? []) {
        if (item.currency !== 'INR' || item.discount_percent <= 0) continue;
        const idStr = String(item.id);
        const meta = metaByAppId.get(idStr);
        steamDealsByAppId.set(idStr, {
          id: `live-in-${idStr}`,
          title: item.name,
          steamAppId: idStr,
          metacriticScore: meta?.metacritic ?? null,
          steamRatingPercent: meta?.steamRating ?? null,
          cover: item.header_image || `https://cdn.cloudflare.steamstatic.com/steam/apps/${idStr}/header.jpg`,
          offer: {
            id: `steam-live-${idStr}-IN`,
            storeSlug: 'steam',
            storeName: 'Steam',
            countryCode: 'IN',
            currencyCode: 'INR',
            currentPriceMinor: item.final_price,
            originalPriceMinor: item.original_price,
            discountPercent: item.discount_percent,
            lastUpdated: today,
            storeUrl: `https://store.steampowered.com/app/${idStr}/`,
            provider: 'steam',
            isSampleData: false,
          },
        });
      }
    }
  } catch {
    // Continue with batch Steam appdetails lookup
  }

  const appIdsToFetch = Array.from(metaByAppId.keys())
    .filter((id) => !steamDealsByAppId.has(id))
    .slice(0, 60);

  for (let i = 0; i < appIdsToFetch.length; i += 25) {
    const chunk = appIdsToFetch.slice(i, i + 25);
    try {
      const res = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${chunk.join(',')}&cc=in&l=english&filters=price_overview`,
        { headers: { 'User-Agent': USER_AGENT } }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as Record<
        string,
        { success: boolean; data?: { price_overview?: { currency: string; initial: number; final: number; discount_percent: number } } }
      >;
      for (const idStr of chunk) {
        const overview = json[idStr]?.data?.price_overview;
        if (!overview || overview.currency !== 'INR' || overview.discount_percent <= 0) continue;
        const meta = metaByAppId.get(idStr)!;
        steamDealsByAppId.set(idStr, {
          id: `live-in-${idStr}`,
          title: meta.title,
          steamAppId: idStr,
          metacriticScore: meta.metacritic,
          steamRatingPercent: meta.steamRating,
          cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${idStr}/header.jpg`,
          offer: {
            id: `steam-live-${idStr}-IN`,
            storeSlug: 'steam',
            storeName: 'Steam',
            countryCode: 'IN',
            currencyCode: 'INR',
            currentPriceMinor: overview.final,
            originalPriceMinor: overview.initial,
            discountPercent: overview.discount_percent,
            lastUpdated: today,
            storeUrl: `https://store.steampowered.com/app/${idStr}/`,
            provider: 'steam',
            isSampleData: false,
          },
        });
      }
    } catch {
      // Ignore transient chunk failures
    }
  }

  const byTitle = new Map<string, LiveDealRecord>();
  for (const deal of steamDealsByAppId.values()) {
    const key = normalizeTitle(deal.title);
    const prev = byTitle.get(key);
    if (!prev || deal.offer.discountPercent > prev.offer.discountPercent) {
      byTitle.set(key, deal);
    }
  }
  const deals = Array.from(byTitle.values()).sort((a, b) => b.offer.discountPercent - a.offer.discountPercent);
  const payload = { deals, updatedAt: today };
  if (deals.length > 0) liveDealsCache.set(country, { data: payload, expiresAt: Date.now() + LIVE_DEALS_TTL_MS });
  return payload;
}

/**
 * Vercel Serverless Function backing `/api/prices/*`.
 * Rewritten via vercel.json: `/api/prices/:path*` -> `/api/prices?__path=:path*`.
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  const itadKey = (process.env.ITAD_API_KEY ?? '').trim();
  const parsed = new URL(req.url ?? '/', 'http://localhost');
  const rawSubPath = (parsed.searchParams.get('__path') ?? '').replace(/^\/+|\/+$/g, '');
  parsed.searchParams.delete('__path');

  if (rawSubPath === 'status') {
    sendJson(
      res,
      200,
      { itadConfigured: Boolean(itadKey), steamInrEnabled: true, cheapSharkUsdEnabled: true },
      's-maxage=300'
    );
    return;
  }

  if (rawSubPath === 'live-deals') {
    const country = parsed.searchParams.get('country') === 'US' ? 'US' : 'IN';
    const result = await fetchLiveDealsFeed(country);
    sendJson(res, 200, { country, ...result }, 's-maxage=1200, stale-while-revalidate=3600');
    return;
  }

  if (rawSubPath === 'game') {
    const title = (parsed.searchParams.get('title') ?? '').trim();
    const country = parsed.searchParams.get('country') === 'US' ? 'US' : 'IN';
    if (!title) {
      sendJson(res, 400, { error: 'Missing title query parameter' });
      return;
    }
    const result = await resolveOffersForGame(title, country, itadKey);
    sendJson(res, 200, { title, country, ...result }, 's-maxage=1800, stale-while-revalidate=3600');
    return;
  }

  if (rawSubPath === 'batch' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const country = body.country === 'US' ? 'US' : 'IN';
      const list = (Array.isArray(body.games) ? body.games : []).slice(0, 20) as Array<{
        id: string;
        title: string;
      }>;
      const results: Record<string, NormalizedOffer[]> = {};

      for (let i = 0; i < list.length; i += 4) {
        const slice = list.slice(i, i + 4);
        const settled = await Promise.all(
          slice.map(async (g) => {
            const resData = await resolveOffersForGame(g.title, country, itadKey);
            return { id: g.id, offers: resData.offers };
          })
        );
        for (const item of settled) {
          results[item.id] = item.offers;
        }
      }

      sendJson(res, 200, {
        country,
        itadConfigured: Boolean(itadKey),
        results,
        updatedAt: todayIso(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Batch pricing failed';
      sendJson(res, 500, { error: message });
    }
    return;
  }

  sendJson(res, 404, { error: 'Unknown prices route' });
}
