import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';

export function Footer() {
  const { source } = useCatalogue();

  return (
    <footer className="border-t border-[#eae8e3]/[0.07] bg-[#080809]">
      <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-10 px-6 py-14 md:flex-row md:items-end md:px-10">
        <div>
          {/* Physical sleeve silhouette reading "find your game" with an optical disc peeking out */}
          <Link
            to="/"
            aria-label="Find Your Game — Home"
            className="group relative inline-flex items-center focus-visible:outline-none"
          >
            {/* Optical disc peeking out from the right edge of the sleeve */}
            <svg
              aria-hidden="true"
              width="48"
              height="48"
              viewBox="0 0 48 48"
              fill="none"
              className="pointer-events-none absolute -right-6 top-1/2 -translate-y-1/2 text-[#eae8e3]/60 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-2"
            >
              <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="1" fill="#0d0d10" />
              <circle cx="24" cy="24" r="16" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.75" />
              <circle cx="24" cy="24" r="10.5" stroke="currentColor" strokeOpacity="0.24" strokeWidth="0.75" />
              <circle cx="24" cy="24" r="5" fill="#080809" stroke="currentColor" strokeOpacity="0.55" strokeWidth="0.9" />
            </svg>

            {/* Sleeve box silhouette */}
            <div className="relative z-10 border border-[#eae8e3]/28 bg-[#0b0b0e] px-5 py-3 shadow-[0_12px_28px_-14px_rgba(0,0,0,0.95)] transition-colors duration-300 group-hover:border-[#eae8e3]/50">
              <span className="font-serif text-[26px] leading-none tracking-[-0.02em] text-[#eae8e3] whitespace-nowrap">
                find-your-game
              </span>
            </div>
          </Link>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-[#8e8d8a]">
            A quiet listening room for interactive worlds — built around artwork,
            memory, and unhurried discovery.
          </p>
          <nav
            aria-label="Footer"
            className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-[#8e8d8a]"
          >
            <Link to="/collections" className="transition-colors hover:text-[#eae8e3]">
              Collections
            </Link>
            <Link to="/taste-map" className="transition-colors hover:text-[#eae8e3]">
              Taste Map
            </Link>
            <Link to="/deals" className="transition-colors hover:text-[#eae8e3]">
              Deals
            </Link>
            <Link to="/shelf" className="transition-colors hover:text-[#eae8e3]">
              Personal Shelf
            </Link>
          </nav>
        </div>

        <div className="flex flex-col items-start gap-4 md:items-end">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[10.5px] tracking-[0.06em] text-[#787672]">
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-[#eae8e3]/[0.14] px-1.5 py-0.5 text-[#a8a6a1]">←</kbd>
              <kbd className="rounded border border-[#eae8e3]/[0.14] px-1.5 py-0.5 text-[#a8a6a1]">→</kbd>
              <span>Browse</span>
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-[#eae8e3]/[0.14] px-1.5 py-0.5 text-[#a8a6a1]">Enter</kbd>
              <span>Inspect</span>
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-[#eae8e3]/[0.14] px-1.5 py-0.5 text-[#a8a6a1]">/</kbd>
              <span>Search</span>
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="rounded border border-[#eae8e3]/[0.14] px-1.5 py-0.5 text-[#a8a6a1]">Esc</kbd>
              <span>Close</span>
            </span>
          </div>
          <p className="font-mono text-[10.5px] tracking-[0.08em] text-[#787672] uppercase">
            © 2026 fyg.
            {source === 'rawg' && (
              <>
                {' '}· Data via{' '}
                <a
                  href="https://rawg.io/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-[#eae8e3]/25 underline-offset-4 transition-colors hover:text-[#eae8e3]"
                >
                  RAWG
                </a>
              </>
            )}
          </p>
        </div>
      </div>
    </footer>
  );
}
