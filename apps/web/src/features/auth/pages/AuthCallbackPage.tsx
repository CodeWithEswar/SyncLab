import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button, SystemLoadingState, SystemState } from '@synclab/ui';
import { AuthLayout } from '../components/AuthLayout';
import { consumePendingReturnPath, useAuth } from '../providers/AuthProvider';

// Read only recognized error categories. The SDK owns the PKCE code exchange.
function callbackFailure(search: string, hash: string) {
  for (const value of [search, hash.slice(1)]) {
    const params = new URLSearchParams(value);
    const error = params.get('error') ?? params.get('error_code');
    if (error === 'access_denied')
      return 'Sign-in was canceled. You can try again or continue as a guest.';
    if (error === 'otp_expired' || error === 'request_expired')
      return 'This sign-in request expired. Start a new one to continue.';
    if (error || params.has('error_description'))
      return 'Google sign-in could not be completed. Try signing in again.';
  }
  return null;
}

export default function AuthCallbackPage() {
  const { status, isConfigured, accessMode } = useAuth();
  const location = useLocation();
  const [problem] = useState(() => callbackFailure(location.search, location.hash));
  const navigate = useNavigate();
  const navigated = useRef(false);
  const waiting =
    status === 'initializing' || status === 'refreshing' || status === 'authenticating';
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setTimedOut(true), 20000);
    return () => clearTimeout(timer);
  }, [waiting]);
  const failure =
    problem ??
    (!isConfigured
      ? 'Google sign-in is unavailable. You can continue as a guest.'
      : !navigator.onLine
        ? 'You are offline. Reconnect and start sign-in again.'
        : (timedOut && waiting) || status === 'error'
          ? 'We could not restore your session. Check your connection and sign in again.'
          : !waiting && accessMode !== 'authenticated'
            ? 'This sign-in request is invalid or expired. Start a new request to continue.'
            : null);

  useEffect(() => {
    // The SDK must see the original callback URL before the application clears it.
    if (waiting && !failure) return;
    if (window.location.search || window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    if (
      !failure &&
      status === 'authenticated' &&
      accessMode === 'authenticated' &&
      !navigated.current
    ) {
      navigated.current = true;
      void navigate(consumePendingReturnPath(), { replace: true });
    }
  }, [waiting, failure, status, accessMode, navigate]);

  function retry() {
    const destination = consumePendingReturnPath();
    void navigate('/auth/sign-in?returnTo=' + encodeURIComponent(destination), { replace: true });
  }
  return (
    <AuthLayout title={failure ? 'Sign-in interrupted' : 'Completing sign-in'}>
      {failure ? (
        <SystemState
          role="alert"
          scope="inline"
          illustration={navigator.onLine ? 'session-expired' : 'network-reconnecting'}
          illustrationSize="md"
          title="Sign-in interrupted"
          description={failure}
          primaryAction={<Button onClick={retry}>Return to sign in</Button>}
        />
      ) : (
        <SystemLoadingState
          compact
          label={status === 'authenticated' ? 'Opening your workspace…' : 'Completing sign-in…'}
        />
      )}
    </AuthLayout>
  );
}
