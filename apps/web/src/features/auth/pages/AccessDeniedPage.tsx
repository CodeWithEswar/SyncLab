import { useNavigate } from 'react-router';
import { Button, ForbiddenState } from '@synclab/ui';

export default function AccessDeniedPage() {
  const navigate = useNavigate();

  return (
    <ForbiddenState
      scope="content"
      onPrimary={() => void navigate('/overview')}
      primaryLabel="Back to workspace"
      secondaryAction={
        <Button variant="outline" size="sm" onClick={() => void navigate('/workspaces')}>
          Switch workspace
        </Button>
      }
    />
  );
}
