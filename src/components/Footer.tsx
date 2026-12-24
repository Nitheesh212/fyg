import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';

export function Footer() {
  const { source } = useCatalogue();

  return (
    <footer className="border-t border-[#eae8e3]/[0.07] bg-[#080809]">
      <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-10 px-6 py-14 md:flex-row md:items-end md:px-10">
        <div>
          <Link to="/" className="font-serif text-[34px] leading-none tracking-[-0.03em] text-[#eae8e3]">
            fyg<span className="italic text-[#eae8e3]/45">.</span>
          </Link>
          <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-[#8e8d8a]">
            Find Your Game. A quiet listening room for interactive worlds — built
            around artwork, memory, and unhurried discovery.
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
        </div>
      </div>

      {/* Physical-identity bottom colophon — sleeve + emerging disc mark + F·Y·G monogram */}
      <div className="border-t border-[#eae8e3]/[0.06]">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-6 py-5 sm:flex-row sm:items-center md:px-10">
          <div
            className="flex items-center gap-3 select-none"
            aria-label="FYG — Find Your Game"
          >
            {/* Minimal hairline sleeve + peeking optical disc mark */}
            <svg
              aria-hidden="true"
              width="22"
              height="16"
              viewBox="0 0 22 16"
              fill="none"
              className="shrink-0 text-[#eae8e3]/80"
            >
              <path
                d="M13 1.75 A6.25 6.25 0 0 1 13 14.25"
                stroke="currentColor"
                strokeWidth="1.15"
              />
              <circle cx="14.6" cy="8" r="1.25" fill="currentColor" fillOpacity="0.65" />
              <rect
                x="1"
                y="1.5"
                width="12.5"
                height="13"
                stroke="currentColor"
                strokeWidth="1.15"
              />
            </svg>

            <span className="font-mono text-[10.5px] tracking-[0.22em] uppercase">
              <span className="text-[#eae8e3]">F</span>
              <span className="text-[#6c6b68]">ind</span>
              <span className="mx-2 text-[#eae8e3]/20">·</span>
              <span className="text-[#eae8e3]">Y</span>
              <span className="text-[#6c6b68]">our</span>
              <span className="mx-2 text-[#eae8e3]/20">·</span>
              <span className="text-[#eae8e3]">G</span>
              <span className="text-[#6c6b68]">ame</span>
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
