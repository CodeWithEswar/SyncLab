import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  Button,
  ForbiddenState,
  MaintenanceState,
  NotFoundState,
  RecoveryState,
  UnavailableState,
  OfflineState,
} from '@synclab/ui';
import { sanitizeReturnPath } from '@synclab/permissions';
import { useAuth } from '../auth/providers/AuthProvider';
import { ApiClientError } from './workspace-api';

export function RequestFailure({
  error,
  retry,
  busy = false,
}: {
  readonly error: unknown;
  readonly retry: () => void;
  readonly busy?: boolean;
}) {
  const navigate = useNavigate();
  const { restoreSession } = useAuth();
  const [restoring, setRestoring] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const { pathname, search } = useLocation();
  const api = error instanceof ApiClientError ? error : null;
  const deadline = api?.retryAt;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline || deadline <= now) return;
    if (deadline <= Date.now()) {
      setNow(Date.now());
      return;
    }
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(1000, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline, now]);
  const remaining = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  const workspaces = () => void navigate('/workspaces');
  if (api?.status === 401) {
    const returnTo = sanitizeReturnPath(pathname + search, '/overview');
    const signIn = () =>
      void navigate('/auth/sign-in?returnTo=' + encodeURIComponent(returnTo), { replace: true });
    const restore = async () => {
      if (restoring || busy) return;
      setRestoring(true);
      if (await restoreSession()) {
        setAttempted(true);
        retry();
      } else signIn();
      setRestoring(false);
    };
    return (
      <RecoveryState
        variant="session-expired"
        scope="panel"
        secondaryAction={
          <Button loading={restoring || busy} onClick={() => void restore()}>
            {attempted ? 'Retry session refresh' : 'Restore session'}
          </Button>
        }
      />
    );
  }
  if (api?.status === 403)
    return <ForbiddenState scope="panel" primaryLabel="Switch workspace" onPrimary={workspaces} />;
  if (api?.status === 404)
    return (
      <NotFoundState
        scope="panel"
        title="Resource unavailable"
        description="Check the link or choose a workspace you can access."
        primaryLabel="View workspaces"
        onPrimary={workspaces}
      />
    );
  if (api?.status === 503 && api.code === 'MAINTENANCE')
    return (
      <MaintenanceState
        scope="panel"
        action={
          <Button disabled={busy || remaining > 0} onClick={retry}>
            Check again
          </Button>
        }
      />
    );
  if (!api && !navigator.onLine)
    return <OfflineState scope="panel" onReconnect={retry} reconnecting={busy} />;
  return (
    <UnavailableState
      scope="panel"
      code={api ? String(api.status) : 'CONNECTION'}
      retrying={busy}
      retryAfterSeconds={remaining}
      onRetry={retry}
    />
  );
}
