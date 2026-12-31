/**
 * Centralized short-lived continuation storage for workspace invitation
 * onboarding across Google OAuth PKCE redirects and page refreshes.
 *
 * Uses `sessionStorage` exclusively (never `localStorage`) with a 30-minute TTL.
 */
const INVITATION_CONTINUATION_KEY = 'synclab-pending-invite-continuation';
const CONTINUATION_TTL_MS = 30 * 60 * 1000;

export type InvitationIntendedAction = 'accept' | 'decline';

export interface InvitationContinuation {
  readonly token: string;
  readonly action?: InvitationIntendedAction | undefined;
  readonly workspaceName?: string | undefined;
  readonly workspaceSlug?: string | undefined;
  readonly createdAt: number;
}

export function saveInvitationContinuation(input: {
  readonly token: string;
  readonly action?: InvitationIntendedAction | undefined;
  readonly workspaceName?: string | undefined;
  readonly workspaceSlug?: string | undefined;
}): void {
  if (typeof window === 'undefined' || !input.token) return;
  const payload: InvitationContinuation = {
    token: input.token,
    action: input.action,
    workspaceName: input.workspaceName?.slice(0, 80),
    workspaceSlug: input.workspaceSlug?.slice(0, 64),
    createdAt: Date.now(),
  };
  try {
    window.sessionStorage.setItem(INVITATION_CONTINUATION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function readInvitationContinuation(): InvitationContinuation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(INVITATION_CONTINUATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<InvitationContinuation> | null;
    if (!parsed || typeof parsed.token !== 'string' || parsed.token.length === 0) {
      clearInvitationContinuation();
      return null;
    }
    if (
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > CONTINUATION_TTL_MS
    ) {
      clearInvitationContinuation();
      return null;
    }
    return {
      token: parsed.token,
      action: parsed.action === 'accept' || parsed.action === 'decline' ? parsed.action : undefined,
      workspaceName: typeof parsed.workspaceName === 'string' ? parsed.workspaceName : undefined,
      workspaceSlug: typeof parsed.workspaceSlug === 'string' ? parsed.workspaceSlug : undefined,
      createdAt: parsed.createdAt,
    };
  } catch {
    clearInvitationContinuation();
    return null;
  }
}

export function clearInvitationContinuation(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(INVITATION_CONTINUATION_KEY);
  } catch {
    // Ignore storage access errors.
  }
}
