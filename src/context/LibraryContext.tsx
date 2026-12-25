import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';
import {
  CustomCollection,
  LibraryState,
  RegionCode,
  ShelfStatus,
  UserGameEntry,
} from '../types/game';
import { useAuth } from './AuthContext';

const LEGACY_STORAGE_KEY = 'fyg_library_v3';
const PREFS_STORAGE_KEY = 'fyg_prefs_v1';
const USER_CACHE_PREFIX = 'fyg_user_lib_v1_';

function readUserCache(
  uid: string
): Pick<LibraryState, 'entries' | 'customCollections' | 'seedGameIds'> | null {
  try {
    const raw = window.localStorage.getItem(`${USER_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<
      Pick<LibraryState, 'entries' | 'customCollections' | 'seedGameIds'>
    >;
    if (!parsed || typeof parsed.entries !== 'object') return null;
    return {
      entries: parsed.entries ?? {},
      customCollections: Array.isArray(parsed.customCollections)
        ? parsed.customCollections
        : [],
      seedGameIds: Array.isArray(parsed.seedGameIds) ? parsed.seedGameIds : [],
    };
  } catch {
    return null;
  }
}

function writeUserCache(
  uid: string,
  payload: Pick<LibraryState, 'entries' | 'customCollections' | 'seedGameIds'>
): void {
  try {
    window.localStorage.setItem(`${USER_CACHE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function clearUserCache(uid: string | null): void {
  if (!uid) return;
  try {
    window.localStorage.removeItem(`${USER_CACHE_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}

interface UserPrefs {
  region: RegionCode;
  onboardingDismissed: boolean;
}

interface DbUserGameRow {
  game_slug: string;
  status: ShelfStatus;
  is_favourite: boolean;
  personal_rating: number | null;
  personal_note: string;
  added_at: string;
  updated_at: string;
}

interface DbCollectionRow {
  id: string;
  title: string;
  description: string;
  created_at: string;
  updated_at: string;
}

interface DbCollectionGameRow {
  collection_id: string;
  game_slug: string;
  position: number;
}

interface DbSeedRow {
  game_slug: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function clampNote(note: string): string {
  return note.length > 2000 ? note.slice(0, 2000) : note;
}

function clampTitle(title: string): string {
  const clean = title.trim() || 'Untitled Shelf';
  return clean.length > 80 ? clean.slice(0, 80) : clean;
}

function clampDesc(desc: string): string {
  const clean = desc.trim();
  return clean.length > 300 ? clean.slice(0, 300) : clean;
}

function loadPrefs(): UserPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPrefs>;
      return {
        region: parsed.region === 'US' ? 'US' : 'IN',
        onboardingDismissed: Boolean(parsed.onboardingDismissed),
      };
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<LibraryState>;
      return {
        region: legacy.region === 'US' ? 'US' : 'IN',
        onboardingDismissed: Boolean(legacy.onboardingDismissed),
      };
    }
  } catch {
    // Ignore storage read failures
  }
  return { region: 'IN', onboardingDismissed: false };
}

function savePrefs(prefs: UserPrefs): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function readLegacyLibrary(): Partial<LibraryState> | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LibraryState>;
    if (!parsed || typeof parsed !== 'object') return null;
    const entryCount =
      parsed.entries && typeof parsed.entries === 'object'
        ? Object.keys(parsed.entries).length
        : 0;
    const colCount = Array.isArray(parsed.customCollections)
      ? parsed.customCollections.length
      : 0;
    if (entryCount === 0 && colCount === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function countLegacyItems(legacy: Partial<LibraryState> | null): number {
  if (!legacy) return 0;
  const entryCount =
    legacy.entries && typeof legacy.entries === 'object'
      ? Object.keys(legacy.entries).length
      : 0;
  const colCount = Array.isArray(legacy.customCollections)
    ? legacy.customCollections.length
    : 0;
  return entryCount + colCount;
}

function emptyUserData(): Pick<LibraryState, 'entries' | 'customCollections' | 'seedGameIds'> {
  return { entries: {}, customCollections: [], seedGameIds: [] };
}

interface LibraryContextValue {
  entries: Record<string, UserGameEntry>;
  savedIds: Set<string>;
  customCollections: CustomCollection[];
  seedGameIds: string[];
  onboardingDismissed: boolean;
  region: RegionCode;
  libraryLoading: boolean;
  isSyncing: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  legacyLocalCount: number;
  importLegacyLocalLibrary: () => Promise<void>;
  dismissLegacyLocalLibrary: () => void;
  isInShelf: (gameId: string) => boolean;
  getEntry: (gameId: string) => UserGameEntry | undefined;
  toggleSave: (gameId: string, defaultStatus?: ShelfStatus) => void;
  setStatus: (gameId: string, status: ShelfStatus) => void;
  toggleFavourite: (gameId: string) => void;
  setPersonalRating: (gameId: string, rating: number | null) => void;
  setPersonalNote: (gameId: string, note: string) => void;
  flushPendingNotes: (gameId?: string) => void;
  removeFromShelf: (gameId: string) => void;
  createCustomCollection: (
    title: string,
    description: string,
    gameIds?: string[]
  ) => CustomCollection;
  deleteCustomCollection: (collectionId: string) => void;
  renameCustomCollection: (
    collectionId: string,
    title: string,
    description: string
  ) => void;
  toggleGameInCollection: (collectionId: string, gameId: string) => void;
  setSeedGameIds: (ids: string[]) => void;
  toggleSeedGame: (gameId: string) => void;
  dismissOnboarding: () => void;
  setRegion: (region: RegionCode) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user, requireAuth, isLoading: authLoading } = useAuth();

  const [prefs, setPrefs] = useState<UserPrefs>(loadPrefs);
  const [data, setData] = useState(emptyUserData);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [pendingWrites, setPendingWrites] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [legacyLocalCount, setLegacyLocalCount] = useState<number>(() =>
    countLegacyItems(readLegacyLibrary())
  );

  const activeUserIdRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const dataRef = useRef(data);
  const noteTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    dataRef.current = data;
    const uid = user?.id ?? null;
    if (uid && activeUserIdRef.current === uid && !libraryLoading) {
      writeUserCache(uid, data);
    }
  }, [data, libraryLoading, user?.id]);

  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  const clearNoteTimers = useCallback(() => {
    noteTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    noteTimersRef.current.clear();
  }, []);

  useEffect(() => clearNoteTimers, [clearNoteTimers]);

  const trackWrite = useCallback(async (op: () => Promise<{ error: { message: string } | null }>) => {
    setPendingWrites((n) => n + 1);
    try {
      const { error } = await op();
      if (error) {
        setSyncError(error.message);
      } else if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('fyg:library-changed'));
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to sync library change.');
    } finally {
      setPendingWrites((n) => Math.max(0, n - 1));
    }
  }, []);

  const loadUserLibrary = useCallback(
    async (uid: string, silent = false) => {
      if (!supabase) return;
      const seq = ++loadSeqRef.current;
      if (!silent) setLibraryLoading(true);
      setSyncError(null);

      try {
        const [gamesRes, colsRes, colGamesRes, seedsRes] = await Promise.all([
          supabase
            .from('user_games')
            .select(
              'game_slug, status, is_favourite, personal_rating, personal_note, added_at, updated_at'
            )
            .eq('user_id', uid),
          supabase
            .from('custom_collections')
            .select('id, title, description, created_at, updated_at')
            .eq('user_id', uid)
            .order('created_at', { ascending: true }),
          supabase
            .from('collection_games')
            .select('collection_id, game_slug, position')
            .eq('user_id', uid)
            .order('position', { ascending: true }),
          supabase.from('user_seed_games').select('game_slug').eq('user_id', uid),
        ]);

        if (seq !== loadSeqRef.current || activeUserIdRef.current !== uid) return;

        const firstErr =
          gamesRes.error ?? colsRes.error ?? colGamesRes.error ?? seedsRes.error;
        if (firstErr) {
          setSyncError(firstErr.message);
          return;
        }

        const nextEntries: Record<string, UserGameEntry> = {};
        for (const row of (gamesRes.data ?? []) as DbUserGameRow[]) {
          nextEntries[row.game_slug] = {
            gameId: row.game_slug,
            status: row.status,
            isFavourite: Boolean(row.is_favourite),
            personalRating: row.personal_rating,
            personalNote: row.personal_note ?? '',
            addedAt: row.added_at,
            updatedAt: row.updated_at,
          };
        }

        const gamesByCol = new Map<string, string[]>();
        for (const row of (colGamesRes.data ?? []) as DbCollectionGameRow[]) {
          const list = gamesByCol.get(row.collection_id) ?? [];
          list.push(row.game_slug);
          gamesByCol.set(row.collection_id, list);
        }

        const nextCollections: CustomCollection[] = (
          (colsRes.data ?? []) as DbCollectionRow[]
        ).map((col) => ({
          id: col.id,
          title: col.title,
          description: col.description ?? '',
          gameIds: gamesByCol.get(col.id) ?? [],
          createdAt: col.created_at,
          updatedAt: col.updated_at,
        }));

        const nextSeeds = ((seedsRes.data ?? []) as DbSeedRow[]).map((s) => s.game_slug);

        const nextData = {
          entries: nextEntries,
          customCollections: nextCollections,
          seedGameIds: nextSeeds,
        };
        dataRef.current = nextData;
        setData(nextData);
        writeUserCache(uid, nextData);
      } catch (err) {
        if (seq === loadSeqRef.current) {
          setSyncError(
            err instanceof Error ? err.message : 'Unable to load your library.'
          );
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setLibraryLoading(false);
        }
      }
    },
    []
  );

  // Isolate user data cleanly whenever auth identity changes (login, logout, account switch)
  useEffect(() => {
    if (authLoading) return;
    const nextUid = user?.id ?? null;

    if (activeUserIdRef.current !== nextUid) {
      const prevUid = activeUserIdRef.current;
      clearNoteTimers();
      activeUserIdRef.current = nextUid;
      setSyncError(null);

      // Clear previous user's cache immediately on logout / account switch for strict isolation
      if (prevUid && prevUid !== nextUid) {
        clearUserCache(prevUid);
      }

      if (nextUid && supabase) {
        const cached = readUserCache(nextUid);
        if (cached) {
          // Paint cached library instantly on frame 1; refresh silently from Supabase below
          dataRef.current = cached;
          setData(cached);
          setLibraryLoading(false);
        } else {
          const cleared = emptyUserData();
          dataRef.current = cleared;
          setData(cleared);
        }
        setLegacyLocalCount(countLegacyItems(readLegacyLibrary()));
        void loadUserLibrary(nextUid, Boolean(cached));
      } else {
        const cleared = emptyUserData();
        dataRef.current = cleared;
        setData(cleared);
        loadSeqRef.current += 1;
        setLibraryLoading(false);
      }
    }
  }, [authLoading, clearNoteTimers, loadUserLibrary, user?.id]);

  const savedIds = useMemo(() => new Set(Object.keys(data.entries)), [data.entries]);

  const isInShelf = useCallback(
    (gameId: string) => Boolean(data.entries[gameId]),
    [data.entries]
  );

  const getEntry = useCallback(
    (gameId: string) => data.entries[gameId],
    [data.entries]
  );

  const persistEntry = useCallback(
    (uid: string, entry: UserGameEntry) => {
      if (!supabase) return;
      void trackWrite(async () => {
        const { error } = await supabase!.from('user_games').upsert(
          {
            user_id: uid,
            game_slug: entry.gameId,
            status: entry.status,
            is_favourite: entry.isFavourite,
            personal_rating: entry.personalRating,
            personal_note: clampNote(entry.personalNote),
            added_at: entry.addedAt,
          },
          { onConflict: 'user_id,game_slug' }
        );
        return { error };
      });
    },
    [trackWrite]
  );

  const applyEntryPatch = useCallback(
    (
      gameId: string,
      patch: Partial<UserGameEntry>,
      defaultStatus: ShelfStatus = 'want_to_play'
    ): UserGameEntry => {
      const ts = nowIso();
      const existing = dataRef.current.entries[gameId];
      const nextEntry: UserGameEntry = existing
        ? { ...existing, ...patch, updatedAt: ts }
        : {
            gameId,
            status: defaultStatus,
            isFavourite: false,
            personalRating: null,
            personalNote: '',
            ...patch,
            addedAt: ts,
            updatedAt: ts,
          };

      const nextData = {
        ...dataRef.current,
        entries: {
          ...dataRef.current.entries,
          [gameId]: nextEntry,
        },
      };
      dataRef.current = nextData;
      setData(nextData);
      return nextEntry;
    },
    []
  );

  const toggleSave = useCallback(
    (gameId: string, defaultStatus: ShelfStatus = 'want_to_play') => {
      if (!requireAuth('Sign in to save games to your Personal Shelf.')) return;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return;

      const existingTimer = noteTimersRef.current.get(gameId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        noteTimersRef.current.delete(gameId);
      }

      if (dataRef.current.entries[gameId]) {
        const nextEntries = { ...dataRef.current.entries };
        delete nextEntries[gameId];
        const nextData = { ...dataRef.current, entries: nextEntries };
        dataRef.current = nextData;
        setData(nextData);

        void trackWrite(async () => {
          const { error } = await supabase!
            .from('user_games')
            .delete()
            .eq('user_id', uid)
            .eq('game_slug', gameId);
          return { error };
        });
        return;
      }

      const nextEntry = applyEntryPatch(gameId, { status: defaultStatus }, defaultStatus);
      persistEntry(uid, nextEntry);
    },
    [applyEntryPatch, persistEntry, requireAuth, trackWrite]
  );

  const setStatus = useCallback(
    (gameId: string, status: ShelfStatus) => {
      if (!requireAuth('Sign in to update game statuses on your shelf.')) return;
      const uid = activeUserIdRef.current;
      if (!uid) return;
      // Games without a play status cannot carry a personal rating
      const patch: Partial<UserGameEntry> =
        status === 'want_to_play' || status === 'favourite'
          ? { status, personalRating: null }
          : { status };
      const nextEntry = applyEntryPatch(gameId, patch, status);
      persistEntry(uid, nextEntry);
    },
    [applyEntryPatch, persistEntry, requireAuth]
  );

  const toggleFavourite = useCallback(
    (gameId: string) => {
      if (!requireAuth('Sign in to mark games as favourites.')) return;
      const uid = activeUserIdRef.current;
      if (!uid) return;
      const existing = dataRef.current.entries[gameId];
      // Un-favouriting a favourite-only entry with no note/rating removes the empty row cleanly
      if (
        existing &&
        existing.isFavourite &&
        existing.status === 'favourite' &&
        !existing.personalNote.trim() &&
        existing.personalRating === null
      ) {
        const nextEntries = { ...dataRef.current.entries };
        delete nextEntries[gameId];
        const nextData = { ...dataRef.current, entries: nextEntries };
        dataRef.current = nextData;
        setData(nextData);
        if (!supabase) return;
        void trackWrite(async () => {
          const { error } = await supabase!
            .from('user_games')
            .delete()
            .eq('user_id', uid)
            .eq('game_slug', gameId);
          return { error };
        });
        return;
      }

      const nextEntry = applyEntryPatch(
        gameId,
        { isFavourite: existing ? !existing.isFavourite : true },
        'favourite'
      );
      persistEntry(uid, nextEntry);
    },
    [applyEntryPatch, persistEntry, requireAuth, trackWrite]
  );

  const setPersonalRating = useCallback(
    (gameId: string, rating: number | null) => {
      if (!requireAuth('Sign in to add personal ratings.')) return;
      const uid = activeUserIdRef.current;
      if (!uid) return;
      const existing = dataRef.current.entries[gameId];
      // Prevent rating a game that hasn't been played yet (missing, Want to Play, or Favourite only)
      if (!existing || existing.status === 'want_to_play' || existing.status === 'favourite') return;
      const cleanRating =
        rating === null ? null : Math.min(10, Math.max(1, Math.round(rating)));
      const nextEntry = applyEntryPatch(gameId, { personalRating: cleanRating });
      persistEntry(uid, nextEntry);
    },
    [applyEntryPatch, persistEntry, requireAuth]
  );

  const setPersonalNote = useCallback(
    (gameId: string, note: string) => {
      if (!requireAuth('Sign in to save personal notes.')) return;
      const uid = activeUserIdRef.current;
      if (!uid) return;
      const clamped = clampNote(note);
      applyEntryPatch(gameId, { personalNote: clamped });

      const prevTimer = noteTimersRef.current.get(gameId);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
      }

      const timerId = window.setTimeout(() => {
        noteTimersRef.current.delete(gameId);
        if (activeUserIdRef.current !== uid) return;
        const latest = dataRef.current.entries[gameId];
        if (!latest) return;
        persistEntry(uid, latest);
      }, 500);
      noteTimersRef.current.set(gameId, timerId);
    },
    [applyEntryPatch, persistEntry, requireAuth]
  );

  const flushPendingNotes = useCallback(
    (gameId?: string) => {
      const uid = activeUserIdRef.current;
      if (!uid) return;
      const targets = gameId
        ? noteTimersRef.current.has(gameId)
          ? [gameId]
          : []
        : Array.from(noteTimersRef.current.keys());

      for (const id of targets) {
        const timerId = noteTimersRef.current.get(id);
        if (timerId !== undefined) {
          window.clearTimeout(timerId);
          noteTimersRef.current.delete(id);
        }
        const latest = dataRef.current.entries[id];
        if (latest) {
          persistEntry(uid, latest);
        }
      }
    },
    [persistEntry]
  );

  // Flush any debounced note edits before tab hide or page refresh
  useEffect(() => {
    const onPageHide = () => flushPendingNotes();
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushPendingNotes();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [flushPendingNotes]);

  const removeFromShelf = useCallback(
    (gameId: string) => {
      if (!requireAuth('Sign in to manage your Personal Shelf.')) return;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return;

      const existingTimer = noteTimersRef.current.get(gameId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        noteTimersRef.current.delete(gameId);
      }

      if (!dataRef.current.entries[gameId]) return;
      const nextEntries = { ...dataRef.current.entries };
      delete nextEntries[gameId];
      const nextData = { ...dataRef.current, entries: nextEntries };
      dataRef.current = nextData;
      setData(nextData);

      void trackWrite(async () => {
        const { error } = await supabase!
          .from('user_games')
          .delete()
          .eq('user_id', uid)
          .eq('game_slug', gameId);
        return { error };
      });
    },
    [requireAuth, trackWrite]
  );

  const createCustomCollection = useCallback(
    (title: string, description: string, gameIds: string[] = []): CustomCollection => {
      const ts = nowIso();
      const col: CustomCollection = {
        id: makeUuid(),
        title: clampTitle(title),
        description: clampDesc(description),
        gameIds: Array.from(new Set(gameIds)),
        createdAt: ts,
        updatedAt: ts,
      };
      if (!requireAuth('Sign in to create custom collections.')) return col;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return col;

      const nextData = {
        ...dataRef.current,
        customCollections: [...dataRef.current.customCollections, col],
      };
      dataRef.current = nextData;
      setData(nextData);

      void trackWrite(async () => {
        const { error } = await supabase!.from('custom_collections').insert({
          id: col.id,
          user_id: uid,
          title: col.title,
          description: col.description,
        });
        if (error) return { error };

        if (col.gameIds.length > 0) {
          const rows = col.gameIds.map((slug, idx) => ({
            collection_id: col.id,
            user_id: uid,
            game_slug: slug,
            position: idx,
          }));
          const { error: itemErr } = await supabase!
            .from('collection_games')
            .insert(rows);
          if (itemErr) return { error: itemErr };
        }
        return { error: null };
      });

      return col;
    },
    [requireAuth, trackWrite]
  );

  const deleteCustomCollection = useCallback(
    (collectionId: string) => {
      if (!requireAuth('Sign in to manage custom collections.')) return;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return;

      const nextData = {
        ...dataRef.current,
        customCollections: dataRef.current.customCollections.filter(
          (c) => c.id !== collectionId
        ),
      };
      dataRef.current = nextData;
      setData(nextData);

      void trackWrite(async () => {
        const { error } = await supabase!
          .from('custom_collections')
          .delete()
          .eq('user_id', uid)
          .eq('id', collectionId);
        return { error };
      });
    },
    [requireAuth, trackWrite]
  );

  const renameCustomCollection = useCallback(
    (collectionId: string, title: string, description: string) => {
      if (!requireAuth('Sign in to edit custom collections.')) return;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return;

      const ts = nowIso();
      const existing = dataRef.current.customCollections.find(
        (c) => c.id === collectionId
      );
      if (!existing) return;

      const nextTitle = clampTitle(title || existing.title);
      const nextDesc = clampDesc(description);

      const nextData = {
        ...dataRef.current,
        customCollections: dataRef.current.customCollections.map((c) =>
          c.id === collectionId
            ? { ...c, title: nextTitle, description: nextDesc, updatedAt: ts }
            : c
        ),
      };
      dataRef.current = nextData;
      setData(nextData);

      void trackWrite(async () => {
        const { error } = await supabase!
          .from('custom_collections')
          .update({ title: nextTitle, description: nextDesc })
          .eq('user_id', uid)
          .eq('id', collectionId);
        return { error };
      });
    },
    [requireAuth, trackWrite]
  );

  const toggleGameInCollection = useCallback(
    (collectionId: string, gameId: string) => {
      if (!requireAuth('Sign in to edit custom collections.')) return;
      const uid = activeUserIdRef.current;
      if (!uid || !supabase) return;

      const col = dataRef.current.customCollections.find((c) => c.id === collectionId);
      if (!col) return;

      const exists = col.gameIds.includes(gameId);
      const nextGameIds = exists
        ? col.gameIds.filter((id) => id !== gameId)
        : [...col.gameIds, gameId];
      const ts = nowIso();

      const nextData = {
        ...dataRef.current,
        customCollections: dataRef.current.customCollections.map((c) =>
          c.id === collectionId ? { ...c, gameIds: nextGameIds, updatedAt: ts } : c
        ),
      };
      dataRef.current = nextData;
      setData(nextData);

      void trackWrite(async () => {
        if (exists) {
          const { error } = await supabase!
            .from('collection_games')
            .delete()
            .eq('user_id', uid)
            .eq('collection_id', collectionId)
            .eq('game_slug', gameId);
          return { error };
        }
        const { error } = await supabase!.from('collection_games').insert({
          collection_id: collectionId,
          user_id: uid,
          game_slug: gameId,
          position: col.gameIds.length,
        });
        return { error };
      });
    },
    [requireAuth, trackWrite]
  );

  const setSeedGameIds = useCallback(
    (ids: string[]) => {
      const nextSeeds = Array.from(new Set(ids)).slice(0, 10);
      const nextData = { ...dataRef.current, seedGameIds: nextSeeds };
      dataRef.current = nextData;
      setData(nextData);
      setPrefs((prev) => ({ ...prev, onboardingDismissed: true }));

      const uid = activeUserIdRef.current;
      if (uid && supabase) {
        void trackWrite(async () => {
          const { error: delErr } = await supabase!
            .from('user_seed_games')
            .delete()
            .eq('user_id', uid);
          if (delErr) return { error: delErr };
          if (nextSeeds.length === 0) return { error: null };
          const { error: insErr } = await supabase!.from('user_seed_games').insert(
            nextSeeds.map((slug) => ({ user_id: uid, game_slug: slug }))
          );
          return { error: insErr };
        });
      }
    },
    [trackWrite]
  );

  const toggleSeedGame = useCallback(
    (gameId: string) => {
      const prevSeeds = dataRef.current.seedGameIds;
      const exists = prevSeeds.includes(gameId);
      if (!exists && prevSeeds.length >= 10) return;

      const nextSeeds = exists
        ? prevSeeds.filter((id) => id !== gameId)
        : [...prevSeeds, gameId];
      const nextData = { ...dataRef.current, seedGameIds: nextSeeds };
      dataRef.current = nextData;
      setData(nextData);

      const uid = activeUserIdRef.current;
      if (uid && supabase) {
        void trackWrite(async () => {
          if (exists) {
            const { error } = await supabase!
              .from('user_seed_games')
              .delete()
              .eq('user_id', uid)
              .eq('game_slug', gameId);
            return { error };
          }
          const { error } = await supabase!.from('user_seed_games').insert({
            user_id: uid,
            game_slug: gameId,
          });
          return { error };
        });
      }
    },
    [trackWrite]
  );

  const dismissOnboarding = useCallback(() => {
    setPrefs((prev) => ({ ...prev, onboardingDismissed: true }));
  }, []);

  const setRegion = useCallback((region: RegionCode) => {
    setPrefs((prev) => ({ ...prev, region }));
  }, []);

  const clearSyncError = useCallback(() => {
    setSyncError(null);
  }, []);

  const dismissLegacyLocalLibrary = useCallback(() => {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    setLegacyLocalCount(0);
  }, []);

  const importLegacyLocalLibrary = useCallback(async () => {
    const uid = activeUserIdRef.current;
    if (!uid || !supabase) return;
    const legacy = readLegacyLibrary();
    if (!legacy) {
      setLegacyLocalCount(0);
      return;
    }

    setPendingWrites((n) => n + 1);
    setSyncError(null);

    try {
      const legacyEntries = legacy.entries ? Object.values(legacy.entries) : [];
      if (legacyEntries.length > 0) {
        const rows = legacyEntries.map((entry) => ({
          user_id: uid,
          game_slug: entry.gameId,
          status: entry.status,
          is_favourite: Boolean(entry.isFavourite),
          personal_rating:
            entry.personalRating === null
              ? null
              : Math.min(10, Math.max(1, Math.round(entry.personalRating))),
          personal_note: clampNote(entry.personalNote ?? ''),
          added_at: entry.addedAt || nowIso(),
        }));
        const { error } = await supabase
          .from('user_games')
          .upsert(rows, { onConflict: 'user_id,game_slug' });
        if (error) throw new Error(error.message);
      }

      const legacyCols = Array.isArray(legacy.customCollections)
        ? legacy.customCollections
        : [];
      for (const col of legacyCols) {
        const newId = makeUuid();
        const { error: colErr } = await supabase.from('custom_collections').insert({
          id: newId,
          user_id: uid,
          title: clampTitle(col.title),
          description: clampDesc(col.description ?? ''),
        });
        if (colErr) throw new Error(colErr.message);

        const uniqueGames = Array.from(new Set(col.gameIds ?? []));
        if (uniqueGames.length > 0) {
          const { error: itemErr } = await supabase.from('collection_games').insert(
            uniqueGames.map((slug, idx) => ({
              collection_id: newId,
              user_id: uid,
              game_slug: slug,
              position: idx,
            }))
          );
          if (itemErr) throw new Error(itemErr.message);
        }
      }

      const legacySeeds = Array.isArray(legacy.seedGameIds)
        ? Array.from(new Set(legacy.seedGameIds)).slice(0, 10)
        : [];
      if (legacySeeds.length > 0) {
        const { error: seedErr } = await supabase.from('user_seed_games').upsert(
          legacySeeds.map((slug) => ({ user_id: uid, game_slug: slug })),
          { onConflict: 'user_id,game_slug' }
        );
        if (seedErr) throw new Error(seedErr.message);
      }

      try {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
      setLegacyLocalCount(0);
      await loadUserLibrary(uid);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Unable to import local shelf data.'
      );
    } finally {
      setPendingWrites((n) => Math.max(0, n - 1));
    }
  }, [loadUserLibrary]);

  const value = useMemo<LibraryContextValue>(
    () => ({
      entries: data.entries,
      savedIds,
      customCollections: data.customCollections,
      seedGameIds: data.seedGameIds,
      onboardingDismissed: prefs.onboardingDismissed,
      region: prefs.region,
      libraryLoading,
      isSyncing: pendingWrites > 0,
      syncError,
      clearSyncError,
      legacyLocalCount,
      importLegacyLocalLibrary,
      dismissLegacyLocalLibrary,
      isInShelf,
      getEntry,
      toggleSave,
      setStatus,
      toggleFavourite,
      setPersonalRating,
      setPersonalNote,
      flushPendingNotes,
      removeFromShelf,
      createCustomCollection,
      deleteCustomCollection,
      renameCustomCollection,
      toggleGameInCollection,
      setSeedGameIds,
      toggleSeedGame,
      dismissOnboarding,
      setRegion,
    }),
    [
      data,
      savedIds,
      prefs,
      libraryLoading,
      pendingWrites,
      syncError,
      clearSyncError,
      legacyLocalCount,
      importLegacyLocalLibrary,
      dismissLegacyLocalLibrary,
      isInShelf,
      getEntry,
      toggleSave,
      setStatus,
      toggleFavourite,
      setPersonalRating,
      setPersonalNote,
      flushPendingNotes,
      removeFromShelf,
      createCustomCollection,
      deleteCustomCollection,
      renameCustomCollection,
      toggleGameInCollection,
      setSeedGameIds,
      toggleSeedGame,
      dismissOnboarding,
      setRegion,
    ]
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used within LibraryProvider');
  return ctx;
}
