import { lazy } from 'react';
import {
  createBrowserRouter,
  createMemoryRouter,
  useNavigate,
  type RouteObject,
} from 'react-router';
import type { WebConfig } from '../../env';
import { ProtectedRoute } from '../../features/auth/guards/ProtectedRoute';
import { ApplicationShell } from '../../layouts/application-shell/ApplicationShell';
import RouteErrorPage from '../../routes/error/RouteErrorPage';

const OverviewPage = lazy(() => import('../../routes/overview/OverviewPage'));
const SettingsPage = lazy(() => import('../../routes/settings/SettingsPage'));
const HelpPage = lazy(() => import('../../routes/help/HelpPage'));
const NotFoundPage = lazy(() => import('../../routes/not-found/NotFoundPage'));
const SignInPage = lazy(() => import('../../features/auth/pages/SignInPage'));
const AuthCallbackPage = lazy(() => import('../../features/auth/pages/AuthCallbackPage'));
const AccessDeniedPage = lazy(() => import('../../features/auth/pages/AccessDeniedPage'));
const AccountPage = lazy(() => import('../../features/account/AccountPage'));
const WorkspacesPage = lazy(() => import('../../features/workspaces/WorkspacesPage'));
const NewWorkspacePage = lazy(() => import('../../features/workspaces/NewWorkspacePage'));
const WorkspaceOverviewPage = lazy(() => import('../../features/workspaces/WorkspaceOverviewPage'));
const WorkspaceSettingsPage = lazy(() => import('../../features/workspaces/WorkspaceSettingsPage'));
const WorkspaceActivityPage = lazy(() => import('../../features/workspaces/WorkspaceActivityPage'));
const ProjectsPage = lazy(() => import('../../features/projects/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('../../features/projects/ProjectDetailPage'));
const DataFoundationPage = lazy(() => import('../../features/data-foundation/DataFoundationPage'));
const LocalStorageStudioPage = lazy(
  () => import('../../features/local-storage/LocalStorageStudioPage'),
);
const ProtocolStudioPage = lazy(() => import('../../features/protocol-studio/ProtocolStudioPage'));
const MutationStudioPage = lazy(() => import('../../features/mutation-studio/MutationStudioPage'));
const QueueStudioPage = lazy(() => import('../../features/queue-studio/QueueStudioPage'));
const PushStudioPage = lazy(() => import('../../features/sync-studio/PushStudioPage'));
const RecoveryStudioPage = lazy(() => import('../../features/recovery/RecoveryStudioPage'));
const MembersPage = lazy(() => import('../../features/members/MembersPage'));
const InvitationsPage = lazy(() => import('../../features/invitations/InvitationsPage'));
const AcceptInvitationPage = lazy(() => import('../../features/invitations/AcceptInvitationPage'));

// Statically eliminated from production builds when import.meta.env.DEV is false.
const LazyDesignSystemLab = import.meta.env.DEV
  ? lazy(() => import('../../dev/DesignSystemLab'))
  : null;

function DevLabRoute() {
  const navigate = useNavigate();
  if (!LazyDesignSystemLab) return null;
  return <LazyDesignSystemLab onBackHome={() => void navigate('/')} />;
}

export function buildAppRoutes(config: WebConfig): RouteObject[] {
  const children: RouteObject[] = [
    { index: true, element: <OverviewPage /> },
    { path: 'workspaces', element: <WorkspacesPage /> },
    {
      path: 'workspaces/new',
      element: (
        <ProtectedRoute>
          <NewWorkspacePage />
        </ProtectedRoute>
      ),
    },
    { path: 'invitations/accept', element: <AcceptInvitationPage /> },
    { path: 'w/:workspaceSlug', element: <WorkspaceOverviewPage /> },
    { path: 'w/:workspaceSlug/projects', element: <ProjectsPage /> },
    { path: 'w/:workspaceSlug/members', element: <MembersPage /> },
    { path: 'w/:workspaceSlug/invitations', element: <InvitationsPage /> },
    { path: 'w/:workspaceSlug/activity', element: <WorkspaceActivityPage /> },
    { path: 'w/:workspaceSlug/settings', element: <WorkspaceSettingsPage /> },
    { path: 'storage', element: <LocalStorageStudioPage /> },
    { path: 'protocol', element: <ProtocolStudioPage /> },
    { path: 'mutations', element: <MutationStudioPage /> },
    { path: 'queues', element: <QueueStudioPage /> },
    { path: 'sync', element: <PushStudioPage /> },
    { path: 'recovery', element: <RecoveryStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug', element: <ProjectDetailPage mode="overview" /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/data', element: <DataFoundationPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/storage', element: <LocalStorageStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/protocol', element: <ProtocolStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/mutations', element: <MutationStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/queues', element: <QueueStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/sync', element: <PushStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/recovery', element: <RecoveryStudioPage /> },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/settings',
      element: <ProjectDetailPage mode="settings" />,
    },
    { path: 'settings', element: <SettingsPage /> },
    { path: 'help', element: <HelpPage /> },
    {
      path: 'account',
      element: (
        <ProtectedRoute allowGuest>
          <AccountPage />
        </ProtectedRoute>
      ),
    },
    { path: 'access-denied', element: <AccessDeniedPage /> },
  ];

  if (LazyDesignSystemLab) {
    children.push({ path: 'dev/design-system', element: <DevLabRoute /> });
  }

  children.push({ path: '*', element: <NotFoundPage /> });

  return [
    { path: '/auth/sign-in', element: <SignInPage />, errorElement: <RouteErrorPage /> },
    { path: '/auth/callback', element: <AuthCallbackPage />, errorElement: <RouteErrorPage /> },
    {
      path: '/',
      element: <ApplicationShell config={config} />,
      errorElement: <RouteErrorPage />,
      children,
    },
  ];
}

export function createAppRouter(config: WebConfig) {
  return createBrowserRouter(buildAppRoutes(config));
}

export function createTestRouter(config: WebConfig, initialEntries: string[] = ['/']) {
  return createMemoryRouter(buildAppRoutes(config), { initialEntries });
}
