import { supabase } from './supabase';

const SESSION_KEY = 'fyg_visit_sid_v1';

function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return 'anon';
  }
}

function getExternalReferrerHost(): string | null {
  try {
    if (!document.referrer) return null;
    const refUrl = new URL(document.referrer);
    if (refUrl.host === window.location.host) return null;
    return refUrl.host;
  } catch {
    return null;
  }
}

let lastTrackedPath = '';
let lastTrackedAt = 0;

/**
 * Records an anonymous, cookie-free page view via Supabase RPC.
 * Silently no-ops if RPC 0005 hasn't been installed yet or on /admin routes.
 */
export function trackPageVisit(pathname: string): void {
  if (!supabase || typeof window === 'undefined') return;
  if (pathname.startsWith('/admin')) return;

  const now = Date.now();
  // Dedupe rapid double-mounts (e.g. React StrictMode in dev)
  if (pathname === lastTrackedPath && now - lastTrackedAt < 2000) return;
  lastTrackedPath = pathname;
  lastTrackedAt = now;

  const session = getSessionId();
  const referrer = getExternalReferrerHost();

  void Promise.resolve(
    supabase.rpc('record_page_visit', {
      p_session: session,
      p_path: pathname,
      p_referrer: referrer,
    })
  ).catch(() => {
    // Ignore errors silently so tracking never affects user browsing
  });
}
