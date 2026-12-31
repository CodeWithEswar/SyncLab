import { useMemo, useState } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';
import { findRouteByPath } from '../../app/registry/routes';
import {
  Button,
  SystemErrorState,
  ForbiddenState,
  UnavailableState,
  NotFoundState,
} from '@synclab/ui';
import { APP_VERSION } from '../../components/status-bar/ApplicationStatusBar';

function classifyRouteError(error: unknown): {
  code: string;
  title: string;
  description: string;
  safeMessage: string;
  statusCode?: number;
  isChunkError: boolean;
} {
  if (isRouteErrorResponse(error)) {
    return {
      code: `HTTP_${error.status}`,
      title: error.status === 404 ? 'Lost in the network' : 'Unable to load this route',
      description:
        "We couldn't load this part of your workspace. Try again or return to the overview.",
      safeMessage: `Route returned status ${error.status}.`,
      statusCode: error.status,
      isChunkError: false,
    };
  }

  const rawMessage = error instanceof Error ? error.message : '';
  const isChunkError =
    /failed to fetch dynamically imported module|loading chunk|does not provide an export named/i.test(
      rawMessage,
    );

  if (isChunkError) {
    return {
      code: 'MODULE_LOAD_ERROR',
      title: 'Page could not load',
      description:
        'A route module could not be loaded. Reload the page to fetch the latest assets.',
      safeMessage: 'The page assets could not be loaded.',
      isChunkError: true,
    };
  }

  return {
    code: 'RENDER_ERROR',
    title: 'Something went wrong',
    description:
      "We couldn't load this part of your workspace. Try again or return to the overview.",
    safeMessage: 'This view could not be rendered.',
    isChunkError: false,
  };
}

/**
 * Neutral Graphite route-level error screen with isometric illustration,
 * real recovery actions, and expandable sanitized diagnostics.
 */
export default function RouteErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();
  const location = useLocation();
  const info = useMemo(() => classifyRouteError(error), [error]);

  const [referenceId] = useState(
    () =>
      'SL-' +
      crypto.getRandomValues(new Uint32Array(1))[0]?.toString(16).padStart(8, '0').toUpperCase(),
  );

  const handleRetry = () => {
    if (info.isChunkError) {
      window.location.reload();
      return;
    }
    void navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true },
    );
  };

  const overview = (
    <Button variant="outline" size="sm" onClick={() => void navigate('/overview')}>
      Back to overview
    </Button>
  );
  if (info.statusCode === 403)
    return (
      <ForbiddenState
        onPrimary={() => void navigate('/workspaces')}
        primaryLabel="Switch workspace"
        secondaryAction={overview}
      />
    );
  if (info.statusCode === 404)
    return <NotFoundState onPrimary={() => void navigate('/overview')} />;
  if (info.statusCode === 500 || info.statusCode === 503 || info.statusCode === 429)
    return (
      <UnavailableState
        code={String(info.statusCode)}
        onRetry={handleRetry}
        secondaryAction={overview}
      />
    );
  return (
    <SystemErrorState
      scope="content"
      code={info.code}
      title={info.title}
      description={info.description}
      onRetry={handleRetry}
      retryLabel={info.isChunkError ? 'Reload page' : 'Try again'}
      secondaryAction={overview}
      diagnostic={{
        category: info.code,
        message: info.safeMessage,
        referenceId,
        route: findRouteByPath(location.pathname, import.meta.env.DEV)?.id ?? 'unregistered',
        appVersion: APP_VERSION,
        ...(info.statusCode !== undefined ? { statusCode: info.statusCode } : {}),
        recoveryHint: info.isChunkError
          ? 'Reload the browser to refresh compiled module assets.'
          : 'Retry the route or return to Overview while preserving local state.',
      }}
    />
  );
}
