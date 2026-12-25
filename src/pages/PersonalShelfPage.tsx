import { Heart, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CoverCard } from '../components/CoverCard';
import { useAuth } from '../context/AuthContext';
import { useCatalogue } from '../context/CatalogueContext';
import { useLibrary } from '../context/LibraryContext';
import { Game, hasShelfStatus, PrimaryShelfStatus, SHELF_STATUS_META, ShelfStatus } from '../types/game';

type LibraryFilter = 'all' | 'favourites' | PrimaryShelfStatus;

export function PersonalShelfPage() {
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();
  const {
    entries,
    customCollections,
    libraryLoading,
    isSyncing,
    syncError,
    clearSyncError,
    legacyLocalCount,
    importLegacyLocalLibrary,
    dismissLegacyLocalLibrary,
    setStatus,
    toggleFavourite,
    setPersonalRating,
    setPersonalNote,
    flushPendingNotes,
    removeFromShelf,
    createCustomCollection,
    deleteCustomCollection,
    toggleGameInCollection,
  } = useLibrary();
  const { games, getGameById, fetchGameDetail, source } = useCatalogue();

  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [hydratedGames, setHydratedGames] = useState<Record<string, Game>>({});

  // Hydrate any saved or custom-shelf game slugs missing from the current catalogue pool
  const referencedSlugs = useMemo(() => {
    const all = new Set<string>(Object.keys(entries));
    for (const col of customCollections) {
      for (const id of col.gameIds) all.add(id);
    }
    return Array.from(all);
  }, [customCollections, entries]);

  useEffect(() => {
    if (source !== 'rawg' || referencedSlugs.length === 0) return;
    let cancelled = false;
    for (const slug of referencedSlugs) {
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
  }, [referencedSlugs, source]);

  const resolveGame = (id: string): Game | undefined =>
    getGameById(id) ?? hydratedGames[id];

  const savedGames = useMemo(
    () =>
      Object.keys(entries)
        .map((id) => resolveGame(id))
        .filter((g): g is Game => Boolean(g)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, getGameById, hydratedGames]
  );

  const filteredGames = useMemo(() => {
    if (filter === 'all') return savedGames;
    if (filter === 'favourites') {
      return savedGames.filter((g) => entries[g.id]?.isFavourite);
    }
    return savedGames.filter((g) => hasShelfStatus(entries[g.id]?.status, filter));
  }, [entries, filter, savedGames]);

  const counts = useMemo(() => {
    const map: Record<LibraryFilter, number> = {
      all: Object.keys(entries).length,
      playing: 0,
      want_to_play: 0,
      played: 0,
      completed: 0,
      favourites: 0,
    };
    for (const e of Object.values(entries)) {
      if (hasShelfStatus(e.status, 'playing')) map.playing += 1;
      if (hasShelfStatus(e.status, 'completed')) map.completed += 1;
      if (e.status === 'want_to_play') map.want_to_play += 1;
      if (e.status === 'played') map.played += 1;
      if (e.isFavourite) map.favourites += 1;
    }
    return map;
  }, [entries]);

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    createCustomCollection(newTitle, newDesc, []);
    setNewTitle('');
    setNewDesc('');
    setCreating(false);
  };

  if (!authLoading && !user) {
    return (
      <main className="flex min-h-[82vh] items-center justify-center px-6 pt-24 pb-20">
        <div className="max-w-md border border-[#eae8e3]/[0.09] bg-[#0b0b0e] p-10 text-center">
          <p className="font-mono text-[10px] tracking-[0.18em] text-[#787672] uppercase">
            Personal Shelf
          </p>
          <h1 className="mt-3 font-serif text-[34px] leading-tight text-[#eae8e3]">
            Sign in to keep your shelf
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-[#8e8d8a]">
            Save games, track statuses, record private ratings and notes, and
            curate custom shelves synced across sessions to your account.
          </p>
          <div className="mt-7 flex items-center justify-center gap-3">
            <Link
              to="/auth"
              className="rounded-full bg-[#eae8e3] px-5 py-2.5 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
            >
              Sign in
            </Link>
            <Link
              to="/collections"
              className="rounded-full border border-[#eae8e3]/[0.16] px-5 py-2.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
            >
              Browse as guest
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen pt-24 pb-28">
      <div className="mx-auto max-w-[1440px] px-6 md:px-10">
        {/* Header */}
        <header className="flex flex-col justify-between gap-6 border-b border-[#eae8e3]/[0.08] pb-8 md:flex-row md:items-end">
          <div>
            <p className="flex items-center gap-2 font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
              <span>
                Personal Shelf · {String(Object.keys(entries).length).padStart(2, '0')} Records
              </span>
              {isSyncing && (
                <span className="inline-flex items-center gap-1 text-[#a8a6a1]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Syncing
                </span>
              )}
            </p>
            <h1 className="mt-2 font-serif text-[clamp(2.5rem,4.8vw,3.9rem)] leading-[0.98] tracking-[-0.025em] text-[#eae8e3]">
              Your private library
            </h1>
            <p className="mt-3 max-w-lg text-[13.5px] leading-relaxed text-[#8e8d8a]">
              Track what you’re playing, keep private ratings and notes, and
              assemble custom shelves synced privately to your account.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/taste-map"
              className="rounded-full border border-[#eae8e3]/[0.14] px-4 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
            >
              Map My Taste
            </Link>
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full bg-[#eae8e3] px-5 py-2 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>New Custom Shelf</span>
            </button>
          </div>
        </header>

        {/* Sync error banner */}
        {syncError && (
          <div
            role="alert"
            className="mt-6 flex items-center justify-between gap-4 border border-rose-400/25 bg-rose-950/30 px-4 py-3 text-[12.5px] text-rose-200"
          >
            <span>Could not sync change: {syncError}</span>
            <button
              type="button"
              onClick={clearSyncError}
              aria-label="Dismiss error"
              className="text-rose-200/70 hover:text-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Explicit one-time import for pre-login localStorage shelf items */}
        {legacyLocalCount > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[#eae8e3]/[0.14] bg-[#0c0c0f] px-5 py-4">
            <p className="text-[13px] text-[#eae8e3]/90">
              Found <span className="font-mono">{legacyLocalCount}</span> saved{' '}
              {legacyLocalCount === 1 ? 'item' : 'items'} in this browser from
              before sign-in. Import them into your account?
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={dismissLegacyLocalLibrary}
                className="rounded-full border border-[#eae8e3]/[0.14] px-3.5 py-1.5 text-[11.5px] text-[#8e8d8a] transition-colors hover:text-[#eae8e3]"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => void importLegacyLocalLibrary()}
                disabled={isSyncing}
                className="rounded-full bg-[#eae8e3] px-4 py-1.5 text-[11.5px] font-medium text-[#080809] transition-colors hover:bg-white disabled:opacity-50"
              >
                Import to account
              </button>
            </div>
          </div>
        )}

        {/* Create Custom Shelf Form */}
        {creating && (
          <form
            onSubmit={handleCreateCollection}
            className="mt-8 border border-[#eae8e3]/[0.12] bg-[#0c0c0f] p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-[24px] text-[#eae8e3]">
                Create a custom shelf
              </h2>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="text-[#8e8d8a] hover:text-[#eae8e3]"
                aria-label="Cancel creating shelf"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <input
                type="text"
                required
                maxLength={80}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Shelf title (e.g., Best Open Worlds)"
                className="border border-[#eae8e3]/[0.12] bg-[#080809] px-4 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.35] focus:outline-none"
              />
              <input
                type="text"
                maxLength={300}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="border border-[#eae8e3]/[0.12] bg-[#080809] px-4 py-2.5 text-[13.5px] text-[#eae8e3] placeholder:text-[#565553] focus:border-[#eae8e3]/[0.35] focus:outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                className="rounded-full bg-[#eae8e3] px-5 py-2 text-[12px] font-medium text-[#080809] transition-colors hover:bg-white"
              >
                Create Shelf
              </button>
            </div>
          </form>
        )}

        {/* Status Filter Bar */}
        <div className="no-scrollbar mt-8 flex items-center gap-2 overflow-x-auto pb-2">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'playing', label: 'Currently Playing' },
              { id: 'want_to_play', label: 'Want to Play' },
              { id: 'played', label: 'Played' },
              { id: 'completed', label: 'Completed' },
              { id: 'favourites', label: 'Favourites' },
            ] as Array<{ id: LibraryFilter; label: string }>
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-[12px] transition-colors ${
                  active
                    ? 'bg-[#eae8e3] text-[#080809]'
                    : 'border border-[#eae8e3]/[0.12] text-[#8e8d8a] hover:border-[#eae8e3]/[0.28] hover:text-[#eae8e3]'
                }`}
              >
                {tab.label}{' '}
                <span className="ml-1 font-mono text-[10px] opacity-70 tabular-nums">
                  {String(counts[tab.id]).padStart(2, '0')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Library Entries */}
        <section className="mt-10">
          {libraryLoading ? (
            <div className="flex items-center justify-center border border-[#eae8e3]/[0.07] py-20 text-[#8e8d8a]">
              <Loader2 className="mr-2.5 h-4 w-4 animate-spin" />
              <span className="font-mono text-[11px] tracking-[0.14em] uppercase">
                Loading your shelf
              </span>
            </div>
          ) : filteredGames.length === 0 ? (
            <div className="border border-[#eae8e3]/[0.07] py-20 text-center">
              <p className="font-serif text-[28px] text-[#eae8e3]/75">
                {counts.all === 0
                  ? 'Your shelf is empty.'
                  : 'No records in this view yet.'}
              </p>
              <Link
                to="/collections"
                className="mt-5 inline-block rounded-full border border-[#eae8e3]/[0.2] px-5 py-2 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.4]"
              >
                Browse Collections
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {filteredGames.map((game) => {
                const entry = entries[game.id];
                if (!entry) return null;
                return (
                  <article
                    key={game.id}
                    className="flex flex-col gap-5 border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-5 sm:flex-row"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/games/${game.id}`)}
                      className="h-32 w-32 shrink-0 overflow-hidden bg-[#111114] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.9)]"
                    >
                      <img
                        src={game.cover}
                        alt={game.title}
                        className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                      />
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/games/${game.id}`)}
                            className="truncate text-left font-serif text-[26px] leading-tight text-[#eae8e3] transition-opacity hover:opacity-80"
                          >
                            {game.title}
                          </button>
                          <p className="mt-0.5 text-[12px] text-[#8e8d8a]">
                            {game.studio} · {game.year}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={entry.status === 'want_to_play' || entry.status === 'favourite'}
                            title={
                              entry.status === 'want_to_play' || entry.status === 'favourite'
                                ? 'Play first to favourite'
                                : undefined
                            }
                            onClick={() => toggleFavourite(game.id)}
                            aria-label={entry.isFavourite ? 'Remove favourite' : 'Add favourite'}
                            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              entry.isFavourite &&
                              entry.status !== 'want_to_play' &&
                              entry.status !== 'favourite'
                                ? 'text-[#eae8e3]'
                                : 'text-[#6c6b68] hover:enabled:text-[#eae8e3]'
                            }`}
                          >
                            <Heart
                              className="h-4 w-4"
                              strokeWidth={1.6}
                              fill={
                                entry.isFavourite &&
                                entry.status !== 'want_to_play' &&
                                entry.status !== 'favourite'
                                  ? 'currentColor'
                                  : 'none'
                              }
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromShelf(game.id)}
                            aria-label={`Remove ${game.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[#6c6b68] transition-colors hover:text-[#eae8e3]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>

                      {/* Status + Rating */}
                      <div className="mt-4 flex flex-wrap items-center gap-2.5">
                        <select
                          aria-label={`Status for ${game.title}`}
                          value={entry.status}
                          onChange={(e) => setStatus(game.id, e.target.value as ShelfStatus)}
                          className="border border-[#eae8e3]/[0.12] bg-[#080809] px-2.5 py-1.5 font-mono text-[10px] tracking-[0.06em] text-[#eae8e3] uppercase focus:border-[#eae8e3]/[0.35] focus:outline-none"
                        >
                          {(Object.keys(SHELF_STATUS_META) as ShelfStatus[]).map((k) => (
                            <option key={k} value={k}>
                              {SHELF_STATUS_META[k].label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Personal rating for ${game.title}`}
                          disabled={entry.status === 'want_to_play' || entry.status === 'favourite'}
                          value={
                            entry.status === 'want_to_play' || entry.status === 'favourite'
                              ? ''
                              : (entry.personalRating ?? '')
                          }
                          onChange={(e) =>
                            setPersonalRating(
                              game.id,
                              e.target.value === '' ? null : Number(e.target.value)
                            )
                          }
                          className="border border-[#eae8e3]/[0.12] bg-[#080809] px-2.5 py-1.5 font-mono text-[10px] text-[#eae8e3] focus:border-[#eae8e3]/[0.35] focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <option value="">
                            {entry.status === 'want_to_play' || entry.status === 'favourite'
                              ? 'Play first'
                              : 'Unrated'}
                          </option>
                          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              {n}/10
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Note */}
                      <textarea
                        rows={2}
                        maxLength={2000}
                        aria-label={`Note for ${game.title}`}
                        value={entry.personalNote}
                        onChange={(e) => setPersonalNote(game.id, e.target.value)}
                        onBlur={() => flushPendingNotes(game.id)}
                        placeholder="Add a personal note…"
                        className="mt-3 w-full resize-none border border-[#eae8e3]/[0.08] bg-[#080809] px-3 py-2 text-[12px] text-[#eae8e3]/90 placeholder:text-[#565553] focus:border-[#eae8e3]/[0.28] focus:outline-none"
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Custom Shelves Section */}
        <section className="mt-24 border-t border-[#eae8e3]/[0.08] pt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[10.5px] tracking-[0.18em] text-[#787672] uppercase">
                Custom Shelves · {String(customCollections.length).padStart(2, '0')}
              </p>
              <h2 className="mt-2 font-serif text-[clamp(2rem,3.4vw,2.8rem)] leading-tight text-[#eae8e3]">
                Curated by you
              </h2>
            </div>
          </div>

          <div className="mt-10 space-y-12">
            {customCollections.map((col) => {
              const colGames = col.gameIds
                .map((id) => resolveGame(id))
                .filter((g): g is Game => Boolean(g));
              const editing = activeCollectionId === col.id;

              return (
                <div key={col.id} className="border-b border-[#eae8e3]/[0.07] pb-12 last:border-b-0">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="font-serif text-[28px] leading-tight text-[#eae8e3]">
                        {col.title}
                      </h3>
                      {col.description && (
                        <p className="mt-1 text-[13px] text-[#8e8d8a]">{col.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveCollectionId(editing ? null : col.id)
                        }
                        className="rounded-full border border-[#eae8e3]/[0.14] px-3.5 py-1.5 text-[11.5px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.35]"
                      >
                        {editing ? 'Done' : 'Edit Covers'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCustomCollection(col.id)}
                        aria-label={`Delete ${col.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[#6c6b68] transition-colors hover:text-[#eae8e3]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>

                  {editing && (
                    <div className="mt-5 flex flex-wrap gap-2 border border-[#eae8e3]/[0.08] bg-[#0b0b0e] p-4">
                      {games.map((g) => {
                        const included = col.gameIds.includes(g.id);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => toggleGameInCollection(col.id, g.id)}
                            className={`rounded-full px-3 py-1 text-[11.5px] transition-colors ${
                              included
                                ? 'bg-[#eae8e3] text-[#080809]'
                                : 'border border-[#eae8e3]/[0.12] text-[#8e8d8a] hover:text-[#eae8e3]'
                            }`}
                          >
                            {included ? '− ' : '+ '}
                            {g.title}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {colGames.length === 0 ? (
                    <p className="mt-6 text-[13px] text-[#787672]">
                      Empty shelf — click “Edit Covers” to add titles.
                    </p>
                  ) : (
                    <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {colGames.map((g) => (
                        <CoverCard
                          key={g.id}
                          game={g}
                          onSelect={(game) => navigate(`/games/${game.id}`)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
