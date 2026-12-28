import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import { Alert, Button, ErrorState, LoadingState } from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

/**
 * Dedicated invitation acceptance page.
 * Strips `?token=` from the browser URL immediately via `history.replaceState`
 * to prevent leakage via referrers or browser history.
 */
export default function AcceptInvitationPage() {
  const navigate = useNavigate();
  const { config } = useOutletContext<ShellOutletContext>();
  const { accessMode, getAccessToken } = useAuth();
  const capturedTokenRef = useRef<string | null>(null);
  const [status, setStatus] = useState<'ready' | 'accepting' | 'error'>('ready');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (capturedTokenRef.current !== null) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    capturedTokenRef.current = token ?? '';
    if (window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    if (!token) {
      setStatus('error');
      setErrorMessage('No invitation token was provided.');
    }
  }, []);

  const handleAccept = async () => {
    const inviteToken = capturedTokenRef.current;
    if (!inviteToken || status === 'accepting') return;
    setStatus('accepting');
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setStatus('error');
        setErrorMessage('Sign in with the invited Google account to accept this invitation.');
        return;
      }
      const res = await apiRequest<{ workspaceId: string }>(
        config.VITE_API_BASE_URL,
        '/v1/invitations/accept',
        token,
        { method: 'POST', body: JSON.stringify({ token: inviteToken }) },
      );
      void navigate(`/w/${res.workspaceId}`, { replace: true });
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof ApiClientError ? err.message : 'Unable to accept invitation.');
    }
  };

  return (
    <PageLayout variant="standard">
      <PageHeader
        title="Accept workspace invitation"
        description="Invitations are single-use, time-limited, and bound to the invited verified email."
      />
      {status === 'accepting' ? (
        <LoadingState label="Verifying invitation…" />
      ) : status === 'error' ? (
        <div className="space-y-4">
          <ErrorState
            titleAs="h2"
            title="Invitation unavailable"
            description={errorMessage ?? 'This invitation cannot be accepted.'}
          />
          <Button variant="outline" size="sm" onClick={() => void navigate('/workspaces')}>
            Go to workspaces
          </Button>
        </div>
      ) : accessMode !== 'authenticated' ? (
        <Alert
          tone="info"
          title="Sign in required"
          description="Sign in with the exact verified Google account email this invitation was issued for."
          action={
            <Button size="sm" onClick={() => void navigate('/auth/sign-in')}>
              Sign in with Google
            </Button>
          }
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void handleAccept()}>
            Accept invitation
          </Button>
          <Button variant="outline" size="sm" onClick={() => void navigate('/overview')}>
            Cancel
          </Button>
        </div>
      )}
    </PageLayout>
  );
}
