import { Session, User } from '@supabase/supabase-js';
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
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  created_at: string;
  updated_at: string;
}

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export interface AuthPromptState {
  isOpen: boolean;
  mode: AuthMode;
  reason: string | null;
}

interface AuthResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  authPrompt: AuthPromptState;
  openAuthModal: (mode?: AuthMode, reason?: string) => void;
  closeAuthModal: () => void;
  setAuthModalMode: (mode: AuthMode) => void;
  /**
   * Returns true if authenticated; otherwise opens the FYG sign-in prompt
   * with a concise reason and returns false.
   */
  requireAuth: (reason?: string) => boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (params: {
    email: string;
    password: string;
    username: string;
    displayName?: string;
  }) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: {
    username: string;
    display_name: string;
    bio: string;
    avatar_url?: string | null;
  }) => Promise<{ error: string | null }>;
  uploadAvatar: (file: File) => Promise<{ url: string | null; error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const clean = normalizeUsername(raw);
  if (!USERNAME_RE.test(clean)) {
    return 'Username must be 3–24 characters (lowercase letters, numbers, underscores only).';
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [authPrompt, setAuthPrompt] = useState<AuthPromptState>({
    isOpen: false,
    mode: 'login',
    reason: null,
  });
  const activeUidRef = useRef<string | null>(null);

  const loadProfile = useCallback(async (uid: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url, bio, created_at, updated_at')
      .eq('id', uid)
      .maybeSingle();

    if (activeUidRef.current !== uid) return;
    if (!error && data) {
      setProfile(data as UserProfile);
    } else if (error) {
      console.warn('[FYG Auth] Failed to load profile:', error.code, error.message);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    let deferredTimer: number | null = null;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const uid = data.session?.user?.id ?? null;
      activeUidRef.current = uid;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (uid) {
        loadProfile(uid).finally(() => {
          if (mounted) setIsLoading(false);
        });
      } else {
        setIsLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      const uid = nextSession?.user?.id ?? null;
      activeUidRef.current = uid;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (deferredTimer !== null) {
        window.clearTimeout(deferredTimer);
        deferredTimer = null;
      }
      if (uid) {
        // Defer PostgREST profile fetch outside the auth callback to avoid lock contention
        deferredTimer = window.setTimeout(() => {
          deferredTimer = null;
          if (mounted && activeUidRef.current === uid) {
            void loadProfile(uid);
          }
        }, 0);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      if (deferredTimer !== null) window.clearTimeout(deferredTimer);
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const openAuthModal = useCallback((mode: AuthMode = 'login', reason?: string) => {
    setAuthPrompt({ isOpen: true, mode, reason: reason ?? null });
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthPrompt((prev) => ({ ...prev, isOpen: false, reason: null }));
  }, []);

  const setAuthModalMode = useCallback((mode: AuthMode) => {
    setAuthPrompt((prev) => ({ ...prev, mode }));
  }, []);

  const requireAuth = useCallback(
    (reason?: string): boolean => {
      if (user) return true;
      openAuthModal('login', reason ?? 'Sign in to save games and personalize your library.');
      return false;
    },
    [openAuthModal, user]
  );

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.' };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message };
    closeAuthModal();
    return { error: null };
  }, [closeAuthModal]);

  const signUp = useCallback(
    async (params: {
      email: string;
      password: string;
      username: string;
      displayName?: string;
    }): Promise<AuthResult> => {
      if (!supabase) {
        return { error: 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.' };
      }

      const cleanUsername = normalizeUsername(params.username);
      const usernameError = validateUsername(cleanUsername);
      if (usernameError) return { error: usernameError };

      const { data, error } = await supabase.auth.signUp({
        email: params.email.trim(),
        password: params.password,
        options: {
          emailRedirectTo: `${window.location.origin}/profile`,
          data: {
            username: cleanUsername,
            display_name: (params.displayName ?? '').trim() || cleanUsername,
          },
        },
      });

      if (error) return { error: error.message };

      // When email confirmation is enabled, Supabase returns an empty identities array
      // for already-registered emails instead of exposing an error.
      if (
        data.user &&
        !data.session &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        return {
          error: 'An account with this email may already exist. Try signing in instead.',
        };
      }

      const needsEmailConfirmation = Boolean(data.user && !data.session);
      if (!needsEmailConfirmation) {
        closeAuthModal();
      }
      return { error: null, needsEmailConfirmation };
    },
    [closeAuthModal]
  );

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return {
        error:
          'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.',
      };
    }
    const cleanEmail = email.trim();
    if (!cleanEmail) return { error: 'Enter your email address first.' };
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/auth?mode=reset`,
    });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthResult> => {
      if (!supabase) {
        return {
          error:
            'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.',
        };
      }
      if (newPassword.length < 6) {
        return { error: 'Password must be at least 6 characters.' };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message };
      setIsPasswordRecovery(false);
      closeAuthModal();
      return { error: null };
    },
    [closeAuthModal]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setProfile(null);
    setIsPasswordRecovery(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user.id);
  }, [loadProfile, user]);

  const updateProfile = useCallback(
    async (patch: {
      username: string;
      display_name: string;
      bio: string;
      avatar_url?: string | null;
    }): Promise<{ error: string | null }> => {
      if (!supabase || !user) return { error: 'You must be signed in to edit your profile.' };

      const cleanUsername = normalizeUsername(patch.username);
      const usernameError = validateUsername(cleanUsername);
      if (usernameError) return { error: usernameError };

      if (patch.bio.length > 280) {
        return { error: 'Bio must be 280 characters or fewer.' };
      }

      const payload: Record<string, string | null> = {
        username: cleanUsername,
        display_name: patch.display_name.trim(),
        bio: patch.bio.trim(),
      };
      if (patch.avatar_url !== undefined) {
        payload.avatar_url = patch.avatar_url;
      }

      const { data, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', user.id)
        .select('id, username, display_name, avatar_url, bio, created_at, updated_at')
        .single();

      if (error) {
        if (error.code === '23505') {
          return { error: 'That username is already taken. Try another.' };
        }
        return { error: error.message };
      }

      setProfile(data as UserProfile);
      return { error: null };
    },
    [user]
  );

  const uploadAvatar = useCallback(
    async (file: File): Promise<{ url: string | null; error: string | null }> => {
      if (!supabase || !user) return { url: null, error: 'You must be signed in.' };
      if (!file.type.startsWith('image/')) {
        return { url: null, error: 'Please select a valid image file.' };
      }
      if (file.size > 2 * 1024 * 1024) {
        return { url: null, error: 'Avatar image must be 2 MB or smaller.' };
      }

      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${user.id}/avatar-${Date.now()}.${ext || 'png'}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type });

      if (uploadError) {
        return { url: null, error: uploadError.message };
      }

      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      return { url: data.publicUrl, error: null };
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      isLoading,
      isConfigured: isSupabaseConfigured,
      isPasswordRecovery,
      authPrompt,
      openAuthModal,
      closeAuthModal,
      setAuthModalMode,
      requireAuth,
      signIn,
      signUp,
      requestPasswordReset,
      updatePassword,
      signOut,
      refreshProfile,
      updateProfile,
      uploadAvatar,
    }),
    [
      user,
      session,
      profile,
      isLoading,
      isPasswordRecovery,
      authPrompt,
      openAuthModal,
      closeAuthModal,
      setAuthModalMode,
      requireAuth,
      signIn,
      signUp,
      requestPasswordReset,
      updatePassword,
      signOut,
      refreshProfile,
      updateProfile,
      uploadAvatar,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
