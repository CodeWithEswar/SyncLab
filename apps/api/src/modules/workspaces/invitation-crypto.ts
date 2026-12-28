import { createHash, randomBytes } from 'node:crypto';

export const DEFAULT_INVITATION_TTL_HOURS = 72;

/**
 * Generates a cryptographically secure 256-bit invitation token.
 * Raw tokens are returned ONLY once on creation/reissue and never persisted or logged.
 */
export function generateInvitationToken(): {
  readonly rawToken: string;
  readonly tokenHash: string;
} {
  const rawToken = randomBytes(32).toString('base64url');
  return { rawToken, tokenHash: hashInvitationToken(rawToken) };
}

export function hashInvitationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
