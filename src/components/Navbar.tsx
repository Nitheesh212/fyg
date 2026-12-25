import { motion } from 'framer-motion';
import { Bookmark, Menu, Search, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  wishlistCount: number;
  onOpenSearch: () => void;
  onOpenShelf: () => void;
  onPrefetchRoute?: (path: string) => void;
}

const NAV_ITEMS = [
  { to: '/collections', label: 'Collections' },
  { to: '/taste-map', label: 'Taste Map' },
  { to: '/deals', label: 'Deals' },
];

export function Navbar({ wishlistCount, onOpenSearch, onOpenShelf, onPrefetchRoute }: NavbarProps) {
  const { user, profile } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const solidHeader = scrolled || mobileOpen || location.pathname !== '/';

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${
        solidHeader
          ? 'border-b border-[#eae8e3]/[0.08] bg-[#080809]/86 backdrop-blur-xl'
          : 'border-b border-transparent bg-gradient-to-b from-[#080809]/90 via-[#080809]/45 to-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 md:gap-6 md:px-8 lg:px-10 min-[1140px]:grid min-[1140px]:grid-cols-[1fr_auto_1fr]">
        {/* Wordmark */}
        <Link
          to="/"
          className="group flex shrink-0 items-baseline gap-2.5 justify-self-start focus-visible:outline-none"
          aria-label="fyg. Home"
        >
          <span className="font-serif text-[28px] leading-none tracking-[-0.03em] text-[#eae8e3] transition-opacity duration-300 group-hover:opacity-75">
            fyg<span className="italic text-[#eae8e3]/55">.</span>
          </span>
          <span className="hidden font-mono text-[10px] tracking-[0.18em] text-[#8e8d8a] uppercase min-[1140px]:inline">
            Archive
          </span>
        </Link>

        {/* Primary Navigation — left-oriented when space is tight, centered when spacious */}
        <nav
          aria-label="Primary"
          className="mr-auto hidden shrink-0 items-center gap-5 text-[12px] tracking-[0.04em] whitespace-nowrap md:flex lg:gap-7 min-[1140px]:mr-0 min-[1140px]:justify-self-center min-[1140px]:gap-8"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onMouseEnter={() => onPrefetchRoute?.(item.to)}
              onFocus={() => onPrefetchRoute?.(item.to)}
              className={({ isActive }) =>
                `relative py-1 transition-colors duration-300 focus-visible:outline-none ${
                  isActive
                    ? 'text-[#eae8e3]'
                    : 'text-[#8e8d8a] hover:text-[#eae8e3]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="navActiveDot"
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                      className="absolute inset-x-0 -bottom-0.5 h-[1px] bg-[#eae8e3]/80"
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Search, Wishlist & Mobile Toggle */}
        <div className="flex shrink-0 items-center gap-2.5 justify-self-end md:gap-3.5 lg:gap-5">
          <button
            type="button"
            onClick={onOpenSearch}
            className="group flex items-center gap-2 rounded-full border border-[#eae8e3]/[0.1] bg-[#101012]/70 px-3 py-1.5 text-[12px] text-[#8e8d8a] transition-all duration-300 hover:border-[#eae8e3]/[0.24] hover:text-[#eae8e3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/50 lg:gap-2.5 lg:px-3.5"
            aria-label="Open search"
          >
            <Search
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:scale-105"
              strokeWidth={1.6}
            />
            <span className="hidden lg:inline">Search</span>
            <kbd className="hidden rounded border border-[#eae8e3]/[0.12] px-1.5 py-0.5 font-mono text-[9px] leading-none text-[#787672] lg:inline">
              /
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenShelf}
            className="group flex items-center gap-2 text-[12px] tracking-[0.02em] text-[#8e8d8a] transition-colors duration-300 hover:text-[#eae8e3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#eae8e3]/50"
            aria-label={`Open wishlist (${wishlistCount} items)`}
          >
            <Bookmark
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:scale-105"
              strokeWidth={1.6}
              fill={wishlistCount > 0 ? 'currentColor' : 'none'}
            />
            <span className="hidden sm:inline">Wishlist</span>
            <span className="font-mono text-[11px] tabular-nums text-[#eae8e3]/80">
              {String(wishlistCount).padStart(2, '0')}
            </span>
          </button>

          {user ? (
            <Link
              to="/profile"
              onMouseEnter={() => onPrefetchRoute?.('/profile')}
              onFocus={() => onPrefetchRoute?.('/profile')}
              aria-label="Open member profile"
              className="hidden h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[#eae8e3]/[0.18] bg-[#141418] text-[12px] font-medium text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.4] md:flex"
            >
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name || profile.username}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-serif text-[14px]">
                  {(profile?.display_name || profile?.username || user.email || 'F')
                    .charAt(0)
                    .toUpperCase()}
                </span>
              )}
            </Link>
          ) : (
            <Link
              to="/auth"
              onMouseEnter={() => onPrefetchRoute?.('/auth')}
              onFocus={() => onPrefetchRoute?.('/auth')}
              className="hidden items-center gap-1.5 rounded-full border border-[#eae8e3]/[0.14] px-3.5 py-1.5 text-[12px] text-[#eae8e3] transition-colors hover:border-[#eae8e3]/[0.34] md:inline-flex"
            >
              <User className="h-3.5 w-3.5 text-[#8e8d8a]" strokeWidth={1.6} />
              <span>Sign in</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#eae8e3]/[0.1] text-[#8e8d8a] transition-colors hover:text-[#eae8e3] md:hidden"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? (
              <X className="h-4 w-4" strokeWidth={1.6} />
            ) : (
              <Menu className="h-4 w-4" strokeWidth={1.6} />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Sheet */}
      {mobileOpen && (
        <nav
          aria-label="Mobile"
          className="border-t border-[#eae8e3]/[0.07] bg-[#080809]/96 px-6 py-5 backdrop-blur-xl md:hidden"
        >
          <div className="flex flex-col gap-4">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `font-serif text-[26px] leading-none transition-colors ${
                    isActive ? 'text-[#eae8e3]' : 'text-[#8e8d8a]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              to="/shelf"
              className={({ isActive }) =>
                `mt-2 border-t border-[#eae8e3]/[0.08] pt-4 font-mono text-[11px] tracking-[0.14em] uppercase ${
                  isActive ? 'text-[#eae8e3]' : 'text-[#8e8d8a]'
                }`
              }
            >
              Manage Wishlist &amp; Library ({String(wishlistCount).padStart(2, '0')})
            </NavLink>
            <NavLink
              to={user ? '/profile' : '/auth'}
              className={({ isActive }) =>
                `font-mono text-[11px] tracking-[0.14em] uppercase ${
                  isActive ? 'text-[#eae8e3]' : 'text-[#8e8d8a]'
                }`
              }
            >
              {user ? `Profile · @${profile?.username || 'member'}` : 'Sign in / Register'}
            </NavLink>
          </div>
        </nav>
      )}
    </motion.header>
  );
}
