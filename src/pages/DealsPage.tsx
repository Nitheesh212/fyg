import { Bookmark, ExternalLink, Info, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { formatMoney, REGION_CONFIG } from '../lib/format';
import {
  fetchBatchLivePrices,
  fetchLiveDealsFeed,
  LiveDealRecord,
} from '../lib/pricesClient';
import { Game, RegionCode, StoreOffer } from '../types/game';

interface DealCardItem {
  key: string;
  title: string;
  cover: string;
  gameSlug?: string;
  metacriticScore: number | null;
  offer: StoreOffer;
}

interface WishlistPriceItem {
  game: Game;
  bestOffer: StoreOffer | null;
}

type DiscountFilter = 'all' | 'deep75' | 'deep50' | 'rated90';

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(\d{4}\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function DealsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { entries, region, setRegion } = useLibrary();
  const { games, getGameById, fetchGameDetail, source } = useCatalogue();

  const [liveDeals, setLiveDeals] = useState<LiveDealRecord[]>([]);
  const [wishlistPriceMap, setWishlistPriceMap] = useState<Record<string, StoreOffer[]>>({});
  const [hydratedWishlist, setHydratedWishlist] = useState<Record<string, Game>>({});
  const [loading, setLoading] = useState(false);
  const [loadingWishlist, setLoadingWishlist] = useState(false);
  const [discountFilter, setDiscountFilter] = useState<DiscountFilter>('all');

  // Map normalized catalogue titles so live deals open FYG detail pages when available
  const catalogueByTitle = useMemo(() => {
    const map = new Map<string, Game>();
    for (const g of games) {
      map.set(normTitle(g.title), g);
    }
    return map;
  }, [games]);

  // Wishlist / To-Play games from the user's account
  const wishlistSlugs = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.status === 'want_to_play')
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
        .map((e) => e.gameId),
    [entries]
  );

  // Hydrate any wishlisted slugs missing from the local catalogue cache
  useEffect(() => {
    if (source !== 'rawg' || wishlistSlugs.length === 0) return;
    let cancelled = false;
    for (const slug of wishlistSlugs) {
      if (!getGameById(slug) && !hydratedWishlist[slug]) {
        fetchGameDetail(slug).then((detail) => {
          if (!cancelled && detail) {
            setHydratedWishlist((prev) => ({ ...prev, [slug]: detail }));
          }
        });
      }
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishlistSlugs, source]);

  const wishlistGames = useMemo(
    () =>
      wishlistSlugs
        .map((id) => getGameById(id) ?? hydratedWishlist[id])
        .filter((g): g is Game => Boolean(g)),
    [getGameById, hydratedWishlist, wishlistSlugs]
  );

  // Fetch live full-store deals feed (deep 75-95% discounts + highly rated specials)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLiveDealsFeed(region)
      .then((res) => {
        if (!cancelled) {
          setLiveDeals(res?.deals ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [region]);

  // Fetch live regional prices specifically for the user's Wishlist / To-Play list
  const wishlistKey = useMemo(
    () =>
      wishlistGames
        .map((g) => g.id)
        .sort()
        .join('|'),
    [wishlistGames]
  );

  useEffect(() => {
    if (!wishlistKey) {
      setWishlistPriceMap({});
      setLoadingWishlist(false);
      return;
    }

    const targets = wishlistGames
      .slice(0, 20)
      .map((g) => ({ id: g.id, title: g.title }));

    let cancelled = false;
    setLoadingWishlist(true);
    fetchBatchLivePrices(targets, region)
      .then((res) => {
        if (!cancelled && res) {
          setWishlistPriceMap(res.results);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingWishlist(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishlistKey, region]);

  // Normalize live deals strictly for active region & currency
  const allDeals = useMemo<DealCardItem[]>(() => {
    const expectedCurrency = REGION_CONFIG[region].currency;
    const seen = new Set<string>();
    const out: DealCardItem[] = [];

    for (const d of liveDeals) {
      if (d.offer.countryCode !== region || d.offer.currencyCode !== expectedCurrency) {
        continue;
      }
      const key = normTitle(d.title);
      if (seen.has(key)) continue;
      seen.add(key);

      const catMatch = catalogueByTitle.get(key);
      out.push({
        key: d.id,
        title: d.title,
        cover: d.cover || catMatch?.cover || '',
        gameSlug: catMatch?.id,
        metacriticScore: d.metacriticScore ?? catMatch?.metacriticScore ?? null,
        offer: d.offer,
      });
    }

    return out;
  }, [catalogueByTitle, liveDeals, region]);

  // Dynamic, percentage-sorted & deduplicated sections (no arbitrary 6-game cap!)
  const { deepDiscounts, highlyRatedOnSale, filteredAll } = useMemo(() => {
    const byPct = [...allDeals].sort((a, b) => {
      if (b.offer.discountPercent !== a.offer.discountPercent) {
        return b.offer.discountPercent - a.offer.discountPercent;
      }
      return (b.metacriticScore ?? 0) - (a.metacriticScore ?? 0);
    });

    if (discountFilter === 'deep75') {
      return {
        deepDiscounts: byPct.filter((d) => d.offer.discountPercent >= 75),
        highlyRatedOnSale: [],
        filteredAll: [],
      };
    }
    if (discountFilter === 'deep50') {
      return {
        deepDiscounts: byPct.filter((d) => d.offer.discountPercent >= 50),
        highlyRatedOnSale: [],
        filteredAll: [],
      };
    }
    if (discountFilter === 'rated90') {
      return {
        deepDiscounts: [],
        highlyRatedOnSale: [...allDeals]
          .filter((d) => (d.metacriticScore ?? 0) >= 88)
          .sort((a, b) => (b.metacriticScore ?? 0) - (a.metacriticScore ?? 0)),
        filteredAll: [],
      };
    }

    const used = new Set<string>();
    const deep = byPct.filter((d) => d.offer.discountPercent >= 50);
    deep.forEach((d) => used.add(normTitle(d.title)));

    const rated = [...allDeals]
      .filter(
        (d) => (d.metacriticScore ?? 0) >= 85 && !used.has(normTitle(d.title))
      )
      .sort((a, b) => {
        if ((b.metacriticScore ?? 0) !== (a.metacriticScore ?? 0)) {
          return (b.metacriticScore ?? 0) - (a.metacriticScore ?? 0);
        }
        return b.offer.discountPercent - a.offer.discountPercent;
      });
    rated.forEach((d) => used.add(normTitle(d.title)));

    const rest = byPct.filter((d) => !used.has(normTitle(d.title)));

    return {
      deepDiscounts: deep,
      highlyRatedOnSale: rated,
      filteredAll: rest,
    };
  }, [allDeals, discountFilter]);

  const wishlistItems = useMemo<WishlistPriceItem[]>(() => {
    const expectedCurrency = REGION_CONFIG[region].currency;
    const items = wishlistGames.map((game) => {
      const sourceOffers = wishlistPriceMap[game.id] ?? game.offers ?? [];
      const matching = sourceOffers
        .filter(
          (o) => o.countryCode === region && o.currencyCode === expectedCurrency
        )
        .sort((a, b) => a.currentPriceMinor - b.currentPriceMinor);
      return {
        game,
        bestOffer: matching[0] ?? null,
      };
    });

    return items.sort((a, b) => {
      const aDisc = a.bestOffer?.discountPercent ?? -1;
      const bDisc = b.bestOffer?.discountPercent ?? -1;
      if ((aDisc > 0) !== (bDisc > 0)) return aDisc > 0 ? -1 : 1;
      if (aDisc !== bDisc) return bDisc - aDisc;
      return Boolean(b.bestOffer) ? 1 : Boolean(a.bestOffer) ? -1 : 0;
    });
  }, [region, wishlistGames, wishlistPriceMap]);

  const wishlistOnSaleCount = useMemo(
    () =>
      wishlistItems.filter(
        (item) => item.bestOffer && item.bestOffer.discountPercent > 0
      ).length,
    [wishlistItems]
  );

  const openDeal = (item: DealCardItem) => {
    if (item.gameSlug) {
      navigate(`/games/${item.gameSlug}`);
    } else {
      window.open(item.offer.storeUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const renderSection = (
    title: string,
    eyebrow: string,
    items: DealCardItem[],
    subtitle?: string
  ) => {
    if (items.length === 0) return null;
    return (
      <section className="border-t border-[#eae8e3]/[0.08] py-10 first:border-t-0 first:pt-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
              {eyebrow}
            </p>
            <h2 className="mt-1 font-serif text-[clamp(1.65rem,2.6vw,2.2rem)] leading-tight text-[#eae8e3]">
              {title}
            </h2>
          </div>
          {subtitle && <p className="max-w-sm text-[12px] text-[#787672]">{subtitle}</p>}
        </div>

        {/* Denser editorial grid to surface far more deals cleanly */}
        <div className="mt-6 grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {items.map((item) => {
            const { offer } = item;
            return (
              <article key={`${title}-${item.key}`} className="group flex flex-col">
                <button
                  type="button"
                  onClick={() => openDeal(item)}
                  className="relative aspect-[460/215] w-full overflow-hidden bg-[#111114] text-left shadow-[0_12px_26px_-14px_rgba(0,0,0,0.92)] transition-transform duration-300 group-hover:-translate-y-0.5"
                >
                  {item.cover && (
                    <img
                      src={item.cover}
                      alt={item.title}
                      loading="lazy"
                      className={`h-full w-full transition-transform duration-500 group-hover:scale-[1.04] ${
                        item.cover.includes('steamstatic.com') ||
                        item.cover.includes('steampowered.com')
                          ? 'object-cover'
                          : 'bg-[#0b0b0e] object-contain p-1'
                      }`}
                    />
                  )}
                  <span className="absolute right-2 top-2 rounded bg-[#080809]/88 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-[#eae8e3] backdrop-blur-sm">
                    −{offer.discountPercent}%
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openDeal(item)}
                  className="mt-2 truncate text-left font-serif text-[17.5px] leading-tight text-[#eae8e3] transition-opacity group-hover:opacity-80"
                >
                  {item.title}
                </button>

                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <span className="font-mono text-[12px] tabular-nums text-[#eae8e3]">
                      {formatMoney(offer.currentPriceMinor, offer.currencyCode)}
                    </span>
                    {offer.originalPriceMinor > offer.currentPriceMinor && (
                      <span className="truncate font-mono text-[10px] tabular-nums text-[#6c6b68] line-through">
                        {formatMoney(offer.originalPriceMinor, offer.currencyCode)}
                      </span>
                    )}
                  </div>
                  <a
                    href={offer.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${item.title} on ${offer.storeName}`}
                    className="shrink-0 text-[#787672] transition-colors hover:text-[#eae8e3]"
                  >
                    <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                  </a>
                </div>

                <p className="mt-0.5 truncate font-mono text-[9.5px] text-[#6c6b68]">
                  {offer.storeName}
                  {item.metacriticScore ? ` · MC ${item.metacriticScore}` : ''}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <main className="min-h-screen pt-24 pb-28">
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Header */}
        <header className="flex flex-col justify-between gap-5 border-b border-[#eae8e3]/[0.08] pb-7 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              Deals &amp; Discounts · {REGION_CONFIG[region].label}
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.4rem,4.4vw,3.6rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              Live store discounts
            </h1>
            <p className="mt-2.5 max-w-xl text-[13px] leading-relaxed text-[#8e8d8a]">
              Ranked directly by live percentage off across the storefront with
              verified {REGION_CONFIG[region].currency} pricing—never converting
              foreign prices.
            </p>
          </div>

          <div
            className="flex shrink-0 items-center rounded-full border border-[#eae8e3]/[0.14] bg-[#101012] p-1"
            role="group"
            aria-label="Pricing region"
          >
            {(['IN', 'US'] as RegionCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setRegion(code)}
                className={`rounded-full px-4 py-1.5 font-mono text-[11px] transition-colors ${
                  region === code
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`}
              >
                {code === 'IN' ? 'India · INR' : 'US · USD'}
              </button>
            ))}
          </div>
        </header>

        {/* Discount filter strip + transparency note */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: 'All Deals' },
                { id: 'deep75', label: '75%+ Off' },
                { id: 'deep50', label: '50%+ Off' },
                { id: 'rated90', label: 'Metacritic 88+' },
              ] as Array<{ id: DiscountFilter; label: string }>
            ).map((f) => {
              const active = discountFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDiscountFilter(f.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] transition-colors ${
                    active
                      ? 'bg-[#eae8e3] text-[#080809]'
                      : 'border border-[#eae8e3]/[0.12] text-[#8e8d8a] hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <p className="flex items-center gap-1.5 text-[11.5px] text-[#787672]">
            <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            <span>
              {region === 'IN'
                ? 'Verified Steam India INR listings'
                : 'Multi-store USD listings via Steam & CheapShark'}
            </span>
          </p>
        </div>

        {/* Two-column grid: Dense live deals on left, Sticky Wishlist watch column on right */}
        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-9">
            {loading && allDeals.length === 0 ? (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 15 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="aspect-[460/215] w-full animate-pulse bg-[#eae8e3]/[0.05]" />
                    <div className="h-4 w-3/4 animate-pulse bg-[#eae8e3]/[0.05]" />
                    <div className="h-3 w-1/2 animate-pulse bg-[#eae8e3]/[0.04]" />
                  </div>
                ))}
              </div>
            ) : allDeals.length === 0 ? (
              <div className="border border-[#eae8e3]/[0.07] py-20 text-center">
                <p className="font-serif text-[26px] text-[#eae8e3]/75">
                  No live {REGION_CONFIG[region].label} discounts returned right now.
                </p>
                <p className="mt-2 text-[13px] text-[#787672]">
                  Try switching pricing regions or refreshing shortly.
                </p>
              </div>
            ) : (
              <>
                {renderSection(
                  discountFilter === 'deep75'
                    ? '75% off and deeper'
                    : 'Deep discounts',
                  discountFilter === 'deep75'
                    ? 'Sorted by Discount %'
                    : '50% Off or Greater · Sorted by %',
                  deepDiscounts,
                  'Live storefront cuts ranked strictly from highest percentage off.'
                )}

                {renderSection(
                  'Highly rated on sale',
                  discountFilter === 'rated90' ? 'Metacritic 88+' : 'Metacritic 85+',
                  highlyRatedOnSale,
                  'Critically acclaimed titles currently discounted.'
                )}

                {renderSection(
                  'More live discounts',
                  'Under 50% Off · Sorted by %',
                  filteredAll
                )}
              </>
            )}
          </div>

          {/* Sticky Wishlist / To-Play Sale Watch Column */}
          <aside
            aria-label="Your wishlist sale tracker"
            className="border-t border-[#eae8e3]/[0.08] pt-8 lg:sticky lg:top-24 lg:col-span-3 lg:border-t-0 lg:border-l lg:pt-1 lg:pl-7"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#eae8e3]/[0.08] pb-4">
              <div>
                <p className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
                  <Bookmark className="h-3 w-3" strokeWidth={1.6} />
                  <span>Your Wishlist</span>
                </p>
                <h2 className="mt-1 font-serif text-[26px] leading-tight text-[#eae8e3]">
                  On sale watch
                </h2>
              </div>
              {loadingWishlist ? (
                <Loader2 className="mt-1 h-4 w-4 animate-spin text-[#787672]" />
              ) : (
                wishlistItems.length > 0 && (
                  <span className="mt-1 shrink-0 rounded-full border border-[#eae8e3]/[0.14] px-2.5 py-0.5 font-mono text-[10px] text-[#eae8e3]">
                    {wishlistOnSaleCount} on sale
                  </span>
                )
              )}
            </div>

            {!user ? (
              <div className="mt-5 border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-5">
                <p className="font-serif text-[20px] text-[#eae8e3]">
                  Track your to-play list
                </p>
                <p className="mt-2 text-[12px] leading-relaxed text-[#8e8d8a]">
                  Sign in and add games to your Wishlist to spot live{' '}
                  {REGION_CONFIG[region].currency} sales here.
                </p>
                <Link
                  to="/auth"
                  className="mt-4 inline-block rounded-full bg-[#eae8e3] px-4 py-2 text-[11.5px] font-medium text-[#080809] transition-colors hover:bg-white"
                >
                  Sign in
                </Link>
              </div>
            ) : wishlistItems.length === 0 ? (
              <div className="mt-5 border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-5">
                <p className="font-serif text-[20px] text-[#eae8e3]">
                  Wishlist is empty
                </p>
                <p className="mt-2 text-[12px] leading-relaxed text-[#8e8d8a]">
                  Queue games via <span className="text-[#eae8e3]">Wishlist</span>{' '}
                  in the top bar to track live {REGION_CONFIG[region].currency} discounts.
                </p>
                <Link
                  to="/taste-map"
                  className="mt-4 inline-block rounded-full border border-[#eae8e3]/[0.18] px-4 py-1.5 text-[11.5px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.38]"
                >
                  Find games
                </Link>
              </div>
            ) : (
              <ul className="mt-1 divide-y divide-[#eae8e3]/[0.07]">
                {wishlistItems.map(({ game, bestOffer }) => {
                  const onSale = Boolean(bestOffer && bestOffer.discountPercent > 0);
                  return (
                    <li key={game.id} className="py-3.5">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/games/${game.id}`)}
                          className="aspect-[16/9] w-[84px] shrink-0 overflow-hidden bg-[#111114] shadow-[0_8px_20px_-10px_rgba(0,0,0,0.9)]"
                        >
                          <img
                            src={game.cover}
                            alt={`${game.title} cover`}
                            className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                          />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/games/${game.id}`)}
                              className="truncate text-left font-serif text-[17.5px] leading-tight text-[#eae8e3] hover:opacity-80"
                            >
                              {game.title}
                            </button>
                            {onSale && bestOffer && (
                              <span className="shrink-0 rounded-full bg-[#eae8e3] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-[#080809]">
                                −{bestOffer.discountPercent}%
                              </span>
                            )}
                          </div>

                          {loadingWishlist && !bestOffer ? (
                            <p className="mt-1 font-mono text-[9.5px] text-[#787672]">
                              Checking {REGION_CONFIG[region].currency} price…
                            </p>
                          ) : bestOffer ? (
                            <>
                              <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                                <span className="font-mono text-[12px] tabular-nums text-[#eae8e3]">
                                  {formatMoney(
                                    bestOffer.currentPriceMinor,
                                    bestOffer.currencyCode
                                  )}
                                </span>
                                {bestOffer.originalPriceMinor > bestOffer.currentPriceMinor && (
                                  <span className="font-mono text-[10px] tabular-nums text-[#6c6b68] line-through">
                                    {formatMoney(
                                      bestOffer.originalPriceMinor,
                                      bestOffer.currencyCode
                                    )}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2">
                                <span className="truncate font-mono text-[9.5px] text-[#787672]">
                                  {bestOffer.storeName}
                                  {bestOffer.isHistoricalLow
                                    ? ' · Historical low'
                                    : !onSale
                                      ? ' · Regular'
                                      : ''}
                                </span>
                                <a
                                  href={bestOffer.storeUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Open ${game.title} on ${bestOffer.storeName}`}
                                  className="shrink-0 text-[#8e8d8a] hover:text-[#eae8e3]"
                                >
                                  <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.6} />
                                </a>
                              </div>
                            </>
                          ) : (
                            <p className="mt-1 font-mono text-[9.5px] text-[#6c6b68]">
                              No live {REGION_CONFIG[region].currency} listing
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
