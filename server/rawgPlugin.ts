import type { Plugin } from 'vite';

interface CacheEntry {
  expiresAt: number;
  status: number;
  body: string;
}

const RAWG_BASE = 'https://api.rawg.io/api';
const LIST_TTL_MS = 20 * 60 * 1000; // 20 min list cache protects quota
const DETAIL_TTL_MS = 60 * 60 * 1000; // 60 min detail cache
const MAX_CACHE_ENTRIES = 260; // Bounded LRU prevents unbounded memory growth

/**
 * Hardened server-side Vite proxy for RAWG API.
 * Features:
 *   - Strict server-side key isolation (never bundled or logged)
 *   - Bounded LRU cache with TTL
 *   - In-flight request coalescing (prevents duplicate parallel upstream hits)
 *   - Stale-if-error fallback (keeps cached data alive during 429/network outages)
 */
export function rawgProxyPlugin(getApiKey: () => string): Plugin {
  const cache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<{ status: number; body: string }>>();

  const touchLru = (key: string, entry: CacheEntry) => {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, entry);
    if (cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
  };

  const sendJson = (
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
    status: number,
    payload: string
  ) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(payload);
  };

  return {
    name: 'fyg-rawg-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        if (!rawUrl.startsWith('/api/rawg/')) {
          next();
          return;
        }

        const apiKey = getApiKey().trim();
        const parsed = new URL(rawUrl, 'http://localhost');
        const path = parsed.pathname;

        if (path === '/api/rawg/status') {
          sendJson(
            res,
            200,
            JSON.stringify({
              configured: Boolean(apiKey),
              source: apiKey ? 'rawg' : 'sample',
              cacheEntries: cache.size,
            })
          );
          return;
        }

        if (!apiKey) {
          sendJson(
            res,
            503,
            JSON.stringify({
              error: 'RAWG_API_KEY is not configured in .env.local',
              configured: false,
            })
          );
          return;
        }

        // Whitelist strictly safe read-only RAWG routes
        let upstreamPath: string | null = null;
        let ttl = LIST_TTL_MS;

        if (path === '/api/rawg/games') {
          upstreamPath = '/games';
          ttl = LIST_TTL_MS;
        } else {
          const screenshotsMatch = path.match(/^\/api\/rawg\/games\/([a-zA-Z0-9_-]+)\/screenshots$/);
          const detailMatch = path.match(/^\/api\/rawg\/games\/([a-zA-Z0-9_-]+)$/);
          if (screenshotsMatch) {
            upstreamPath = `/games/${encodeURIComponent(screenshotsMatch[1])}/screenshots`;
            ttl = DETAIL_TTL_MS;
          } else if (detailMatch) {
            upstreamPath = `/games/${encodeURIComponent(detailMatch[1])}`;
            ttl = DETAIL_TTL_MS;
          }
        }

        if (!upstreamPath) {
          sendJson(res, 404, JSON.stringify({ error: 'Unknown RAWG proxy route' }));
          return;
        }

        // Canonical sorted query params maximize cache hit rate
        const upstreamParams = new URLSearchParams(parsed.searchParams);
        upstreamParams.delete('key');
        upstreamParams.sort();
        const cacheKey = `${upstreamPath}?${upstreamParams.toString()}`;

        const cached = cache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          touchLru(cacheKey, cached);
          res.setHeader('X-FYG-Cache', 'HIT');
          sendJson(res, cached.status, cached.body);
          return;
        }

        // Coalesce identical concurrent upstream calls
        let pending = inFlight.get(cacheKey);
        if (!pending) {
          const fetchParams = new URLSearchParams(upstreamParams);
          fetchParams.set('key', apiKey);
          const upstreamUrl = `${RAWG_BASE}${upstreamPath}?${fetchParams.toString()}`;

          pending = (async () => {
            const upstreamRes = await fetch(upstreamUrl, {
              headers: {
                Accept: 'application/json',
                'User-Agent': 'FYG-FindYourGame/0.2 (local-dev)',
              },
            });
            const body = await upstreamRes.text();
            if (upstreamRes.ok) {
              touchLru(cacheKey, {
                expiresAt: Date.now() + ttl,
                status: upstreamRes.status,
                body,
              });
            }
            return { status: upstreamRes.status, body };
          })();

          inFlight.set(cacheKey, pending);
        }

        try {
          const result = await pending;
          // Stale-if-error fallback on rate limit or upstream outage
          if (result.status >= 429 && cached) {
            res.setHeader('X-FYG-Cache', 'STALE');
            sendJson(res, cached.status, cached.body);
            return;
          }
          res.setHeader('X-FYG-Cache', 'MISS');
          sendJson(res, result.status, result.body);
        } catch (err) {
          if (cached) {
            res.setHeader('X-FYG-Cache', 'STALE');
            sendJson(res, cached.status, cached.body);
            return;
          }
          const message = err instanceof Error ? err.message : 'Upstream RAWG request failed';
          sendJson(res, 502, JSON.stringify({ error: message }));
        } finally {
          inFlight.delete(cacheKey);
        }
      });
    },
  };
}
