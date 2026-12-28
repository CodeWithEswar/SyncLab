import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ApiConfig } from '../../env.js';

/**
 * Creates a stateless, user-scoped Supabase client using the publishable key
 * and a verified bearer access token so PostgreSQL RLS enforces row access.
 */
export function createUserSupabaseClient(config: ApiConfig, accessToken?: string): SupabaseClient {
  if (!config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('Supabase URL and publishable key are not configured.');
  }

  return createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(accessToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        }
      : {}),
  });
}

/**
 * Creates a privileged server-only Supabase client when SUPABASE_SECRET_KEY
 * is explicitly configured (e.g., writing server-observed security events).
 * Never pass this client to unauthenticated or unauthorized paths.
 */
export function createPrivilegedSupabaseClient(config: ApiConfig): SupabaseClient | null {
  if (!config.SUPABASE_URL || !config.SUPABASE_SECRET_KEY) {
    return null;
  }

  return createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
