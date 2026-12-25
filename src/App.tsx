import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { SearchOverlay } from './components/SearchOverlay';
import { ShelfDrawer } from './components/ShelfDrawer';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CatalogueProvider, useCatalogue } from './context/CatalogueContext';
import { LibraryProvider, useLibrary } from './context/LibraryContext';
import { HomePage } from './pages/HomePage';
import { trackPageVisit } from './lib/visitTracker';
import { Game } from './types/game';

const loadCollections = () => import('./pages/CollectionsPage');
const loadDeals = () => import('./pages/DealsPage');
const loadGameDetail = () => import('./pages/GameDetailPage');
const loadPersonalShelf = () => import('./pages/PersonalShelfPage');
const loadTasteMap = () => import('./pages/TasteMapPage');
const loadAuth = () => import('./pages/AuthPage');
const loadProfile = () => import('./pages/ProfilePage');
const loadAdminDashboard = () => import('./pages/AdminDashboardPage');

const CollectionsPage = lazy(() =>
  loadCollections().then((m) => ({ default: m.CollectionsPage }))
);
const DealsPage = lazy(() =>
  loadDeals().then((m) => ({ default: m.DealsPage }))
);
const GameDetailPage = lazy(() =>
  loadGameDetail().then((m) => ({ default: m.GameDetailPage }))
);
const PersonalShelfPage = lazy(() =>
  loadPersonalShelf().then((m) => ({ default: m.PersonalShelfPage }))
);
const TasteMapPage = lazy(() =>
  loadTasteMap().then((m) => ({ default: m.TasteMapPage }))
);
const AuthPage = lazy(() =>
  loadAuth().then((m) => ({ default: m.AuthPage }))
);
const ProfilePage = lazy(() =>
  loadProfile().then((m) => ({ default: m.ProfilePage }))
);
const AdminDashboardPage = lazy(() =>
  loadAdminDashboard().then((m) => ({ default: m.AdminDashboardPage }))
);

const ROUTE_PREFETCH: Record<string, () => Promise<unknown>> = {
  '/collections': loadCollections,
  '/taste-map': loadTasteMap,
  '/deals': loadDeals,
  '/shelf': loadPersonalShelf,
  '/auth': loadAuth,
  '/profile': loadProfile,
};

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);
  const { entries } = useLibrary();
  const { games } = useCatalogue();
  const { authPrompt } = useAuth();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShelfOpen, setIsShelfOpen] = useState(false);
  const [hasOpenedSearch, setHasOpenedSearch] = useState(false);
  const [hasOpenedShelf, setHasOpenedShelf] = useState(false);

  const wishlistCount = useMemo(
    () => Object.values(entries).filter((e) => e.status === 'want_to_play').length,
    [entries]
  );

  const handlePrefetchRoute = useCallback((path: string) => {
    const loader = ROUTE_PREFETCH[path];
    if (loader) void loader();
  }, []);

  const handleOpenSearch = useCallback(() => {
    setHasOpenedSearch(true);
    setIsSearchOpen(true);
  }, []);

  const handleOpenShelf = useCallback(() => {
    setHasOpenedShelf(true);
    setIsShelfOpen(true);
  }, []);

  // Prefetch lazy route chunks quickly after first paint so page switches are instant
  useEffect(() => {
    const prefetch = () => {
      void loadCollections();
      void loadTasteMap();
      void loadDeals();
      void loadGameDetail();
      void loadPersonalShelf();
      void loadAuth();
      void loadProfile();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 450 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 250);
    return () => window.clearTimeout(timer);
  }, []);

  // Scroll to top instantly when navigating between distinct pages, while letting
  // /collections restore its own position when returning from /games/:slug.
  useEffect(() => {
    trackPageVisit(location.pathname);

    const prev = prevPathRef.current;
    prevPathRef.current = location.pathname;
    if (prev === location.pathname) return;

    const returningToCollections =
      location.pathname === '/collections' && prev.startsWith('/games/');
    if (!returningToCollections) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [location.pathname]);

  // Global shortcut: '/' or Cmd/Ctrl + K opens minimal search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleOpenSearch();
      } else if (!isTyping && e.key === '/' && !isShelfOpen) {
        e.preventDefault();
        handleOpenSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleOpenSearch, isShelfOpen]);

  const handleSelectGame = useCallback(
    (game: Game) => {
      navigate(`/games/${game.id}`);
    },
    [navigate]
  );

  const isModalOpen = isSearchOpen || isShelfOpen || authPrompt.isOpen;

  return (
    <div className="relative min-h-screen bg-[#080809] text-[#eae8e3]">
      {/* Barely perceptible archival surface grain */}
      <div className="grain-overlay" aria-hidden="true" />

      <Navbar
        wishlistCount={wishlistCount}
        onOpenSearch={handleOpenSearch}
        onOpenShelf={handleOpenShelf}
        onPrefetchRoute={handlePrefetchRoute}
      />

      <Suspense fallback={<main className="min-h-screen bg-[#080809]" />}>
        <Routes>
          <Route path="/" element={<HomePage isModalOpen={isModalOpen} />} />
          <Route path="/discover" element={<Navigate to="/taste-map" replace />} />
          <Route
            path="/collections"
            element={<CollectionsPage isModalOpen={isModalOpen} />}
          />
          <Route path="/taste-map" element={<TasteMapPage />} />
          <Route path="/deals" element={<DealsPage />} />
          <Route path="/shelf" element={<PersonalShelfPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/games/:slug" element={<GameDetailPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>

      <Footer />

      {hasOpenedSearch && (
        <SearchOverlay
          isOpen={isSearchOpen}
          games={games}
          onClose={() => setIsSearchOpen(false)}
          onSelectGame={handleSelectGame}
        />
      )}

      {hasOpenedShelf && (
        <ShelfDrawer
          isOpen={isShelfOpen}
          games={games}
          onClose={() => setIsShelfOpen(false)}
          onSelectGame={handleSelectGame}
        />
      )}

      <AuthModal />
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <CatalogueProvider>
            <LibraryProvider>
              <BrowserRouter>
                <AppShell />
              </BrowserRouter>
            </LibraryProvider>
          </CatalogueProvider>
        </AuthProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}

export default App;
