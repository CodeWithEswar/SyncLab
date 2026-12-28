import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, ErrorState, LoadingState } from '@synclab/ui';
import { consumePendingReturnPath, useAuth } from '../providers/AuthProvider';

/**
 * OAuth PKCE callback handler.
 * Strips sensitive callback parameters (`code`, `state`, `error`) from the URL
 * and guards against duplicate processing under React Strict Mode.
 */
export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const { status, isConfigured } = useAuth();
  const processedRef = useRef(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get('error');
    const errorDescription = params.get('error_description');

    // Remove OAuth code/state/error parameters immediately from address bar.
    if (window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (errorCode) {
      setCallbackError(
        errorCode === 'access_denied'
          ? 'Sign-in was canceled before completing authentication.'
          : errorDescription
            ? 'Authentication could not be completed. Please try signing in again.'
            : 'Invalid or expired authentication callback.',
      );
      return;
    }

    if (!isConfigured) {
      setCallbackError('Authentication provider is not configured in this environment.');
    }
  }, [isConfigured]);

  useEffect(() => {
    if (!callbackError && status === 'authenticated') {
      const target = consumePendingReturnPath();
      void navigate(target, { replace: true });
    }
  }, [callbackError, navigate, status]);

  if (callbackError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
        <div className="w-full max-w-md space-y-4">
          <ErrorState titleAs="h1" title="Authentication failed" description={callbackError} />
          <div className="flex justify-center">
            <Button variant="primary" size="sm" onClick={() => void navigate('/auth/sign-in')}>
              Return to sign in
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
      <div className="w-full max-w-md">
        <LoadingState label="Completing sign-in…" />
      </div>
    </main>
  );
}
