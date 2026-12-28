import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { WebConfig } from '../../env';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

/**
 * Returns the single shared browser Supabase client configured for PKCE OAuth,
 * or `null` when public Supabase environment variables are not configured.
 *
 * Security note: Browser-managed SPA sessions are accessible to page JS, so
 * strict XSS prevention and CSP are mandatory. Never store secret keys here.
 */
export function getSupabaseBrowserClient(config: WebConfig): SupabaseClient | null {
  if (!config.VITE_SUPABASE_URL || !config.VITE_SUPABASE_PUBLISHABLE_KEY) {
    return null;
  }

  const cacheKey = `${config.VITE_SUPABASE_URL}::${config.VITE_SUPABASE_PUBLISHABLE_KEY}`;
  if (cachedClient && cachedKey === cacheKey) {
    return cachedClient;
  }

  cachedClient = createClient(config.VITE_SUPABASE_URL, config.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedKey = cacheKey;
  return cachedClient;
}
