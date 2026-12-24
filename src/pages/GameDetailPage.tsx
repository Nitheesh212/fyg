import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  ExternalLink,
  Heart,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CoverCard } from '../components/CoverCard';
import { DiscSleeveShowcase } from '../components/DiscSleeveShowcase';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import {
  formatMoney,
  formatRatingScore,
  getComparableOffers,
  REGION_CONFIG,
} from '../lib/format';
import { fetchGameLivePrices } from '../lib/pricesClient';
import { getSimilarGames } from '../lib/tasteEngine';
import {
  computeNextShelfStatus,
  Game,
  hasShelfStatus,
  PrimaryShelfStatus,
  RegionCode,
  SHELF_STATUS_META,
  StoreOffer,
} from '../types/game';

export function GameDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const {
    getEntry,
    toggleSave,
    setStatus,
    toggleFavourite,
    setPersonalRating,
    setPersonalNote,
    flushPendingNotes,
    removeFromShelf,
    customCollections,
    toggleGameInCollection,
    region,
    setRegion,
  } = useLibrary();

  const {
    games,
    getGameById,
    fetchGameDetail,
    expandTastePoolForSeeds,
    tasteModel,
    source,
  } = useCatalogue();

  const expandedSimilarRef = useRef<Set<string>>(new Set());

  const [fetchedDetail, setFetchedDetail] = useState<Game | null>(null);
  const [liveOffers, setLiveOffers] = useState<StoreOffer[] | null>(null);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const baseGame = slug ? getGameById(slug) : undefined;
  const game = fetchedDetail?.id === slug ? fetchedDetail : baseGame;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [slug]);

  useEffect(() => {
    if (!slug || source !== 'rawg') return;
    let cancelled = false;
    fetchGameDetail(slug).then((detail) => {
      if (!cancelled && detail) setFetchedDetail(detail);
    });
    return () => {
      cancelled = true;
    };
    // Intentionally depend on slug + source only so detailCache updates never re-trigger fetches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, source]);

  // Fetch live regional pricing (Steam INR / CheapShark USD / ITAD when key set).
  // Skip unreleased titles or titles not yet listed on PC storefronts so no misleading links appear.
  const isPcListed =
    !game?.platforms ||
    game.platforms.length === 0 ||
    game.platforms.some((p) => /\bpc\b|windows|steam/i.test(p));

  useEffect(() => {
    if (!game?.title || game.isUpcoming || !isPcListed) {
      setLiveOffers([]);
      setLoadingPrices(false);
      return;
    }
    let cancelled = false;
    setLoadingPrices(true);
    setLiveOffers(null);
    fetchGameLivePrices(game.title, region)
      .then((res) => {
        if (!cancelled) {
          setLiveOffers(res?.offers ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPrices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game?.title, game?.isUpcoming, isPcListed, region]);

  // Dynamically expand candidate pool for this game's real RAWG genres & tags
  // so "Similar games" stays accurate for ANY game (e.g. Racing, Fighting, Sports, etc.)
  useEffect(() => {
    if (source !== 'rawg' || !game) return;
    const expandKey = `${game.id}:${(game.rawgGenreSlugs ?? []).join(',')}`;
    if (expandedSimilarRef.current.has(expandKey)) return;
    expandedSimilarRef.current.add(expandKey);
    void expandTastePoolForSeeds([game], { deep: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id, game?.rawgGenreSlugs?.join(','), source]);

  const similar = useMemo(() => {
    if (!game) return [];
    return getSimilarGames(tasteModel, game.id, 4);
  }, [game, tasteModel]);

  if (!game) {
    return (
      <main className="flex min-h-[80vh] flex-col items-center justify-center px-6 pt-24 text-center">
        <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
          404 · Not in Archive
        </p>
        <h1 className="mt-3 font-serif text-[44px] leading-none text-[#eae8e3]">
          Cover not found
        </h1>
        <p className="mt-3 max-w-sm text-[13.5px] text-[#8e8d8a]">
          That record isn’t in the current archive catalogue.
        </p>
        <Link
          to="/collections"
          className="mt-7 rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
        >
          Return to Collections
        </Link>
      </main>
    );
  }

  const entry = getEntry(game.id);
  const comparableOffers = getComparableOffers(
    liveOffers && liveOffers.length > 0 ? liveOffers : game.offers,
    region
  );
  const currentIdx = games.findIndex((g) => g.id === game.id);
  const safeIdx = currentIdx >= 0 ? currentIdx : 0;
  const prevGame = games[(safeIdx - 1 + games.length) % games.length];
  const nextGame = games[(safeIdx + 1) % games.length];

  return (
    <main className="relative min-h-screen pt-20 pb-28">
      {/* Subtle atmospheric wash tinted to cover */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[680px]"
        style={{
          background: `radial-gradient(62% 58% at 24% 26%, ${game.accentHex}2a 0%, rgba(8,8,9,0) 74%)`,
        }}
      />

      {/* Quiet sub-bar */}
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        <div className="flex items-center justify-between border-b border-[#eae8e3]/[0.07] py-4">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) navigate(-1);
              else navigate('/collections');
            }}
            className="inline-flex items-center gap-2 text-[12px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-4 font-mono text-[10.5px] tracking-[0.14em] text-[#787672] uppercase">
            <span>{game.catalogNumber}</span>
            <span className="hidden sm:inline">/</span>
            <span className="hidden sm:inline">{game.genre}</span>
          </div>

          <div className="flex items-center gap-3 text-[12px] text-[#8e8d8a]">
            <Link
              to={`/games/${prevGame.id}`}
              className="transition-colors hover:text-[#eae8e3]"
              title={prevGame.title}
            >
              Prev
            </Link>
            <span className="text-[#565553]">·</span>
            <Link
              to={`/games/${nextGame.id}`}
              className="transition-colors hover:text-[#eae8e3]"
              title={nextGame.title}
            >
              Next
            </Link>
          </div>
        </div>

        {/* Hero Split */}
        <motion.div
          key={game.id}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16"
        >
          {/* Left Column — Physical Disc Sleeve + Emerging Disc */}
          <div className="lg:sticky lg:top-28 lg:col-span-5">
            <DiscSleeveShowcase
              title={game.title}
              cover={game.cover}
              accentHex={game.accentHex}
            />

            {/* Quick Taste Map link — only visible once the game is on the user's shelf */}
            {entry && (
              <Link
                to={`/taste-map?seed=${game.id}`}
                className="group mt-6 flex items-center justify-between border border-[#eae8e3]/[0.09] px-5 py-3.5 text-[12px] text-[#eae8e3]/90 transition-colors hover:border-[#eae8e3]/[0.26] hover:bg-[#eae8e3]/[0.03]"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#8e8d8a]" strokeWidth={1.6} />
                  Explore connections in Taste Map
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#8e8d8a] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#eae8e3]" />
              </Link>
            )}
          </div>

          {/* Right Column — Editorial Dossier */}
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] tracking-[0.16em] text-[#8e8d8a] uppercase">
              {game.secondaryTag} · {game.releaseMonth} {game.year}
            </p>

            <h1 className="mt-3 font-serif text-[clamp(2.8rem,5.4vw,4.75rem)] leading-[0.95] tracking-[-0.025em] text-[#eae8e3]">
              {game.title}
            </h1>

            <p className="mt-4 max-w-2xl text-[17px] leading-relaxed font-light text-[#eae8e3]/82">
              {game.logline}
            </p>

            {/* Personal Shelf Controls */}
            <div className="mt-8 border border-[#eae8e3]/[0.09] bg-[#0c0c0f]/80 p-5 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSave(game.id, 'want_to_play')}
                    className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-[12px] font-medium transition-colors ${
                      entry
                        ? 'bg-[#eae8e3] text-[#080809]'
                        : 'border border-[#eae8e3]/[0.22] text-[#eae8e3] hover:border-[#eae8e3]/[0.45]'
                    }`}
                  >
                    {entry ? (
                      <>
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>On Personal Shelf</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" strokeWidth={1.6} />
                        <span>Add to Shelf</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFavourite(game.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[12px] transition-colors ${
                      entry?.isFavourite
                        ? 'border-[#eae8e3]/40 bg-[#eae8e3]/10 text-[#eae8e3]'
                        : 'border-[#eae8e3]/[0.12] text-[#8e8d8a] hover:border-[#eae8e3]/[0.3] hover:text-[#eae8e3]'
                    }`}
                  >
                    <Heart
                      className="h-3.5 w-3.5"
                      strokeWidth={1.6}
                      fill={entry?.isFavourite ? 'currentColor' : 'none'}
                    />
                    <span>{entry?.isFavourite ? 'Favourite' : 'Favourite'}</span>
                  </button>
                </div>

                {entry && (
                  <button
                    type="button"
                    onClick={() => removeFromShelf(game.id)}
                    className="inline-flex items-center gap-1.5 text-[11.5px] text-[#787672] transition-colors hover:text-[#eae8e3]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              {/* Status selector: Currently Playing + Completed can both be active; Want to Play locks both */}
              <div className="mt-5 flex flex-wrap gap-2">
                {(['playing', 'want_to_play', 'played', 'completed'] as PrimaryShelfStatus[]).map(
                  (statusKey) => {
                    const active = hasShelfStatus(entry?.status, statusKey);
                    const lockedByWishlist =
                      entry?.status === 'want_to_play' &&
                      (statusKey === 'playing' || statusKey === 'completed');
                    return (
                      <button
                        key={statusKey}
                        type="button"
                        disabled={lockedByWishlist}
                        aria-pressed={active}
                        title={
                          lockedByWishlist
                            ? 'Unselect Want to Play first to mark Currently Playing or Completed'
                            : statusKey === 'want_to_play' && active
                              ? 'Click again to unlock Currently Playing / Completed'
                              : undefined
                        }
                        onClick={() => {
                          if (lockedByWishlist) return;
                          setStatus(
                            game.id,
                            computeNextShelfStatus(entry?.status, statusKey)
                          );
                        }}
                        className={`rounded-full px-3.5 py-1.5 font-mono text-[10px] tracking-[0.08em] uppercase transition-colors ${
                          lockedByWishlist
                            ? 'cursor-not-allowed border border-[#eae8e3]/[0.06] text-[#6c6b68]/50 opacity-45'
                            : active
                              ? 'bg-[#eae8e3]/[0.16] text-[#eae8e3]'
                              : 'border border-[#eae8e3]/[0.09] text-[#8e8d8a] hover:border-[#eae8e3]/[0.24] hover:text-[#eae8e3]'
                        }`}
                      >
                        {SHELF_STATUS_META[statusKey].label}
                      </button>
                    );
                  }
                )}
              </div>

              {/* Personal rating + notes when on shelf */}
              {entry && (
                <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[#eae8e3]/[0.07] pt-5 md:grid-cols-12">
                  <div className="md:col-span-4">
                    <label
                      htmlFor="personal-rating"
                      className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
                    >
                      Personal Rating (1–10)
                    </label>
                    <select
                      id="personal-rating"
                      value={entry.personalRating ?? ''}
                      onChange={(e) =>
                        setPersonalRating(
                          game.id,
                          e.target.value === '' ? null : Number(e.target.value)
                        )
                      }
                      className="mt-2 w-full border border-[#eae8e3]/[0.12] bg-[#080809] px-3 py-2 text-[13px] text-[#eae8e3] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                    >
                      <option value="">Not rated yet</option>
                      {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 10
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-8">
                    <label
                      htmlFor="personal-note"
                      className="block font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase"
                    >
                      Personal Note
                    </label>
                    <textarea
                      id="personal-note"
                      rows={2}
                      maxLength={2000}
                      value={entry.personalNote}
                      onChange={(e) => setPersonalNote(game.id, e.target.value)}
                      onBlur={() => flushPendingNotes(game.id)}
                      placeholder="Jot down a memory, mood, or reason to revisit…"
                      className="mt-2 w-full resize-none border border-[#eae8e3]/[0.12] bg-[#080809] px-3 py-2 text-[13px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.35] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Custom collections assignment */}
              {customCollections.length > 0 && (
                <div className="mt-5 border-t border-[#eae8e3]/[0.07] pt-4">
                  <p className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                    Add to custom shelf
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {customCollections.map((col) => {
                      const included = col.gameIds.includes(game.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => toggleGameInCollection(col.id, game.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] transition-colors ${
                            included
                              ? 'border-[#eae8e3]/35 bg-[#eae8e3]/10 text-[#eae8e3]'
                              : 'border-[#eae8e3]/[0.1] text-[#8e8d8a] hover:border-[#eae8e3]/[0.25] hover:text-[#eae8e3]'
                          }`}
                        >
                          {included && <Check className="h-3 w-3" strokeWidth={2} />}
                          <span>{col.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Metadata Grid */}
            <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-[#eae8e3]/[0.08] py-7 sm:grid-cols-3">
              <div>
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Developer
                </dt>
                <dd className="mt-1 text-[13.5px] text-[#eae8e3]">{game.studio}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Publisher
                </dt>
                <dd className="mt-1 text-[13.5px] text-[#eae8e3]">{game.publisher}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Director
                </dt>
                <dd className="mt-1 text-[13.5px] text-[#eae8e3]">{game.director}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Composer
                </dt>
                <dd className="mt-1 text-[13.5px] text-[#eae8e3]">{game.composer}</dd>
              </div>
              {game.mainStoryHours ? (
                <>
                  <div>
                    <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                      Main Story
                    </dt>
                    <dd className="mt-1 font-mono text-[12.5px] tabular-nums text-[#eae8e3]">
                      {game.mainStoryHours}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                      Full Game (100%)
                    </dt>
                    <dd className="mt-1 font-mono text-[12.5px] tabular-nums text-[#eae8e3]">
                      {game.completionistHours ?? 'Varies'}
                    </dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                    Avg. Playtime
                  </dt>
                  <dd className="mt-1 font-mono text-[12.5px] tabular-nums text-[#eae8e3]">
                    {game.playtimeHours}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#787672] uppercase">
                  Platforms
                </dt>
                <dd className="mt-1 text-[13px] text-[#eae8e3]/90">
                  {game.platforms.join(', ')}
                </dd>
              </div>
            </dl>

            {/* Synopsis */}
            <div className="mt-9 space-y-5 text-[15px] leading-[1.74] text-[#8e8d8a]">
              {game.synopsis.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>

            <blockquote className="mt-10 border-l border-[#eae8e3]/[0.24] pl-6">
              <p className="font-serif text-[25px] leading-[1.28] italic text-[#eae8e3]/90">
                “{game.editorialNote}”
              </p>
              <footer className="mt-2 font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                fyg. Listening Note
              </footer>
            </blockquote>

            {/* Deduplicated Themes, Tags & Moods */}
            <div className="mt-9 flex flex-wrap gap-2">
              {Array.from(new Set([...game.themes, ...game.tags, ...game.moods])).map(
                (item) => (
                  <span
                    key={item}
                    className="rounded-full border border-[#eae8e3]/[0.1] px-3 py-1 text-[11.5px] text-[#8e8d8a]"
                  >
                    {item}
                  </span>
                )
              )}
            </div>

            {/* Screenshots Strip (RAWG real gallery) */}
            {game.screenshots && game.screenshots.length > 0 && (
              <section aria-label="Screenshots" className="mt-14 border-t border-[#eae8e3]/[0.08] pt-10">
                <h2 className="font-serif text-[28px] leading-tight text-[#eae8e3]">
                  Screenshots
                </h2>
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {game.screenshots.slice(0, 4).map((shot, idx) => (
                    <div
                      key={shot}
                      className="aspect-video overflow-hidden bg-[#111114] shadow-[0_14px_30px_-14px_rgba(0,0,0,0.9)]"
                    >
                      <img
                        src={shot}
                        alt={`${game.title} screenshot ${idx + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Ratings by Source — Strictly Separated */}
            <section aria-label="Ratings by source" className="mt-14 border-t border-[#eae8e3]/[0.08] pt-10">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-serif text-[28px] leading-tight text-[#eae8e3]">
                  Ratings by source
                </h2>
                <span className="font-mono text-[10px] tracking-[0.12em] text-[#787672] uppercase">
                  Never combined
                </span>
              </div>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {game.ratings.map((r) => (
                  <div
                    key={r.id}
                    className="border border-[#eae8e3]/[0.09] bg-[#0c0c0f]/70 p-4"
                  >
                    <p className="font-mono text-[10px] tracking-[0.12em] text-[#787672] uppercase">
                      {r.sourceName}
                    </p>
                    <div className="mt-2 flex items-baseline justify-between gap-3">
                      <span className="font-serif text-[30px] leading-none text-[#eae8e3] tabular-nums">
                        {formatRatingScore(r.score, r.scale)}
                      </span>
                      {r.label && (
                        <span className="text-[11.5px] text-[#a8a6a1]">{r.label}</span>
                      )}
                    </div>
                    <p className="mt-2 text-[11.5px] text-[#787672]">
                      {r.reviewCount.toLocaleString()} reviews · {r.methodologyNote}
                    </p>
                  </div>
                ))}

                {/* Personal Rating kept cleanly in its own tile */}
                <div className="border border-[#eae8e3]/[0.09] bg-[#0c0c0f]/70 p-4">
                  <p className="font-mono text-[10px] tracking-[0.12em] text-[#787672] uppercase">
                    Your Personal Rating
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="font-serif text-[30px] leading-none text-[#eae8e3] tabular-nums">
                      {entry?.personalRating !== null && entry?.personalRating !== undefined
                        ? `${entry.personalRating} / 10`
                        : '—'}
                    </span>
                    <span className="text-[11.5px] text-[#787672]">Private</span>
                  </div>
                  <p className="mt-2 text-[11.5px] text-[#787672]">
                    Stored on your Personal Shelf; never averaged into public scores.
                  </p>
                </div>
              </div>
            </section>

            {/* Where to Play / Compare Prices */}
            <section
              aria-label="Where to Play and Price Comparison"
              className="mt-14 border-t border-[#eae8e3]/[0.08] pt-10"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-serif text-[28px] leading-tight text-[#eae8e3]">
                    Where to play
                  </h2>
                  <p className="mt-1 text-[12px] text-[#787672]">
                    {loadingPrices
                      ? `Checking live ${REGION_CONFIG[region].label} store prices…`
                      : comparableOffers.length > 0 && !comparableOffers[0].isSampleData
                        ? `Live offers sorted lowest-first · ${REGION_CONFIG[region].label}`
                        : `Sorted lowest-first within ${REGION_CONFIG[region].label}`}
                  </p>
                </div>
                <div className="flex items-center rounded-full border border-[#eae8e3]/[0.12] bg-[#101012] p-0.5">
                  {(['IN', 'US'] as RegionCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setRegion(code)}
                      className={`rounded-full px-3 py-1 font-mono text-[10.5px] transition-colors ${
                        region === code
                          ? 'bg-[#eae8e3] text-[#080809]'
                          : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                      }`}
                    >
                      {code === 'IN' ? 'IN · ₹' : 'US · $'}
                    </button>
                  ))}
                </div>
              </div>

              {loadingPrices && comparableOffers.length === 0 ? (
                <div className="mt-6 space-y-3">
                  <div className="h-14 w-full animate-pulse bg-[#eae8e3]/[0.04]" />
                  <div className="h-14 w-full animate-pulse bg-[#eae8e3]/[0.03]" />
                </div>
              ) : comparableOffers.length === 0 ? (
                <p className="mt-6 text-[13px] text-[#787672]">
                  {game.isUpcoming
                    ? 'Upcoming release — not yet available on supported PC storefronts.'
                    : !isPcListed
                      ? 'Not listed on PC storefronts.'
                      : `No verified ${REGION_CONFIG[region].label} PC store pricing found for this title.`}
                </p>
              ) : (
                <ul className="mt-6 divide-y divide-[#eae8e3]/[0.08] border-y border-[#eae8e3]/[0.08]">
                  {comparableOffers.map((offer, i) => (
                    <li
                      key={offer.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-[14px] font-medium text-[#eae8e3]">
                            {offer.storeName}
                          </span>
                          {i === 0 && (
                            <span className="font-mono text-[9.5px] tracking-[0.1em] text-[#a8a6a1] uppercase">
                              Lowest
                            </span>
                          )}
                          {offer.isHistoricalLow && offer.historicalLowMinor !== undefined && (
                            <span className="border border-[#eae8e3]/[0.18] px-1.5 py-0.5 font-mono text-[9px] tracking-[0.08em] text-[#eae8e3] uppercase">
                              Historical Low
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#787672]">
                          {offer.countryCode} · {offer.currencyCode} · Updated {offer.lastUpdated}
                          {offer.provider === 'cheapshark' && ' · via CheapShark'}
                          {offer.provider === 'itad' && ' · via IsThereAnyDeal'}
                          {offer.historicalLowMinor !== undefined && (
                            <>
                              {' '}
                              · Low {formatMoney(offer.historicalLowMinor, offer.currencyCode)}
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="flex items-baseline gap-2">
                            {offer.discountPercent > 0 && (
                              <span className="font-mono text-[11px] text-[#a8a6a1]">
                                −{offer.discountPercent}%
                              </span>
                            )}
                            <span className="font-mono text-[15px] tabular-nums text-[#eae8e3]">
                              {formatMoney(offer.currentPriceMinor, offer.currencyCode)}
                            </span>
                          </div>
                          {offer.originalPriceMinor > offer.currentPriceMinor && (
                            <span className="font-mono text-[10.5px] tabular-nums text-[#6c6b68] line-through">
                              {formatMoney(offer.originalPriceMinor, offer.currencyCode)}
                            </span>
                          )}
                        </div>

                        <a
                          href={offer.storeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#eae8e3]/[0.14] px-3.5 text-[11.5px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
                        >
                          <span>Store</span>
                          <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11.5px] text-[#787672]">
                {REGION_CONFIG[region].note} Never comparing mixed currencies.
              </p>
            </section>
          </div>
        </motion.div>

        {/* Similar Games — Explained via real TF-IDF metadata overlap */}
        {similar.length > 0 && (
          <section className="mt-24 border-t border-[#eae8e3]/[0.08] pt-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
                  Hybrid Experience Similarity · Dimensions + TF-IDF
                </p>
                <h2 className="mt-2 font-serif text-[clamp(1.85rem,3vw,2.6rem)] leading-tight text-[#eae8e3]">
                  In a similar register
                </h2>
              </div>
              <Link
                to={`/taste-map?seed=${game.id}`}
                className="text-[12px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
              >
                Open in Taste Map →
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
              {similar.map(({ game: rel, breakdown }) => (
                <div key={rel.id} className="flex flex-col">
                  <CoverCard
                    game={rel}
                    onSelect={(g) => navigate(`/games/${g.id}`)}
                  />
                  <p className="mt-3 text-[12px] leading-relaxed text-[#787672]">
                    {breakdown.reasonSummary}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
