import { useNavigate } from 'react-router';
import { Badge, Button, Icon } from '@synclab/ui';
import { PageHeader, PageLayout } from '../../../layouts/page-layout/PageLayout';

export default function AccessDeniedPage() {
  const navigate = useNavigate();

  return (
    <PageLayout variant="standard">
      <PageHeader
        title="Access denied"
        description="You do not have permission to view this resource with your current identity."
        status={<Badge tone="danger">403</Badge>}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          onClick={() => void navigate('/overview')}
          leadingIcon={<Icon name="arrowLeft" size={14} />}
        >
          Return to overview
        </Button>
        <Button variant="outline" size="sm" onClick={() => void navigate('/auth/sign-in')}>
          Switch account
        </Button>
      </div>
    </PageLayout>
  );
}
