import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight,
  Check,
  Heart,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { Game, ShelfStatus } from '../types/game';

interface ShelfDrawerProps {
  isOpen: boolean;
  games: Game[];
  onClose: () => void;
  onSelectGame: (game: Game) => void;
}

const MOVE_OPTIONS: Array<{ status: ShelfStatus; label: string }> = [
  { status: 'playing', label: 'Start Playing' },
  { status: 'played', label: 'Played' },
  { status: 'completed', label: 'Completed' },
];

/**
 * Slide-out Wishlist & To-Play queue.
 * Games added here (`status = 'want_to_play'`) are automatically tracked in the
 * Wishlist column on the Deals page so users can spot live sales at a glance.
 */
export function ShelfDrawer({
  isOpen,
  games,
  onClose,
  onSelectGame,
}: ShelfDrawerProps) {
  const prefersReducedMotion = useReducedMotion();
  const { entries, setStatus, toggleFavourite, removeFromShelf } = useLibrary();
  const { getGameById, fetchGameDetail, searchRemote, source } = useCatalogue();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [remoteResults, setRemoteResults] = useState<Game[]>([]);
  const [hydratedGames, setHydratedGames] = useState<Record<string, Game>>({});

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const wishlistSlugs = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.status === 'want_to_play')
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
        .map((e) => e.gameId),
    [entries]
  );

  // Hydrate any wishlisted games missing from the initial catalogue cache
  useEffect(() => {
    if (!isOpen || source !== 'rawg' || wishlistSlugs.length === 0) return;
    let cancelled = false;
    for (const slug of wishlistSlugs) {
      if (!getGameById(slug) && !hydratedGames[slug]) {
        fetchGameDetail(slug).then((detail) => {
          if (!cancelled && detail) {
            setHydratedGames((prev) => ({ ...prev, [slug]: detail }));
          }
        });
      }
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, wishlistSlugs, source]);

  // Quick-add search inside the Wishlist drawer
  useEffect(() => {
    const q = query.trim();
    if (!isOpen || q.length < 2) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchRemote(q);
        if (!cancelled) setRemoteResults(res);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, searchRemote]);

  const wishlistGames = useMemo(
    () =>
      wishlistSlugs
        .map((id) => getGameById(id) ?? hydratedGames[id])
        .filter((g): g is Game => Boolean(g)),
    [getGameById, hydratedGames, wishlistSlugs]
  );

  const searchMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    const out: Game[] = [];
    for (const g of [...remoteResults, ...games]) {
      if (seen.has(g.id)) continue;
      if (g.title.toLowerCase().includes(q)) {
        seen.add(g.id);
        out.push(g);
      }
      if (out.length >= 6) break;
    }
    return out;
  }, [games, query, remoteResults]);

  const handleQuickAdd = (game: Game) => {
    setStatus(game.id, 'want_to_play');
    setHydratedGames((prev) => ({ ...prev, [game.id]: game }));
    setQuery('');
    setRemoteResults([]);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Wishlist and to-play list"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.aside
            initial={prefersReducedMotion ? { opacity: 0 } : { x: '100%' }}
            animate={prefersReducedMotion ? { opacity: 1 } : { x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col border-l border-[#eae8e3]/[0.09] bg-[#0c0c0e] shadow-[-32px_0_80px_-20px_rgba(0,0,0,0.9)]"
          >
            {/* Header */}
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#eae8e3]/[0.08] px-6">
              <div>
                <p className="font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                  Wishlist · To-Play List
                </p>
                <p className="font-serif text-[22px] leading-none text-[#eae8e3]">
                  {wishlistSlugs.length}{' '}
                  {wishlistSlugs.length === 1 ? 'game queued' : 'games queued'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close wishlist"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#8e8d8a] transition-colors hover:bg-[#eae8e3]/[0.07] hover:text-[#eae8e3]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>

            {/* Quick-Add Search */}
            <div className="relative shrink-0 border-b border-[#eae8e3]/[0.07] px-6 py-3.5">
              <div className="flex items-center gap-2.5 border border-[#eae8e3]/[0.12] bg-[#080809] px-3 py-2 focus-within:border-[#eae8e3]/[0.35]">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#787672]" strokeWidth={1.6} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Add a game to play next…"
                  aria-label="Search games to add to wishlist"
                  className="w-full bg-transparent text-[12.5px] text-[#eae8e3] placeholder:text-[#565553] focus:outline-none"
                />
                {searching && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#787672]" />
                )}
                {query && !searching && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="text-[#6c6b68] hover:text-[#eae8e3]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {query.trim().length >= 2 && (
                <div className="mt-2 max-h-60 overflow-y-auto border border-[#eae8e3]/[0.1] bg-[#0a0a0d]">
                  {searchMatches.length === 0 && !searching ? (
                    <p className="px-3.5 py-3 text-[12px] text-[#787672]">
                      No games found for “{query.trim()}”.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#eae8e3]/[0.06]">
                      {searchMatches.map((g) => {
                        const existing = entries[g.id];
                        const isQueued = existing?.status === 'want_to_play';
                        return (
                          <li
                            key={g.id}
                            className="flex items-center justify-between gap-3 px-3 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <img
                                src={g.cover}
                                alt=""
                                className="h-9 w-9 shrink-0 object-cover bg-[#111114]"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-[12.5px] text-[#eae8e3]">
                                  {g.title}
                                </p>
                                <p className="truncate font-mono text-[9.5px] text-[#787672]">
                                  {g.year} · {g.rawgGenreNames?.[0] ?? g.genre}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(g)}
                              disabled={isQueued}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] transition-colors ${
                                isQueued
                                  ? 'border border-[#eae8e3]/20 text-[#a8a6a1]'
                                  : 'bg-[#eae8e3] font-medium text-[#080809] hover:bg-white'
                              }`}
                            >
                              {isQueued ? (
                                <>
                                  <Check className="h-3 w-3" strokeWidth={2} />
                                  <span>Queued</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3 w-3" strokeWidth={2} />
                                  <span>Add</span>
                                </>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Queued Wishlist / To-Play Games */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {wishlistGames.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <p className="font-serif text-[24px] text-[#eae8e3]/75">
                    Your wishlist is empty.
                  </p>
                  <p className="mt-2 max-w-[260px] text-[12.5px] leading-relaxed text-[#787672]">
                    Search above or save any cover to queue games to play next.
                    They’ll appear in your Deals column so you can catch sales.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col divide-y divide-[#eae8e3]/[0.07]">
                  {wishlistGames.map((game) => {
                    const entry = entries[game.id];
                    if (!entry) return null;
                    return (
                      <li key={game.id} className="py-4 first:pt-0">
                        <div className="flex items-start gap-4">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectGame(game);
                            }}
                            className="group flex min-w-0 flex-1 items-start gap-4 text-left focus-visible:outline-none"
                          >
                            <div className="h-16 w-16 shrink-0 overflow-hidden bg-[#111114] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.85)]">
                              <img
                                src={game.cover}
                                alt={`${game.title} cover`}
                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="truncate font-serif text-[21px] leading-tight text-[#eae8e3] transition-opacity group-hover:opacity-80">
                                {game.title}
                              </h3>
                              <p className="mt-0.5 truncate text-[11.5px] text-[#8e8d8a]">
                                {game.rawgGenreNames?.[0] ?? game.genre} · {game.year}
                              </p>
                              <p className="mt-1 font-mono text-[9.5px] tracking-[0.08em] text-[#787672] uppercase">
                                Tracked in Deals
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleFavourite(game.id)}
                              aria-label={
                                entry.isFavourite
                                  ? `Unfavourite ${game.title}`
                                  : `Favourite ${game.title}`
                              }
                              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                                entry.isFavourite
                                  ? 'text-[#eae8e3]'
                                  : 'text-[#565553] hover:bg-[#eae8e3]/[0.06] hover:text-[#eae8e3]'
                              }`}
                            >
                              <Heart
                                className="h-3.5 w-3.5"
                                strokeWidth={1.6}
                                fill={entry.isFavourite ? 'currentColor' : 'none'}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFromShelf(game.id)}
                              aria-label={`Remove ${game.title} from wishlist`}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[#565553] transition-colors hover:bg-[#eae8e3]/[0.06] hover:text-[#eae8e3]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </button>
                          </div>
                        </div>

                        {/* Graduate to Collection statuses */}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-20">
                          {MOVE_OPTIONS.map((opt) => (
                            <button
                              key={opt.status}
                              type="button"
                              onClick={() => setStatus(game.id, opt.status)}
                              className="rounded border border-[#eae8e3]/[0.1] px-2 py-0.5 font-mono text-[9.5px] tracking-[0.05em] text-[#8e8d8a] uppercase transition-colors hover:border-[#eae8e3]/[0.32] hover:text-[#eae8e3]"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Footer: Check Deals for Wishlist + Collections link */}
            <div className="shrink-0 space-y-2.5 border-t border-[#eae8e3]/[0.08] px-6 py-4">
              <Link
                to="/deals"
                onClick={onClose}
                className="group flex w-full items-center justify-between rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
              >
                <span>Check wishlist deals</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
              <div className="flex items-center justify-between px-1 font-mono text-[10px] tracking-[0.12em] text-[#787672] uppercase">
                <Link
                  to="/collections"
                  onClick={onClose}
                  className="transition-colors hover:text-[#eae8e3]"
                >
                  My Collection →
                </Link>
                <Link
                  to="/shelf"
                  onClick={onClose}
                  className="transition-colors hover:text-[#eae8e3]"
                >
                  Notes &amp; ratings →
                </Link>
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
