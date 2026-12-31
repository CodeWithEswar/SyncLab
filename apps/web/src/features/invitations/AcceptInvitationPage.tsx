import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Icon,
  SystemLoadingState,
  Timestamp,
  WorkspaceAvatar,
  useToast,
} from '@synclab/ui';
import { ROLE_DESCRIPTIONS, type AssignableRole } from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { AuthLayout } from '../auth/components/AuthLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  avatarConfigToPreferences,
  resolveWorkspaceAvatar,
} from '../workspaces/useWorkspaceAvatarPreferences';
import { ApiClientError, type InvitationSummaryDto, apiRequest } from '../workspaces/workspace-api';
import {
  clearInvitationContinuation,
  readInvitationContinuation,
  saveInvitationContinuation,
  type InvitationIntendedAction,
} from './invitation-continuation';

const ROLE_LABELS: Readonly<Record<AssignableRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

type PageState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly summary: InvitationSummaryDto }
  | { readonly kind: 'accepting'; readonly summary: InvitationSummaryDto }
  | { readonly kind: 'dismissed' }
  | { readonly kind: 'declined' }
  | { readonly kind: 'already_member'; readonly summary: InvitationSummaryDto }
  | {
      readonly kind: 'error';
      readonly code: string;
      readonly message: string;
      readonly summary?: InvitationSummaryDto | undefined;
    };

export interface AcceptInvitationPageProps {
  readonly config: WebConfig;
}

/**
 * Dedicated public invitation acceptance, dismissal, and verified decline page
 * (no dashboard sidebar, no parent route auth guard).
 * Supports both `/invitations/accept?token=...` and `/invite/:token`.
 *
 * Security & UX guarantees:
 * - Raw invitation tokens are stripped from the URL immediately via `history.replaceState`.
 * - Authentication continuation is created ONLY when the recipient explicitly clicks
 *   **Join workspace** / **Continue to join**.
 * - Unauthenticated or wrong-account recipients may **dismiss** an invitation locally
 *   without signing in, creating an account, mutating backend state, or leaving stale
 *   authentication continuations.
 * - Permanent **decline** runs strictly for verified authenticated recipients whose email
 *   matches the invitation (`POST /v1/invitations/decline`).
 */
export default function AcceptInvitationPage({ config }: AcceptInvitationPageProps) {
  const navigate = useNavigate();
  const params = useParams<{ token?: string }>();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { status: authStatus, accessMode, identity, getAccessToken, signOut } = useAuth();

  const capturedTokenRef = useRef<string | null>(null);
  const [intendedAction, setIntendedAction] = useState<InvitationIntendedAction | undefined>(
    undefined,
  );
  const [declineDialogOpen, setDeclineDialogOpen] = useState(false);
  const [declineBusy, setDeclineBusy] = useState(false);
  const [state, setState] = useState<PageState>({ kind: 'loading' });

  const isAuthenticated = accessMode === 'authenticated';

  const loadSummary = useCallback(
    async (inviteToken: string) => {
      setState({ kind: 'loading' });
      try {
        const res = await fetch(
          `${config.VITE_API_BASE_URL}/v1/invitations/summary?token=${encodeURIComponent(inviteToken)}`,
          { headers: { Accept: 'application/json' }, cache: 'no-store' },
        );
        const data: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const errObj =
            typeof data === 'object' && data !== null && 'error' in data
              ? (data.error as { code?: string })
              : null;
          const code = errObj?.code ?? 'INVITATION_INVALID';
          clearInvitationContinuation();
          setState({
            kind: 'error',
            code,
            message:
              res.status === 404 || code === 'INVITATION_INVALID'
                ? 'This invitation link is invalid or no longer available.'
                : 'Unable to load invitation details. Please try again.',
          });
          return;
        }
        const summary = (data as { invitation: InvitationSummaryDto }).invitation;
        if (summary.status !== 'pending') {
          clearInvitationContinuation();
          const msg =
            summary.status === 'expired'
              ? 'This invitation has expired. Ask the workspace owner or admin for a new link.'
              : summary.status === 'revoked'
                ? 'This invitation was revoked by the workspace team.'
                : summary.status === 'declined'
                  ? 'This invitation was already declined.'
                  : 'This invitation has already been accepted.';
          setState({
            kind: 'error',
            code: `INVITATION_${summary.status.toUpperCase()}`,
            message: msg,
            summary,
          });
          return;
        }
        setState({ kind: 'ready', summary });
      } catch {
        setState({
          kind: 'error',
          code: 'NETWORK_ERROR',
          message: 'Could not reach SyncLab to validate this invitation. Check your connection.',
        });
      }
    },
    [config.VITE_API_BASE_URL],
  );

  useEffect(() => {
    if (capturedTokenRef.current !== null) return;
    const searchParams = new URLSearchParams(window.location.search);
    const urlState = searchParams.get('state');

    // Public post-action confirmation views survive refresh without requiring auth or tokens.
    if (urlState === 'dismissed' || urlState === 'declined') {
      capturedTokenRef.current = '';
      clearInvitationContinuation();
      setState({ kind: urlState });
      return;
    }

    const urlToken = params.token || searchParams.get('token');
    const saved = readInvitationContinuation();

    if (window.location.search || params.token) {
      window.history.replaceState({}, document.title, '/invitations/accept');
    }

    // Never create an auth continuation on initial page load; only restore one created by Join.
    const activeToken = urlToken || saved?.token || '';
    capturedTokenRef.current = activeToken;

    if (!urlToken && (saved?.action === 'accept' || saved?.action === 'decline')) {
      setIntendedAction(saved.action);
    }

    if (!activeToken) {
      setState({
        kind: 'error',
        code: 'MISSING_TOKEN',
        message: 'No invitation token was provided.',
      });
      return;
    }
    void loadSummary(activeToken);
  }, [loadSummary, params.token]);

  const redirectToSignIn = (action: InvitationIntendedAction, summary: InvitationSummaryDto) => {
    const token = capturedTokenRef.current;
    if (token) {
      saveInvitationContinuation({
        token,
        action,
        workspaceName: summary.workspace.name,
        workspaceSlug: summary.workspace.slug,
      });
    }
    void navigate('/auth/sign-in?returnTo=%2Finvitations%2Faccept');
  };

  const handleSwitchAccount = async () => {
    const token = capturedTokenRef.current;
    const summary = state.kind === 'error' || state.kind === 'ready' ? state.summary : undefined;
    if (token) {
      saveInvitationContinuation({
        token,
        action: 'accept',
        workspaceName: summary?.workspace.name,
        workspaceSlug: summary?.workspace.slug,
      });
    }
    await signOut();
    void navigate('/auth/sign-in?returnTo=%2Finvitations%2Faccept', { replace: true });
  };

  /**
   * Independent Join handler — requires authentication and verified recipient match.
   */
  const handleJoin = async (summary: InvitationSummaryDto) => {
    const inviteToken = capturedTokenRef.current;
    if (!inviteToken) return;
    if (!isAuthenticated) {
      redirectToSignIn('accept', summary);
      return;
    }
    setState({ kind: 'accepting', summary });
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        redirectToSignIn('accept', summary);
        return;
      }
      const res = await apiRequest<{ workspaceId: string; workspaceSlug?: string }>(
        config.VITE_API_BASE_URL,
        '/v1/invitations/accept',
        accessToken,
        { method: 'POST', body: JSON.stringify({ token: inviteToken }) },
      );
      clearInvitationContinuation();
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      notify({
        title: `Joined ${summary.workspace.name}`,
        variant: 'success',
      });
      const target = res.workspaceSlug || summary.workspace.slug || res.workspaceId;
      void navigate(`/w/${encodeURIComponent(target)}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'MEMBERSHIP_ALREADY_EXISTS') {
        clearInvitationContinuation();
        setState({ kind: 'already_member', summary });
        return;
      }
      if (err instanceof ApiClientError) {
        setState({
          kind: 'error',
          code: err.code,
          message: err.message,
          summary,
        });
      } else {
        setState({
          kind: 'error',
          code: 'NETWORK_ERROR',
          message: 'Unable to accept invitation. Check your connection and try again.',
          summary,
        });
      }
    }
  };

  /**
   * Purely client-side public dismissal.
   * Never calls a protected API, never triggers authentication, clears stale continuations,
   * and leaves the authoritative invitation intact until it expires or is declined by the
   * verified recipient.
   */
  const handleDismiss = () => {
    setDeclineDialogOpen(false);
    setDeclineBusy(false);
    setIntendedAction(undefined);
    clearInvitationContinuation();
    capturedTokenRef.current = '';
    window.history.replaceState({}, document.title, '/invitations/accept?state=dismissed');
    setState({ kind: 'dismissed' });
  };

  /**
   * Authoritative permanent decline — invoked strictly for authenticated recipients.
   * Expired sessions (missing token or HTTP 401) fall back to public dismissal instead of
   * interrupting the user with an unexpected login redirect.
   */
  const handlePermanentDecline = async (summary: InvitationSummaryDto) => {
    const inviteToken = capturedTokenRef.current;
    if (!inviteToken || declineBusy) return;
    if (!isAuthenticated) {
      handleDismiss();
      return;
    }
    setDeclineBusy(true);
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        handleDismiss();
        return;
      }
      await apiRequest<{ ok: true; workspaceName: string }>(
        config.VITE_API_BASE_URL,
        '/v1/invitations/decline',
        accessToken,
        { method: 'POST', body: JSON.stringify({ token: inviteToken }) },
      );
      setDeclineDialogOpen(false);
      setIntendedAction(undefined);
      clearInvitationContinuation();
      capturedTokenRef.current = '';
      window.history.replaceState({}, document.title, '/invitations/accept?state=declined');
      setState({ kind: 'declined' });
    } catch (err) {
      setDeclineDialogOpen(false);
      if (err instanceof ApiClientError && err.status === 401) {
        handleDismiss();
        return;
      }
      if (err instanceof ApiClientError) {
        setState({ kind: 'error', code: err.code, message: err.message, summary });
      } else {
        setState({
          kind: 'error',
          code: 'NETWORK_ERROR',
          message: 'Unable to decline invitation. Please try again.',
          summary,
        });
      }
    } finally {
      setDeclineBusy(false);
    }
  };

  // Public post-action confirmations render immediately regardless of session state.
  if (state.kind === 'dismissed') {
    return (
      <AuthLayout title="Invitation dismissed">
        <div className="flex flex-col items-center gap-4">
          <span className="grid size-12 place-items-center rounded-[14px] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
            <Icon name="clock" size={20} />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              Invitation dismissed.
            </h1>
            <p className="text-sm text-[var(--foreground-muted)] text-balance">
              You have not joined this workspace. You can reopen the invitation before it expires.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => void navigate('/')} className="mt-1">
            Return to SyncLab
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (state.kind === 'declined') {
    return (
      <AuthLayout title="Invitation declined">
        <div className="flex flex-col items-center gap-4">
          <span className="grid size-12 place-items-center rounded-[14px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]">
            <Icon name="error" size={20} />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              Invitation declined.
            </h1>
            <p className="text-sm text-[var(--foreground-muted)] text-balance">
              You have not joined this workspace.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => void navigate('/')} className="mt-1">
            Return to SyncLab
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const isAuthBooting =
    authStatus === 'initializing' || authStatus === 'refreshing' || authStatus === 'signing-out';

  if (state.kind === 'loading' || isAuthBooting) {
    return (
      <AuthLayout title="Workspace invitation">
        <SystemLoadingState compact label="Validating invitation…" />
      </AuthLayout>
    );
  }

  if (state.kind === 'accepting') {
    return (
      <AuthLayout title="Joining workspace">
        <SystemLoadingState compact label={`Joining ${state.summary.workspace.name}…`} />
      </AuthLayout>
    );
  }

  if (state.kind === 'already_member') {
    const existingAvatar = resolveWorkspaceAvatar({
      workspaceId: state.summary.workspace.id,
      name: state.summary.workspace.name,
      prefs: avatarConfigToPreferences(state.summary.workspace.avatarConfig),
    });
    return (
      <AuthLayout title="Already a member">
        <div className="flex flex-col items-center gap-4">
          <WorkspaceAvatar
            name={state.summary.workspace.name}
            seed={existingAvatar.seed}
            palette={existingAvatar.palette}
            geometry={existingAvatar.geometry}
            variant={existingAvatar.variant}
            size="xl"
          />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              You&apos;re already a member
            </h1>
            <p className="text-sm text-[var(--foreground-muted)] text-balance">
              Your account already belongs to{' '}
              <span className="font-medium text-[var(--foreground)]">
                {state.summary.workspace.name}
              </span>
              .
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              void navigate(`/w/${encodeURIComponent(state.summary.workspace.slug)}`, {
                replace: true,
              })
            }
          >
            Open workspace
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (state.kind === 'error') {
    const canSwitch = state.code === 'INVITATION_IDENTITY_MISMATCH';
    const canRetry = state.code === 'NETWORK_ERROR' && Boolean(capturedTokenRef.current);
    return (
      <AuthLayout title="Invitation unavailable">
        <div className="flex flex-col items-center gap-4">
          <span className="grid size-12 place-items-center rounded-[14px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]">
            <Icon name={canSwitch ? 'user' : 'warning'} size={20} />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-[-0.025em] text-[var(--foreground)]">
              {canSwitch ? 'Wrong account' : 'Invitation unavailable'}
            </h1>
            <p className="text-sm text-[var(--foreground-muted)] text-balance">{state.message}</p>
            {canSwitch && state.summary ? (
              <p className="font-mono text-xs text-[var(--foreground-subtle)]">
                Intended for {state.summary.emailMasked}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {canSwitch ? (
              <>
                <Button type="button" size="sm" onClick={() => void handleSwitchAccount()}>
                  Switch Google account
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleDismiss}>
                  Dismiss invitation
                </Button>
              </>
            ) : null}
            {canRetry ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void loadSummary(capturedTokenRef.current ?? '')}
              >
                Retry
              </Button>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={() => void navigate('/')}>
              Return to SyncLab
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  const { summary } = state;
  const resolvedAvatar = resolveWorkspaceAvatar({
    workspaceId: summary.workspace.id,
    name: summary.workspace.name,
    prefs: avatarConfigToPreferences(summary.workspace.avatarConfig),
  });

  return (
    <AuthLayout title={`Join ${summary.workspace.name}`}>
      <div className="flex flex-col items-center gap-5">
        {/* Prominent Workspace identity */}
        <WorkspaceAvatar
          name={summary.workspace.name}
          seed={resolvedAvatar.seed}
          palette={resolvedAvatar.palette}
          geometry={resolvedAvatar.geometry}
          variant={resolvedAvatar.variant}
          size="2xl"
          className="size-16 rounded-[18px]"
        />

        <div className="space-y-1.5">
          <h1 className="text-[clamp(1.25rem,5vw,1.5rem)] leading-tight font-bold tracking-[-0.025em] text-[var(--foreground)] text-balance">
            You&apos;re invited to join {summary.workspace.name}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs text-[var(--foreground-muted)]">
            <Avatar
              name={summary.inviter.displayName}
              src={summary.inviter.avatarUrl}
              seed={summary.inviter.displayName}
              size="xs"
            />
            <span>
              <span className="font-medium text-[var(--foreground)]">
                {summary.inviter.displayName}
              </span>{' '}
              invited you
            </span>
          </div>
        </div>

        {/* Compact details panel */}
        <div className="w-full space-y-2.5 rounded-[16px] border border-[var(--border)] bg-[var(--sidebar)] p-3.5 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--foreground-muted)]">Assigned role</span>
            <Badge tone="neutral" size="sm">
              {ROLE_LABELS[summary.role]}
            </Badge>
          </div>
          <p className="text-[0.6875rem] leading-relaxed text-[var(--foreground-subtle)]">
            {ROLE_DESCRIPTIONS[summary.role]}
          </p>
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2">
            <span className="text-xs text-[var(--foreground-muted)]">Invited account</span>
            <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground)]">
              {summary.emailMasked}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--foreground-muted)]">Expires</span>
            <Timestamp
              value={summary.expiresAt}
              mode="local"
              className="text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums"
            />
          </div>
        </div>

        {/* Signed-in account context */}
        {isAuthenticated && identity ? (
          <div className="flex w-full items-center justify-between gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-left">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar
                name={identity.displayName}
                src={identity.avatarUrl}
                seed={identity.userId}
                size="xs"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--foreground)]">
                  {identity.displayName}
                </p>
                <p className="text-[0.625rem] text-[var(--foreground-subtle)]">Signed in</p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              onClick={() => void handleSwitchAccount()}
              className="shrink-0 text-xs"
            >
              Switch
            </Button>
          </div>
        ) : null}

        {isAuthenticated && intendedAction ? (
          <Alert
            className="w-full text-left"
            tone="info"
            title={
              intendedAction === 'decline'
                ? 'Ready to decline invitation'
                : 'Ready to join workspace'
            }
            description={
              intendedAction === 'decline'
                ? 'Click Decline invitation below to confirm.'
                : 'Click Join workspace below to confirm and enter.'
            }
          />
        ) : null}

        <div className="flex w-full flex-col gap-2">
          <Button type="button" className="w-full" onClick={() => void handleJoin(summary)}>
            {isAuthenticated ? 'Join workspace' : 'Continue to join'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leadingIcon={<Icon name={isAuthenticated ? 'error' : 'clock'} size={14} />}
            className="w-full text-[var(--foreground-muted)]"
            onClick={() => setDeclineDialogOpen(true)}
          >
            Decline invitation
          </Button>
        </div>

        {/* Independent Decline / Dismiss Confirmation Dialog */}
        <Dialog
          open={declineDialogOpen}
          onOpenChange={(open) => {
            if (!open && !declineBusy) setDeclineDialogOpen(false);
          }}
        >
          <DialogContent
            title={isAuthenticated ? 'Decline invitation?' : 'Dismiss invitation?'}
            hideScrollbar
            className="w-[min(26rem,calc(100%-1.5rem))] p-4 sm:p-5"
            footer={
              <div className="flex w-full flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={declineBusy}
                  onClick={() => setDeclineDialogOpen(false)}
                >
                  Cancel
                </Button>
                {isAuthenticated ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    loading={declineBusy}
                    leadingIcon={<Icon name="error" size={14} />}
                    onClick={() => void handlePermanentDecline(summary)}
                  >
                    Decline invitation
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    leadingIcon={<Icon name="clock" size={14} />}
                    onClick={handleDismiss}
                  >
                    Dismiss invitation
                  </Button>
                )}
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex min-w-0 items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--sidebar)] p-3">
                <WorkspaceAvatar
                  name={summary.workspace.name}
                  seed={resolvedAvatar.seed}
                  palette={resolvedAvatar.palette}
                  geometry={resolvedAvatar.geometry}
                  variant={resolvedAvatar.variant}
                  size="default"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                    {summary.workspace.name}
                  </p>
                  <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                    {ROLE_LABELS[summary.role]} · {summary.emailMasked}
                  </p>
                </div>
              </div>
              <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                {isAuthenticated
                  ? 'Declining permanently invalidates this invitation link and QR code for your account. You will not join this workspace.'
                  : 'Dismissing this invitation does not permanently invalidate it. You will not join this workspace, and you can reopen the invitation before it expires.'}
              </p>
              {!isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setDeclineDialogOpen(false);
                    redirectToSignIn('decline', summary);
                  }}
                  className="inline-flex w-fit items-center gap-1.5 rounded-full text-xs font-medium text-[var(--interactive-foreground)] underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer"
                >
                  <Icon name="signIn" size={13} />
                  Sign in to decline permanently
                </button>
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AuthLayout>
  );
}
