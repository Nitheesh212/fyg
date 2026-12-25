import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';

export function Footer() {
  const { source } = useCatalogue();

  return (
    <footer className="border-t border-[#eae8e3]/[0.07] bg-[#080809]">
      <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-10 px-6 py-14 md:flex-row md:items-end md:px-10">
        <div>
          {/* Closing serif wordmark */}
          <Link
            to="/"
            aria-label="fyg. — Find Your Game Home"
            className="group inline-flex items-baseline focus-visible:outline-none"
          >
            <span className="font-serif text-[58px] leading-none tracking-[-0.03em] text-[#eae8e3] transition-opacity duration-300 group-hover:opacity-75">
              fyg<span className="italic text-[#eae8e3]/55">.</span>
            </span>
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
