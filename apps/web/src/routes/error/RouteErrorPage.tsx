import { useNavigate, useRouteError } from 'react-router';
import { Button, ErrorState } from '@synclab/ui';
import { PageLayout } from '../../layouts/page-layout/PageLayout';

/**
 * Route-level error boundary that never leaks raw stack traces or internals.
 */
export default function RouteErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();
  const safeMessage =
    error instanceof Error && error.message
      ? error.message.slice(0, 180)
      : 'An unexpected error occurred while loading this route.';

  return (
    <PageLayout variant="standard">
      <ErrorState
        titleAs="h2"
        title="Unable to render route"
        description={safeMessage}
        onRetry={() => window.location.reload()}
        retryLabel="Reload route"
      />
      <div className="flex justify-center">
        <Button variant="outline" size="sm" onClick={() => void navigate('/overview')}>
          Return to overview
        </Button>
      </div>
    </PageLayout>
  );
}
