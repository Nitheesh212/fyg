import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
// Ensure base URL is always the clean origin (strips accidental /rest/v1/ or trailing paths)
let supabaseUrl = '';
if (rawSupabaseUrl) {
  try {
    supabaseUrl = new URL(rawSupabaseUrl).origin;
  } catch {
    supabaseUrl = rawSupabaseUrl.replace(/\/+$/, '');
  }
}
const supabasePublicKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  ''
).trim();

/**
 * Public Supabase browser client.
 * Uses ONLY the public anon/publishable key — NEVER a service_role/secret key.
 * All table access is protected by PostgreSQL Row Level Security (RLS).
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublicKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublicKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'fyg_supabase_auth_v1',
      },
    })
  : null;
