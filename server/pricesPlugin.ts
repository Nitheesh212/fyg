import type { Plugin } from 'vite';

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

export interface LiveDealRecord {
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

const PRICE_TTL_MS = 30 * 60 * 1000; // 30 min TTL respects rate limits cleanly
const LIVE_DEALS_TTL_MS = 20 * 60 * 1000; // 20 min cache for global live deal feed
const ID_MAP_TTL_MS = 24 * 60 * 60 * 1000; // 24h title -> appid/uuid map
const USER_AGENT = 'FYG-FindYourGame/0.1 (local-dev)';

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
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
};

const STORE_JUNK_RE =
  /\b(soundtrack|ost|artbook|demo|dlc|season pass|expansion|bundle|starter pack|upgrade)\b/i;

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

const EDITION_SUFFIX_RE =
  /\s+(?:game of the year edition|definitive edition|directors cut|director s cut|anniversary edition|complete edition|ultimate edition|standard edition|special edition|premium online edition|premium edition|deluxe edition|gold edition|pc edition|goty edition|goty|remastered|enhanced|legacy|hd|edition)$/i;

function canonicalTitleKey(s: string, stripEdition = false): string {
  const base = normalizeTitle(s);
  if (!base) return '';
  let key = base
    .split(' ')
    .map((tok) => ROMAN_TO_ARABIC[tok] ?? tok)
    .join(' ');
  if (stripEdition) {
    // Strip known trailing storefront edition/release labels iteratively
    // (never strips sequel subtitles like "Vice City", "American Nightmare", etc.)
    let prev = '';
    while (key !== prev) {
      prev = key;
      key = key.replace(EDITION_SUFFIX_RE, '').trim();
    }
  }
  return key;
}

/**
 * Title matcher returning rank (2 = exact canonical match, 1 = same base game
 * with a known edition/release suffix like "Enhanced" or "Legacy", 0 = reject).
 * Guarantees missing/unreleased games (e.g. GTA VI) NEVER match other titles (e.g. Vice City).
 */
function matchStoreTitleRank(requested: string, candidate: string): 0 | 1 | 2 {
  if (!requested || !candidate) return 0;
  if (!STORE_JUNK_RE.test(requested) && STORE_JUNK_RE.test(candidate)) {
    return 0;
  }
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

/**
 * Server-side Vite proxy combining:
 *   - IsThereAnyDeal API v3 (optional ITAD_API_KEY in .env.local)
 *   - Steam Storefront (no key needed) for genuine India INR (cc=in) regional prices
 *   - CheapShark API (no key needed) for US USD multi-store prices & historical lows
 *
 * Strictly never mixes currencies, never invents prices, and never exposes API keys.
 */
export function pricesProxyPlugin(getItadKey: () => string): Plugin {
  const priceCache = new Map<string, CacheEntry<{ offers: NormalizedOffer[]; sources: string[]; updatedAt: string }>>();
  const liveDealsCache = new Map<string, CacheEntry<{ deals: LiveDealRecord[]; updatedAt: string }>>();
  const steamIdCache = new Map<string, CacheEntry<number | null>>();
  const itadUuidCache = new Map<string, CacheEntry<string | null>>();

  const readBody = (req: NodeJS.ReadableStream): Promise<string> =>
    new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk.toString();
      });
      req.on('end', () => resolve(body));
      req.on('error', reject);
    });

  const sendJson = (
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
    status: number,
    payload: unknown
  ) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(payload));
  };

  async function resolveSteamAppId(title: string): Promise<number | null> {
    const key = normalizeTitle(title);
    const cached = steamIdCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.data;

    try {
      // Clean Roman numerals / year suffixes to improve Steam search hit rate
      const cleanTerm = title.replace(/\(\d{4}\)/g, '').trim();
      const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(cleanTerm)}&l=english&cc=in`;
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        items?: Array<{ id: number; name: string; type?: string }>;
      };
      const items = json.items ?? [];
      if (items.length === 0) {
        steamIdCache.set(key, { data: null, expiresAt: Date.now() + ID_MAP_TTL_MS });
        return null;
      }

      // Strict match ONLY (allows known storefront suffixes like "Enhanced" / "Legacy" / "Complete Edition"
      // while NEVER falling back to a different sequel/spin-off like GTA VI -> Vice City)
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

  async function fetchSteamOffer(
    title: string,
    country: 'IN' | 'US'
  ): Promise<NormalizedOffer | null> {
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
        {
          success: boolean;
          data?: {
            price_overview?: {
              currency: string;
              initial: number;
              final: number;
              discount_percent: number;
            };
          };
        }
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
      const searchUrl = `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(cleanTerm)}&limit=5`;
      const searchRes = await fetch(searchUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!searchRes.ok) return [];

      const candidates = (await searchRes.json()) as Array<{
        gameID: string;
        external: string;
        steamAppID?: string | null;
      }>;
      if (!candidates || candidates.length === 0) return [];

      // Strict match ONLY (allows known edition suffixes like "Enhanced" / "Legacy", never wrong sequels)
      const ranked = candidates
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
        deals?: Array<{
          storeID: string;
          dealID: string;
          price: string;
          retailPrice: string;
          savings: string;
        }>;
      };

      const lowMinor = detail.cheapestPriceEver
        ? Math.round(parseFloat(detail.cheapestPriceEver.price) * 100)
        : undefined;
      const lowDate = detail.cheapestPriceEver?.date
        ? new Date(detail.cheapestPriceEver.date * 1000).toISOString().slice(0, 10)
        : undefined;

      const deals = detail.deals ?? [];
      const seenStores = new Set<string>();
      const offers: NormalizedOffer[] = [];

      for (const d of deals) {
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
          isHistoricalLow:
            lowMinor !== undefined && currentMinor <= lowMinor + 1 && disc > 0,
          lastUpdated: todayIso(),
          // MUST preserve CheapShark redirect link per CheapShark terms!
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

  async function fetchItadOffers(
    title: string,
    country: 'IN' | 'US',
    apiKey: string
  ): Promise<NormalizedOffer[]> {
    const key = normalizeTitle(title);
    const expectedCurrency = country === 'IN' ? 'INR' : 'USD';

    try {
      let uuid: string | null = null;
      const cachedUuid = itadUuidCache.get(key);
      if (cachedUuid && cachedUuid.expiresAt > Date.now()) {
        uuid = cachedUuid.data;
      } else {
        const lookupUrl = `https://api.isthereanydeal.com/games/lookup/v1?title=${encodeURIComponent(title.replace(/\(\d{4}\)/g, '').trim())}&key=${encodeURIComponent(apiKey)}`;
        const lookupRes = await fetch(lookupUrl, { headers: { 'User-Agent': USER_AGENT } });
        if (!lookupRes.ok) return [];
        const lookupJson = (await lookupRes.json()) as {
          found?: boolean;
          game?: { id: string };
        };
        uuid = lookupJson.found && lookupJson.game?.id ? lookupJson.game.id : null;
        itadUuidCache.set(key, { data: uuid, expiresAt: Date.now() + ID_MAP_TTL_MS });
      }

      if (!uuid) return [];

      const pricesUrl = `https://api.isthereanydeal.com/games/prices/v3?country=${country}&key=${encodeURIComponent(apiKey)}`;
      const pricesRes = await fetch(pricesUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': USER_AGENT,
        },
        body: JSON.stringify([uuid]),
      });
      if (!pricesRes.ok) return [];

      const payload = (await pricesRes.json()) as Array<{
        id: string;
        historyLow?: {
          all?: { amountInt: number; currency: string };
        };
        deals?: Array<{
          shop: { id: number; name: string };
          price: { amountInt: number; currency: string };
          regular: { amountInt: number; currency: string };
          cut: number;
          url: string;
          timestamp?: string;
        }>;
      }>;

      const gameEntry = payload?.[0];
      if (!gameEntry?.deals?.length) return [];

      const lowObj = gameEntry.historyLow?.all;
      const validLow =
        lowObj && lowObj.currency === expectedCurrency ? lowObj.amountInt : undefined;

      const offers: NormalizedOffer[] = [];
      for (const d of gameEntry.deals) {
        // Strict currency check: never present USD as INR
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
          isHistoricalLow:
            validLow !== undefined && d.price.amountInt <= validLow && d.cut > 0,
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

  async function resolveOffersForGame(
    title: string,
    country: 'IN' | 'US',
    itadKey: string
  ): Promise<{ offers: NormalizedOffer[]; sources: string[]; updatedAt: string }> {
    const cacheKey = `${country}:${normalizeTitle(title)}`;
    const cached = priceCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const sources: string[] = [];
    let combined: NormalizedOffer[] = [];

    // 1. IsThereAnyDeal when ITAD_API_KEY is configured
    if (itadKey) {
      const itadOffers = await fetchItadOffers(title, country, itadKey);
      if (itadOffers.length > 0) {
        combined.push(...itadOffers);
        sources.push('itad');
      }
    }

    // 2. Steam Storefront (zero-key genuine regional INR or USD)
    const hasSteam = combined.some((o) => o.storeSlug === 'steam');
    if (!hasSteam) {
      const steamOffer = await fetchSteamOffer(title, country);
      if (steamOffer) {
        combined.push(steamOffer);
        sources.push('steam');
      }
    }

    // 3. CheapShark for US/USD multi-store deals & verified USD historical lows
    if (country === 'US' && combined.length < 3) {
      const csOffers = await fetchCheapSharkOffersUs(title);
      if (csOffers.length > 0) {
        const existingStores = new Set(combined.map((o) => o.storeName.toLowerCase()));
        for (const o of csOffers) {
          if (!existingStores.has(o.storeName.toLowerCase())) {
            combined.push(o);
            existingStores.add(o.storeName.toLowerCase());
          } else {
            // Attach CheapShark historical low metadata onto matching Steam US offer
            const match = combined.find(
              (c) => c.storeName.toLowerCase() === o.storeName.toLowerCase()
            );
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

    const result = {
      offers: combined,
      sources,
      updatedAt: todayIso(),
    };

    if (combined.length > 0) {
      priceCache.set(cacheKey, { data: result, expiresAt: Date.now() + PRICE_TTL_MS });
    }

    return result;
  }

  /**
   * Fetches a broad, real-time feed of live store discounts across the whole
   * storefront (so deep 75%-95% off titles like Alan Wake surface automatically).
   *
   * - US/USD: combines CheapShark deepest discounts + Metacritic 80+ + Steam specials.
   * - IN/INR: takes live Steam special appIDs discovered from Steam featured
   *   specials + CheapShark's deepest Steam sales, then verifies genuine Steam
   *   India INR pricing directly from `store.steampowered.com/api/appdetails?cc=in`.
   *   Strictly NEVER converts USD prices into INR.
   */
  async function fetchLiveDealsFeed(
    country: 'IN' | 'US'
  ): Promise<{ deals: LiveDealRecord[]; updatedAt: string }> {
    const cached = liveDealsCache.get(country);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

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
      fetchCs(
        'https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&sortBy=Savings&pageSize=60&metacritic=65'
      ),
      fetchCs(
        'https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&sortBy=Metacritic&pageSize=60&metacritic=85'
      ),
      fetchCs(
        'https://www.cheapshark.com/api/1.0/deals?onSale=1&sortBy=Deal%20Rating&pageSize=40&metacritic=70'
      ),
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
        const cover = steamAppId
          ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
          : d.thumb || '';

        byTitle.set(key, {
          id: `live-us-${d.gameID}-${d.storeID}`,
          title: d.title,
          steamAppId,
          metacriticScore: !Number.isNaN(mc) && mc > 0 ? mc : null,
          steamRatingPercent: !Number.isNaN(sr) && sr > 0 ? sr : null,
          cover,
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

      const deals = Array.from(byTitle.values()).sort(
        (a, b) => b.offer.discountPercent - a.offer.discountPercent
      );
      const payload = { deals, updatedAt: today };
      if (deals.length > 0) {
        liveDealsCache.set(country, {
          data: payload,
          expiresAt: Date.now() + LIVE_DEALS_TTL_MS,
        });
      }
      return payload;
    }

    // Country === 'IN': discover real Steam specials + deepest Steam appIDs,
    // then fetch genuine INR prices directly from Steam Storefront (cc=in).
    const metaByAppId = new Map<
      string,
      { title: string; metacritic: number | null; steamRating: number | null }
    >();

    for (const d of [...deepCs, ...ratedCs]) {
      if (!d.steamAppID) continue;
      if (!metaByAppId.has(d.steamAppID)) {
        const mc = d.metacriticScore ? parseInt(d.metacriticScore, 10) : NaN;
        const sr = d.steamRatingPercent ? parseInt(d.steamRatingPercent, 10) : NaN;
        metaByAppId.set(d.steamAppID, {
          title: d.title,
          metacritic: !Number.isNaN(mc) && mc > 0 ? mc : null,
          steamRating: !Number.isNaN(sr) && sr > 0 ? sr : null,
        });
      }
    }

    const steamDealsByAppId = new Map<string, LiveDealRecord>();

    // 1. Pull Steam India featured specials directly (instant INR!)
    try {
      const featRes = await fetch(
        'https://store.steampowered.com/api/featuredcategories?cc=in&l=english',
        { headers: { 'User-Agent': USER_AGENT } }
      );
      if (featRes.ok) {
        const featJson = (await featRes.json()) as {
          specials?: {
            items?: Array<{
              id: number;
              name: string;
              discount_percent: number;
              original_price: number;
              final_price: number;
              currency: string;
              header_image?: string;
            }>;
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
            cover:
              item.header_image ||
              `https://cdn.cloudflare.steamstatic.com/steam/apps/${idStr}/header.jpg`,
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

    // 2. Verify genuine INR pricing for the deepest / highest-rated Steam appIDs
    const appIdsToFetch = Array.from(metaByAppId.keys())
      .filter((id) => !steamDealsByAppId.has(id))
      .slice(0, 60);

    const chunkSize = 25;
    for (let i = 0; i < appIdsToFetch.length; i += chunkSize) {
      const chunk = appIdsToFetch.slice(i, i + chunkSize);
      try {
        const res = await fetch(
          `https://store.steampowered.com/api/appdetails?appids=${chunk.join(',')}&cc=in&l=english&filters=price_overview`,
          { headers: { 'User-Agent': USER_AGENT } }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as Record<
          string,
          {
            success: boolean;
            data?: {
              price_overview?: {
                currency: string;
                initial: number;
                final: number;
                discount_percent: number;
              };
            };
          }
        >;
        for (const idStr of chunk) {
          const overview = json[idStr]?.data?.price_overview;
          if (!overview || overview.currency !== 'INR' || overview.discount_percent <= 0) {
            continue;
          }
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
        // Ignore transient Steam chunk errors
      }
    }

    // Deduplicate by title
    const byTitle = new Map<string, LiveDealRecord>();
    for (const deal of steamDealsByAppId.values()) {
      const key = normalizeTitle(deal.title);
      const prev = byTitle.get(key);
      if (!prev || deal.offer.discountPercent > prev.offer.discountPercent) {
        byTitle.set(key, deal);
      }
    }

    const deals = Array.from(byTitle.values()).sort(
      (a, b) => b.offer.discountPercent - a.offer.discountPercent
    );
    const payload = { deals, updatedAt: today };
    if (deals.length > 0) {
      liveDealsCache.set(country, {
        data: payload,
        expiresAt: Date.now() + LIVE_DEALS_TTL_MS,
      });
    }
    return payload;
  }

  return {
    name: 'fyg-prices-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        if (!rawUrl.startsWith('/api/prices/')) {
          next();
          return;
        }

        const itadKey = getItadKey().trim();
        const parsed = new URL(rawUrl, 'http://localhost');
        const path = parsed.pathname;

        if (path === '/api/prices/status') {
          sendJson(res, 200, {
            itadConfigured: Boolean(itadKey),
            steamInrEnabled: true,
            cheapSharkUsdEnabled: true,
          });
          return;
        }

        if (path === '/api/prices/live-deals') {
          const country = parsed.searchParams.get('country') === 'US' ? 'US' : 'IN';
          const result = await fetchLiveDealsFeed(country);
          sendJson(res, 200, { country, ...result });
          return;
        }

        if (path === '/api/prices/game') {
          const title = (parsed.searchParams.get('title') ?? '').trim();
          const country = parsed.searchParams.get('country') === 'US' ? 'US' : 'IN';
          if (!title) {
            sendJson(res, 400, { error: 'Missing title query parameter' });
            return;
          }
          const result = await resolveOffersForGame(title, country, itadKey);
          sendJson(res, 200, { title, country, ...result });
          return;
        }

        if (path === '/api/prices/batch' && req.method === 'POST') {
          try {
            const rawBody = await readBody(req);
            const body = JSON.parse(rawBody) as {
              games?: Array<{ id: string; title: string }>;
              country?: 'IN' | 'US';
            };
            const country = body.country === 'US' ? 'US' : 'IN';
            const list = (body.games ?? []).slice(0, 20);
            const results: Record<string, NormalizedOffer[]> = {};

            // Gentle concurrency cap of 4 to respect Steam/CheapShark limits
            const concurrency = 4;
            for (let i = 0; i < list.length; i += concurrency) {
              const slice = list.slice(i, i + concurrency);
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

        sendJson(res, 404, { error: 'Unknown prices proxy route' });
      });
    },
  };
}
