import { useLocation, useNavigate, useOutletContext } from 'react-router';
import { Badge, Button, Icon, InlineCode } from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

export default function NotFoundPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const context = useOutletContext<ShellOutletContext | undefined>();
  const safePath = location.pathname.slice(0, 120);

  return (
    <PageLayout variant="standard">
      <PageHeader
        title="Page not found"
        description="The requested route does not exist or belongs to a future implementation phase."
        status={<Badge tone="warning">404</Badge>}
      />
      <div className="space-y-4">
        <p className="text-sm text-[var(--foreground-muted)]">
          Requested path: <InlineCode>{safePath}</InlineCode>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => void navigate('/overview')}
            leadingIcon={<Icon name="arrowLeft" size={14} />}
          >
            Return to overview
          </Button>
          <Button variant="outline" size="sm" onClick={() => void navigate(-1)}>
            Go back
          </Button>
          {context?.openCommandPalette ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={context.openCommandPalette}
              leadingIcon={<Icon name="search" size={14} />}
            >
              Open command palette
            </Button>
          ) : null}
        </div>
      </div>
    </PageLayout>
  );
}
