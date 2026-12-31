import { useNavigate, useOutletContext } from 'react-router';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { CreateWorkspaceDialog } from './CreateWorkspaceDialog';
import WorkspacesPage from './WorkspacesPage';

/**
 * Preserves the direct `/workspaces/new` URL (and its auth guard) while presenting
 * workspace creation inside the shared modal dialog instead of a full shell form page.
 */
export default function NewWorkspacePage() {
  const navigate = useNavigate();
  const { config } = useOutletContext<ShellOutletContext>();

  return (
    <>
      <WorkspacesPage />
      <CreateWorkspaceDialog
        open
        config={config}
        replaceOnSuccess
        onOpenChange={(open) => {
          if (!open) {
            void navigate('/workspaces', { replace: true });
          }
        }}
      />
    </>
  );
}
