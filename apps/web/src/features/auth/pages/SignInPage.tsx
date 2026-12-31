import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Alert, Button, Icon, Separator, SyncLabLogo, SystemLoadingState } from '@synclab/ui';
import { sanitizeReturnPath } from '@synclab/permissions';
import { getRouteAccessPolicy, findRouteByPath } from '../../../app/registry/routes';
import { AuthLayout } from '../components/AuthLayout';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { readInvitationContinuation } from '../../invitations/invitation-continuation';
import { useAuth } from '../providers/AuthProvider';

export default function SignInPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const {
    status,
    accessMode,
    isConfigured,
    errorMessage,
    signInWithGoogle,
    enterGuestMode,
    clearError,
  } = useAuth();
  const returnTo = sanitizeReturnPath(params.get('returnTo'), '/overview');
  const path = new URL(returnTo, window.location.origin).pathname;
  const inviteContinuation = path === '/invitations/accept' ? readInvitationContinuation() : null;
  const route = findRouteByPath(path, import.meta.env.DEV);
  const cloud = getRouteAccessPolicy(path, import.meta.env.DEV) === 'authenticated';
  const target = inviteContinuation?.workspaceName
    ? inviteContinuation.workspaceName
    : path !== '/overview' && path !== '/'
      ? (route?.label ?? (cloud ? 'your cloud workspace' : null))
      : null;
  const connecting = status === 'authenticating';
  if (status === 'authenticated' && accessMode === 'authenticated')
    return <Navigate to={returnTo} replace />;
  if (status === 'initializing' || status === 'refreshing' || status === 'signing-out')
    return (
      <AuthLayout title="Restoring session">
        <SystemLoadingState compact label="Restoring your session…" />
      </AuthLayout>
    );
  function handleGuest() {
    if (connecting) return;
    enterGuestMode();
    void navigate(!cloud && route ? returnTo : '/overview', { replace: true });
  }
  return (
    <AuthLayout title="Sign in">
      <span className="auth-logo">
        <SyncLabLogo compact variant="monochrome" size={44} />
      </span>
      <h1 className="mt-4 text-[clamp(1.375rem,6.6vw,1.75rem)] leading-tight font-semibold tracking-[-.04em] sm:mt-5">
        Welcome to SyncLab
      </h1>
      <p className="mt-1.5 text-balance text-sm leading-relaxed text-[var(--foreground-muted)] sm:mt-2">
        {inviteContinuation?.workspaceName
          ? `Continue to ${inviteContinuation.action === 'decline' ? 'decline the invitation to' : 'join'} ${inviteContinuation.workspaceName}.`
          : target
            ? `Sign in to access ${target}.`
            : 'Sign in to your engineering workspace.'}
      </p>
      {!isConfigured ? (
        <p className="mt-4 text-sm text-[var(--warning-foreground)]" role="status">
          Google sign-in is unavailable. You can continue as a guest.
        </p>
      ) : null}
      {status === 'session-expired' ? (
        <p role="alert" className="mt-4 text-sm text-[var(--warning-foreground)]">
          Your session expired. Sign in again to continue.
        </p>
      ) : null}
      {errorMessage ? (
        <Alert
          className="mt-4 text-left"
          tone="danger"
          title="Sign-in unavailable"
          description={errorMessage}
          action={
            <Button variant="ghost" size="compact" onClick={clearError}>
              Dismiss
            </Button>
          }
        />
      ) : null}
      <div className="auth-actions mt-5 sm:mt-7">
        <GoogleSignInButton
          className="w-full"
          loading={connecting}
          disabled={!isConfigured}
          onClick={() => void signInWithGoogle(returnTo)}
        />
        <span role="status" className="sr-only">
          {connecting ? 'Connecting to Google…' : ''}
        </span>
        <div className="flex items-center gap-3 py-3.5 text-xs text-[var(--foreground-muted)] sm:py-5">
          <Separator className="flex-1" />
          or explore locally
          <Separator className="flex-1" />
        </div>
        <Button
          variant="outline"
          className="min-h-12 w-full gap-2 border-[var(--border-strong)] bg-[var(--card)] text-sm"
          leadingIcon={<Icon name="terminal" size={18} />}
          disabled={connecting}
          onClick={handleGuest}
        >
          Continue as guest
        </Button>
      </div>
      <div className="auth-note mt-4 flex items-start gap-2.5 rounded-[var(--radius-xl)] bg-[var(--sidebar)] p-3.5 text-left sm:mt-6 sm:gap-3 sm:p-4">
        <Icon name="shield" size={18} className="mt-0.5 shrink-0 text-[var(--foreground-muted)]" />
        <div className="min-w-0 space-y-0.5 sm:space-y-1">
          <p className="text-[0.8125rem] font-medium">Private by design</p>
          <p className="text-pretty text-xs leading-relaxed text-[var(--foreground-muted)]">
            Guest experiments stay isolated from private workspaces.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
