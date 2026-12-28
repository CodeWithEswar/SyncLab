import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Alert, Badge, Button, Heading, Icon, Separator, SyncLabLogo, Text } from '@synclab/ui';
import { sanitizeReturnPath } from '@synclab/permissions';
import { findRouteByPath } from '../../../app/registry/routes';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useAuth } from '../providers/AuthProvider';

/**
 * Balanced Graphite authentication page (split desktop / single-column mobile).
 * Redirects already-authenticated users to their validated destination (AUTH-ROUTE-010)
 * and displays trusted contextual route labels when redirected from a protected feature.
 */
export default function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    status,
    accessMode,
    isConfigured,
    errorMessage,
    signInWithGoogle,
    enterGuestMode,
    clearError,
  } = useAuth();

  const returnTo = sanitizeReturnPath(searchParams.get('returnTo'), '/overview');
  const returnPathname = returnTo.split('?')[0] ?? '/overview';
  const targetRoute = findRouteByPath(returnPathname, import.meta.env.DEV);
  const contextualLabel =
    returnTo !== '/overview' && returnTo !== '/'
      ? (targetRoute?.label ??
        (returnPathname === '/workspaces/new' || returnPathname.startsWith('/w/')
          ? 'your cloud workspace'
          : null))
      : null;

  if (status === 'authenticated' && accessMode === 'authenticated') {
    return <Navigate to={returnTo} replace />;
  }

  const handleGuest = () => {
    enterGuestMode();
    void navigate(returnTo, { replace: true });
  };

  return (
    <div className="grid min-h-screen bg-[var(--background)] text-[var(--foreground)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Left identity column (desktop) */}
      <div className="hidden flex-col justify-between border-r border-[var(--border)] bg-[var(--sidebar)] p-10 lg:flex">
        <SyncLabLogo size={26} />
        <div className="max-w-md space-y-5">
          <Badge tone="neutral">DEVELOPER WORKSPACE</Badge>
          <Heading as="h1" level="display">
            Build systems that survive failure.
          </Heading>
          <Text tone="muted">
            Experiment with distributed systems, investigate failures, and build reliable
            offline-first synchronization.
          </Text>
          <ul className="space-y-2.5 pt-2 text-sm text-[var(--foreground-secondary)]">
            <li className="flex items-center gap-2.5">
              <Icon name="shield" size={16} className="text-[var(--foreground-muted)]" />
              Secure workspace isolation
            </li>
            <li className="flex items-center gap-2.5">
              <Icon name="network" size={16} className="text-[var(--foreground-muted)]" />
              Distributed systems laboratory
            </li>
            <li className="flex items-center gap-2.5">
              <Icon name="terminal" size={16} className="text-[var(--foreground-muted)]" />
              Built for developers
            </li>
          </ul>
        </div>
        <p className="font-mono text-xs text-[var(--foreground-subtle)]">
          SyncLab / Developer Infrastructure
        </p>
      </div>

      {/* Right sign-in panel */}
      <main className="flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          <div className="lg:hidden">
            <SyncLabLogo size={24} />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)]">
              Welcome to SyncLab
            </h2>
            <Text size="sm" tone="muted">
              {contextualLabel
                ? `Sign in to access ${contextualLabel}.`
                : 'Sign in to your engineering workspace.'}
            </Text>
          </div>

          {status === 'session-expired' ? (
            <Alert
              tone="warning"
              title="Session expired"
              description="Your session has expired. Sign in again to access protected account settings."
            />
          ) : null}

          {!isConfigured ? (
            <Alert
              tone="info"
              title="Supabase Auth not configured"
              description="Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to apps/web/.env.local to enable Google OAuth. Local guest mode remains available."
            />
          ) : null}

          {errorMessage ? (
            <Alert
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

          <div className="space-y-3">
            <GoogleSignInButton
              className="w-full"
              loading={status === 'authenticating'}
              disabled={!isConfigured}
              onClick={() => void signInWithGoogle(returnTo)}
            />

            <div className="flex items-center gap-3 py-1">
              <Separator className="flex-1" />
              <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
                or
              </span>
              <Separator className="flex-1" />
            </div>

            <Button variant="secondary" size="lg" className="w-full" onClick={handleGuest}>
              Explore as guest
            </Button>
          </div>

          <div className="space-y-2 text-center text-xs text-[var(--foreground-subtle)]">
            <p>Guest access is isolated locally from private workspaces.</p>
            <p>Authentication powered by Supabase (Google OAuth PKCE).</p>
            <p className="pt-2">
              <button
                type="button"
                onClick={() => void navigate('/')}
                className="underline underline-offset-4 hover:text-[var(--foreground)]"
              >
                Product landing
              </button>
              <span className="mx-2 text-[var(--border-strong)]">·</span>
              <button
                type="button"
                onClick={() => void navigate('/help')}
                className="underline underline-offset-4 hover:text-[var(--foreground)]"
              >
                Help &amp; roadmap
              </button>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
