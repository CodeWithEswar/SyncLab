import { lazy, Suspense } from 'react';
import {
  Navigate,
  createBrowserRouter,
  createMemoryRouter,
  useNavigate,
  type RouteObject,
} from 'react-router';
import { LoadingState } from '@synclab/ui';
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
const CausalityStudioPage = lazy(() => import('../../features/causality/CausalityStudioPage'));
const ConflictStudioPage = lazy(() => import('../../features/conflicts/ConflictStudioPage'));
const CrdtStudioPage = lazy(() => import('../../features/crdt/CrdtStudioPage'));
const ConvergenceStudioPage = lazy(
  () => import('../../features/consistency/ConvergenceStudioPage'),
);
const DeviceStudioPage = lazy(() => import('../../features/devices/DeviceStudioPage'));
const NetworkPlaygroundPage = lazy(() => import('../../features/playground/NetworkPlaygroundPage'));
const NetworkConditionsStudioPage = lazy(
  () => import('../../features/network-conditions/NetworkConditionsStudioPage'),
);
const ChaosStudioPage = lazy(() => import('../../features/chaos-studio/ChaosStudioPage'));
const DatasetStudioPage = lazy(() => import('../../features/dataset-studio/DatasetStudioPage'));
const OperationStudioPage = lazy(
  () => import('../../features/operation-studio/OperationStudioPage'),
);
const TimeMachinePage = lazy(() => import('../../features/time-machine/TimeMachinePage'));
const ObservabilityPage = lazy(() => import('../../features/observability/ObservabilityPage'));
const BenchmarksPage = lazy(() => import('../../features/benchmarks/BenchmarksPage'));
const PerformanceStudioPage = lazy(
  () => import('../../features/performance/PerformanceStudioPage'),
);
const QualityStudioPage = lazy(() => import('../../features/quality/QualityStudioPage'));
const ReleaseStudioPage = lazy(() => import('../../features/release/ReleaseStudioPage'));
const RecruiterPage = lazy(() => import('../../features/recruiter/RecruiterPage'));
const LandingPage = lazy(() => import('../../features/landing/LandingPage'));
const SdkExplorerPage = lazy(() => import('../../features/sdk/SdkExplorerPage'));
const CliExplorerPage = lazy(() => import('../../features/cli/CliExplorerPage'));
const ReactStudioPage = lazy(() => import('../../features/react-studio/ReactStudioPage'));
const ExamplesGalleryPage = lazy(() => import('../../features/examples/ExamplesGalleryPage'));
const DocsPortalPage = lazy(() => import('../../features/docs/DocsPortalPage'));
const SecurityCenterPage = lazy(() => import('../../features/security-center/SecurityCenterPage'));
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
  return <LazyDesignSystemLab onBackHome={() => void navigate('/overview')} />;
}

export function buildAppRoutes(config: WebConfig): RouteObject[] {
  const children: RouteObject[] = [
    { path: 'overview', element: <OverviewPage /> },
    { path: 'app', element: <Navigate to="/overview" replace /> },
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
    { path: 'causality', element: <CausalityStudioPage /> },
    { path: 'conflicts', element: <ConflictStudioPage /> },
    { path: 'crdt', element: <CrdtStudioPage /> },
    { path: 'convergence', element: <ConvergenceStudioPage /> },
    { path: 'devices', element: <DeviceStudioPage /> },
    { path: 'playground', element: <NetworkPlaygroundPage /> },
    { path: 'network', element: <NetworkConditionsStudioPage /> },
    { path: 'chaos', element: <ChaosStudioPage /> },
    { path: 'datasets', element: <DatasetStudioPage /> },
    { path: 'operations', element: <OperationStudioPage /> },
    { path: 'time-machine', element: <TimeMachinePage /> },
    { path: 'observability', element: <ObservabilityPage /> },
    { path: 'benchmarks', element: <BenchmarksPage /> },
    { path: 'performance', element: <PerformanceStudioPage /> },
    { path: 'quality', element: <QualityStudioPage /> },
    { path: 'release', element: <ReleaseStudioPage /> },
    { path: 'recruiter', element: <RecruiterPage /> },
    { path: 'sdk', element: <SdkExplorerPage /> },
    { path: 'cli', element: <CliExplorerPage /> },
    { path: 'react', element: <ReactStudioPage /> },
    { path: 'examples', element: <ExamplesGalleryPage /> },
    { path: 'docs', element: <DocsPortalPage /> },
    { path: 'security', element: <SecurityCenterPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug', element: <ProjectDetailPage mode="overview" /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/data', element: <DataFoundationPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/storage', element: <LocalStorageStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/protocol', element: <ProtocolStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/mutations', element: <MutationStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/queues', element: <QueueStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/sync', element: <PushStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/recovery', element: <RecoveryStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/causality', element: <CausalityStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/conflicts', element: <ConflictStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/crdt', element: <CrdtStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/convergence', element: <ConvergenceStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/devices', element: <DeviceStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/playground', element: <NetworkPlaygroundPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/network', element: <NetworkConditionsStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/chaos', element: <ChaosStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/datasets', element: <DatasetStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/operations', element: <OperationStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/time-machine', element: <TimeMachinePage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/observability', element: <ObservabilityPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/benchmarks', element: <BenchmarksPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/performance', element: <PerformanceStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/quality', element: <QualityStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/release', element: <ReleaseStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/recruiter', element: <RecruiterPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/sdk', element: <SdkExplorerPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/cli', element: <CliExplorerPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/react', element: <ReactStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/examples', element: <ExamplesGalleryPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/docs', element: <DocsPortalPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/security', element: <SecurityCenterPage /> },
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
    {
      path: '/',
      element: (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6">
              <LoadingState label="Loading SyncLab…" />
            </div>
          }
        >
          <LandingPage />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    { path: '/landing', element: <Navigate to="/" replace /> },
    { path: '/welcome', element: <Navigate to="/" replace /> },
    { path: '/auth/sign-in', element: <SignInPage />, errorElement: <RouteErrorPage /> },
    { path: '/auth/callback', element: <AuthCallbackPage />, errorElement: <RouteErrorPage /> },
    {
      element: <ApplicationShell config={config} />,
      errorElement: <RouteErrorPage />,
      children,
    },
  ];
}

export function createAppRouter(config: WebConfig) {
  return createBrowserRouter(buildAppRoutes(config));
}

export function createTestRouter(config: WebConfig, initialEntries: string[] = ['/overview']) {
  return createMemoryRouter(buildAppRoutes(config), { initialEntries });
}
