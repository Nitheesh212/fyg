import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogue } from '../context/CatalogueContext';
import { Game } from '../types/game';

interface SearchOverlayProps {
  isOpen: boolean;
  games: Game[];
  onClose: () => void;
  onSelectGame: (game: Game) => void;
}

export function SearchOverlay({
  isOpen,
  games,
  onClose,
  onSelectGame,
}: SearchOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const { source, searchRemote } = useCatalogue();
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<Game[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setRemoteResults([]);
      setHighlighted(0);
      document.body.style.overflow = 'hidden';
      const id = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => {
        window.clearTimeout(id);
        document.body.style.overflow = '';
      };
    }
  }, [isOpen]);

  // Debounced live RAWG search when key is configured
  useEffect(() => {
    const q = query.trim();
    if (!isOpen || source !== 'rawg' || q.length < 2) {
      setRemoteResults([]);
      setIsSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setIsSearchingRemote(true);
    const timer = window.setTimeout(async () => {
      const found = await searchRemote(q);
      if (!cancelled) {
        setRemoteResults(found);
        setIsSearchingRemote(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, searchRemote, source]);

  const localResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return games.slice(0, 6);
    return games.filter((g) => {
      const haystack = [
        g.title,
        g.studio,
        g.genre,
        g.secondaryTag,
        g.director,
        String(g.year),
        ...g.moods,
        ...g.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [games, query]);

  const results = useMemo(() => {
    if (source === 'rawg' && query.trim().length >= 2 && remoteResults.length > 0) {
      return remoteResults;
    }
    return localResults;
  }, [localResults, query, remoteResults, source]);

  useEffect(() => {
    setHighlighted(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' && results.length > 0) {
        e.preventDefault();
        setHighlighted((prev) => (prev + 1) % results.length);
      } else if (e.key === 'ArrowUp' && results.length > 0) {
        e.preventDefault();
        setHighlighted((prev) => (prev - 1 + results.length) % results.length);
      } else if (e.key === 'Enter' && results[highlighted]) {
        e.preventDefault();
        onSelectGame(results[highlighted]);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, results, highlighted, onSelectGame, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Search the FYG archive"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#080809]/88 px-4 pt-20 backdrop-blur-2xl md:pt-28"
          onClick={onClose}
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden border border-[#eae8e3]/[0.1] bg-[#0e0e11] shadow-[0_40px_100px_-20px_rgba(0,0,0,0.95)]"
          >
            {/* Minimal hairline input */}
            <div className="flex items-center gap-4 border-b border-[#eae8e3]/[0.09] px-6 py-5">
              <Search className="h-4.5 w-4.5 shrink-0 text-[#8e8d8a]" strokeWidth={1.6} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, studio, mood, year…"
                aria-label="Search archive"
                className="w-full bg-transparent text-[16px] font-light tracking-[-0.01em] text-[#eae8e3] placeholder:text-[#565553] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8e8d8a] transition-colors hover:bg-[#eae8e3]/[0.06] hover:text-[#eae8e3]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} />
              </button>
            </div>

            {/* Quiet results */}
            <div className="max-h-[60vh] overflow-y-auto px-3 py-3">
              <div className="px-3 pb-2 font-mono text-[10px] tracking-[0.16em] text-[#787672] uppercase">
                {isSearchingRemote
                  ? 'Searching archive…'
                  : query.trim()
                    ? `${results.length} ${results.length === 1 ? 'Match' : 'Matches'}`
                    : 'Featured Archive'}
              </div>

              {results.length === 0 ? (
                <div className="px-3 py-14 text-center">
                  <p className="font-serif text-[22px] text-[#eae8e3]/75">
                    Nothing in the rack matches “{query}”.
                  </p>
                  <p className="mt-1.5 text-[12.5px] text-[#565553]">
                    Try searching for a mood like “rainy”, “minimal”, or a studio name.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {results.map((game, i) => {
                    const active = i === highlighted;
                    return (
                      <li key={game.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setHighlighted(i)}
                          onClick={() => {
                            onSelectGame(game);
                            onClose();
                          }}
                          className={`flex w-full items-center gap-4 px-3 py-2.5 text-left transition-colors duration-200 ${
                            active ? 'bg-[#eae8e3]/[0.06]' : 'hover:bg-[#eae8e3]/[0.04]'
                          }`}
                        >
                          <div className="h-12 w-12 shrink-0 overflow-hidden bg-[#16161a]">
                            <img
                              src={game.cover}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-serif text-[20px] leading-tight text-[#eae8e3]">
                              {game.title}
                            </p>
                            <p className="truncate text-[11.5px] text-[#8e8d8a]">
                              {game.studio} · {game.genre} · {game.year}
                            </p>
                          </div>
                          <span className="hidden font-mono text-[10px] tracking-[0.12em] text-[#565553] sm:inline">
                            {game.catalogNumber}
                          </span>
                          <ArrowUpRight
                            className={`h-4 w-4 shrink-0 transition-opacity ${
                              active ? 'text-[#eae8e3] opacity-100' : 'text-[#565553] opacity-0'
                            }`}
                            strokeWidth={1.5}
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Subtle footer hint */}
            <div className="flex items-center justify-between border-t border-[#eae8e3]/[0.07] px-6 py-3 font-mono text-[10.5px] tracking-[0.08em] text-[#787672]">
              <span>↑↓ navigate · Enter inspect</span>
              <span>Esc close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
