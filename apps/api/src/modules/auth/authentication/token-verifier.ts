import type { SupabaseClient } from '@supabase/supabase-js';

export interface VerifiedIdentity {
  readonly userId: string;
  readonly identityProvider: string;
  readonly displayNameHint: string | null;
  readonly avatarUrlHint: string | null;
  /** Verified provider email — used strictly server-side for email-bound invitation acceptance. */
  readonly email: string | null;
}

export type TokenVerificationResult =
  | { readonly ok: true; readonly identity: VerifiedIdentity }
  | { readonly ok: false; readonly reason: 'invalid_token' | 'expired_token' | 'unavailable' };

/**
 * Adapter interface isolating authentication verification from route logic
 * and enabling deterministic mocked tests without production credentials.
 */
export interface TokenVerifier {
  verifyAccessToken: (accessToken: string) => Promise<TokenVerificationResult>;
}

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Official Supabase Auth token verifier calling `auth.getUser(token)`.
 * Supports Supabase signing-key rotation and never trusts decoded unverified payloads.
 */
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  public async verifyAccessToken(accessToken: string): Promise<TokenVerificationResult> {
    try {
      const { data, error } = await this.client.auth.getUser(accessToken);
      if (error || !data.user) {
        const message = (error?.message ?? '').toLowerCase();
        if (message.includes('expired')) {
          return { ok: false, reason: 'expired_token' };
        }
        return { ok: false, reason: 'invalid_token' };
      }

      const appMeta = data.user.app_metadata as Record<string, unknown> | undefined;
      const userMeta = data.user.user_metadata as Record<string, unknown> | undefined;
      const provider = typeof appMeta?.['provider'] === 'string' ? appMeta['provider'] : 'unknown';

      const rawName =
        typeof userMeta?.['full_name'] === 'string'
          ? userMeta['full_name']
          : typeof userMeta?.['name'] === 'string'
            ? userMeta['name']
            : null;

      return {
        ok: true,
        identity: {
          userId: data.user.id,
          identityProvider: provider,
          displayNameHint: rawName ? rawName.trim().slice(0, 80) : null,
          avatarUrlHint: safeHttpsUrl(userMeta?.['avatar_url']),
          email:
            typeof data.user.email === 'string' && data.user.email_confirmed_at
              ? data.user.email.trim().toLowerCase()
              : null,
        },
      };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }
}
