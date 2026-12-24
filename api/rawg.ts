import type { IncomingMessage, ServerResponse } from 'node:http';

const RAWG_BASE = 'https://api.rawg.io/api';
const LIST_TTL_MS = 20 * 60 * 1000;
const DETAIL_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 260;

interface CacheEntry {
  expiresAt: number;
  status: number;
  body: string;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<{ status: number; body: string }>>();

function touchLru(key: string, entry: CacheEntry) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, entry);
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: string,
  cacheControl = 'no-store'
) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(body);
}

/**
 * Vercel Serverless Function backing `/api/rawg/*`.
 * Rewritten via vercel.json: `/api/rawg/:path*` -> `/api/rawg?__path=:path*`.
 * Keeps RAWG_API_KEY strictly server-side with CDN + in-memory caching.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const apiKey = (process.env.RAWG_API_KEY ?? '').trim();
  const parsed = new URL(req.url ?? '/', 'http://localhost');
  const rawSubPath = (parsed.searchParams.get('__path') ?? '').replace(/^\/+|\/+$/g, '');
  parsed.searchParams.delete('__path');

  if (rawSubPath === 'status') {
    sendJson(
      res,
      200,
      JSON.stringify({
        configured: Boolean(apiKey),
        source: apiKey ? 'rawg' : 'sample',
        cacheEntries: cache.size,
      }),
      's-maxage=60, stale-while-revalidate=300'
    );
    return;
  }

  if (!apiKey) {
    sendJson(
      res,
      503,
      JSON.stringify({
        error: 'RAWG_API_KEY is not configured in Vercel environment variables.',
        configured: false,
      })
    );
    return;
  }

  // Strictly whitelist read-only RAWG routes
  let upstreamPath: string | null = null;
  let ttl = LIST_TTL_MS;
  let cdnCache = 's-maxage=1200, stale-while-revalidate=3600';

  if (rawSubPath === 'games') {
    upstreamPath = '/games';
    ttl = LIST_TTL_MS;
    cdnCache = 's-maxage=1200, stale-while-revalidate=3600';
  } else {
    const screenshotsMatch = rawSubPath.match(/^games\/([a-zA-Z0-9_-]+)\/screenshots$/);
    const detailMatch = rawSubPath.match(/^games\/([a-zA-Z0-9_-]+)$/);
    if (screenshotsMatch) {
      upstreamPath = `/games/${encodeURIComponent(screenshotsMatch[1])}/screenshots`;
      ttl = DETAIL_TTL_MS;
      cdnCache = 's-maxage=3600, stale-while-revalidate=86400';
    } else if (detailMatch) {
      upstreamPath = `/games/${encodeURIComponent(detailMatch[1])}`;
      ttl = DETAIL_TTL_MS;
      cdnCache = 's-maxage=3600, stale-while-revalidate=86400';
    }
  }

  if (!upstreamPath) {
    sendJson(res, 404, JSON.stringify({ error: 'Unknown RAWG route' }));
    return;
  }

  const upstreamParams = new URLSearchParams(parsed.searchParams);
  upstreamParams.delete('key');
  upstreamParams.sort();
  const cacheKey = `${upstreamPath}?${upstreamParams.toString()}`;

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    touchLru(cacheKey, cached);
    res.setHeader('X-FYG-Cache', 'HIT');
    sendJson(res, cached.status, cached.body, cdnCache);
    return;
  }

  let pending = inFlight.get(cacheKey);
  if (!pending) {
    const fetchParams = new URLSearchParams(upstreamParams);
    fetchParams.set('key', apiKey);
    const upstreamUrl = `${RAWG_BASE}${upstreamPath}?${fetchParams.toString()}`;

    pending = (async () => {
      const upstreamRes = await fetch(upstreamUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'FYG-FindYourGame/1.0',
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
    if (result.status >= 429 && cached) {
      res.setHeader('X-FYG-Cache', 'STALE');
      sendJson(res, cached.status, cached.body, 's-maxage=60, stale-while-revalidate=600');
      return;
    }
    res.setHeader('X-FYG-Cache', 'MISS');
    sendJson(res, result.status, result.body, result.status >= 200 && result.status < 300 ? cdnCache : 'no-store');
  } catch (err) {
    if (cached) {
      res.setHeader('X-FYG-Cache', 'STALE');
      sendJson(res, cached.status, cached.body, 's-maxage=60, stale-while-revalidate=600');
      return;
    }
    const message = err instanceof Error ? err.message : 'Upstream RAWG request failed';
    sendJson(res, 502, JSON.stringify({ error: message }));
  } finally {
    inFlight.delete(cacheKey);
  }
}
