// Public, client-safe Supabase config only. The anon key is designed to be
// shipped in the app — row-level security (see supabase/migrations) is what
// actually protects data, not secrecy of this key. NEVER put AI provider
// keys here; those live only in Supabase edge functions (§13).
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}
