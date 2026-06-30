import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './env';

let client: SupabaseClient | null = null;

/** Returns null when Supabase isn't configured — callers must treat that as "sync unavailable". */
export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/**
 * v1 auth: one anonymous Supabase user per device, created once and persisted.
 * Good enough to scope row-level security; a real account system can replace
 * this later without changing the sync code (owner_id stays the same shape).
 */
export async function ensureSignedIn(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;

  const { data: existing } = await supabase.auth.getSession();
  if (existing.session?.user) return existing.session.user.id;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    console.warn('Supabase anonymous sign-in failed', error);
    return null;
  }
  return data.user.id;
}
