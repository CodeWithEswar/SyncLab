import { lazy, Suspense } from 'react';
import { Navigate, createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router';
import { SystemLoadingState, StartupLoader } from '@synclab/ui';
import type { WebConfig } from '../../env';
import { ProtectedRoute } from '../../features/auth/guards/ProtectedRoute';
import { ApplicationShell } from '../../layouts/application-shell/ApplicationShell';
import { ProjectStudioHost } from '../../features/projects/ProjectStudioHost';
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
const CaseStudiesStudioPage = lazy(
  () => import('../../features/case-studies/CaseStudiesStudioPage'),
);
const CaseStudyDetailPage = lazy(() => import('../../features/case-studies/CaseStudyDetailPage'));
const DocsPortalPage = lazy(() => import('../../features/docs/DocsPortalPage'));
const DocsArticleView = lazy(() => import('../../features/docs/DocsArticleView'));
const DocsLayout = lazy(() =>
  import('../../features/docs/DocsLayout').then((m) => ({ default: m.DocsLayout })),
);
const SecurityCenterPage = lazy(() => import('../../features/security-center/SecurityCenterPage'));
const MembersPage = lazy(() => import('../../features/members/MembersPage'));
const InvitationsPage = lazy(() => import('../../features/invitations/InvitationsPage'));
const AcceptInvitationPage = lazy(() => import('../../features/invitations/AcceptInvitationPage'));
const NotificationsPage = lazy(() => import('../../features/notifications/NotificationsPage'));
const StatusPage = lazy(() => import('../../features/status/StatusPage'));
const IncidentDetailPage = lazy(() => import('../../features/status/IncidentDetailPage'));

// Statically eliminated from production builds when import.meta.env.DEV is false.
const LazyDesignSystemLab = import.meta.env.DEV
  ? lazy(() => import('../../dev/DesignSystemLab'))
  : null;
const LazyMdxPreviewPage = import.meta.env.DEV
  ? lazy(() => import('../../features/docs/dev/MdxPreviewPage'))
  : null;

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

    { path: 'cli', element: <CliExplorerPage /> },
    { path: 'react', element: <ReactStudioPage /> },
    { path: 'examples', element: <ExamplesGalleryPage /> },
    { path: 'case-studies', element: <CaseStudiesStudioPage /> },
    { path: 'case-studies/:slug', element: <CaseStudyDetailPage /> },
    { path: 'security', element: <SecurityCenterPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug', element: <ProjectDetailPage mode="overview" /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/data', element: <DataFoundationPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/storage', element: <LocalStorageStudioPage /> },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/protocol',
      element: (
        <ProjectStudioHost title="Protocol">
          <ProtocolStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/mutations',
      element: (
        <ProjectStudioHost title="Mutations">
          <MutationStudioPage />
        </ProjectStudioHost>
      ),
    },
    { path: 'w/:workspaceSlug/p/:projectSlug/queues', element: <QueueStudioPage /> },
    { path: 'w/:workspaceSlug/p/:projectSlug/sync', element: <PushStudioPage /> },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/recovery',
      element: (
        <ProjectStudioHost title="Recovery">
          <RecoveryStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/causality',
      element: (
        <ProjectStudioHost title="Causality">
          <CausalityStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/conflicts',
      element: (
        <ProjectStudioHost title="Conflicts" tab="conflicts">
          <ConflictStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/crdt',
      element: (
        <ProjectStudioHost title="CRDT studio">
          <CrdtStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/convergence',
      element: (
        <ProjectStudioHost title="Convergence" tab="convergence">
          <ConvergenceStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/devices',
      element: (
        <ProjectStudioHost title="Devices" tab="devices">
          <DeviceStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/playground',
      element: (
        <ProjectStudioHost title="Topology" tab="playground">
          <NetworkPlaygroundPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/network',
      element: (
        <ProjectStudioHost title="Network conditions">
          <NetworkConditionsStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/chaos',
      element: (
        <ProjectStudioHost title="Chaos" tab="chaos">
          <ChaosStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/datasets',
      element: (
        <ProjectStudioHost title="Datasets" tab="datasets">
          <DatasetStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/operations',
      element: (
        <ProjectStudioHost title="Operations">
          <OperationStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/time-machine',
      element: (
        <ProjectStudioHost title="Time Machine">
          <TimeMachinePage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/observability',
      element: (
        <ProjectStudioHost title="Observability">
          <ObservabilityPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/benchmarks',
      element: (
        <ProjectStudioHost title="Benchmarks" tab="benchmarks">
          <BenchmarksPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/performance',
      element: (
        <ProjectStudioHost title="Performance">
          <PerformanceStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/quality',
      element: (
        <ProjectStudioHost title="Quality">
          <QualityStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/release',
      element: (
        <ProjectStudioHost title="Release">
          <ReleaseStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/recruiter',
      element: (
        <ProjectStudioHost title="Recruiter">
          <RecruiterPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/sdk',
      element: (
        <ProjectStudioHost title="SDK">
          <SdkExplorerPage embedded />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/cli',
      element: (
        <ProjectStudioHost title="CLI">
          <CliExplorerPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/react',
      element: (
        <ProjectStudioHost title="React">
          <ReactStudioPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/examples',
      element: (
        <ProjectStudioHost title="Examples">
          <ExamplesGalleryPage />
        </ProjectStudioHost>
      ),
    },
    {
      path: 'w/:workspaceSlug/p/:projectSlug/security',
      element: (
        <ProjectStudioHost title="Security">
          <SecurityCenterPage />
        </ProjectStudioHost>
      ),
    },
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

  for (const route of children) {
    if (route.path?.startsWith('w/:workspaceSlug'))
      route.element = <ProtectedRoute>{route.element}</ProtectedRoute>;
  }
  children.push({ path: '*', element: <NotFoundPage /> });

  return [
    {
      path: '/',
      element: (
        <Suspense fallback={<StartupLoader stage="Initializing application…" />}>
          <LandingPage />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    { path: '/landing', element: <Navigate to="/" replace /> },
    { path: '/welcome', element: <Navigate to="/" replace /> },
    {
      path: '/auth/sign-in',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading sign-in…" />}>
          <SignInPage />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/auth/callback',
      element: (
        <Suspense fallback={<SystemLoadingState label="Restoring session…" />}>
          <AuthCallbackPage />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/invitations/accept',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading invitation…" />}>
          <AcceptInvitationPage config={config} />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/invite/:token',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading invitation…" />}>
          <AcceptInvitationPage config={config} />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/notifications',
      element: (
        <ProtectedRoute allowGuest>
          <Suspense fallback={<SystemLoadingState label="Loading notifications…" />}>
            <NotificationsPage config={config} />
          </Suspense>
        </ProtectedRoute>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/status',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading system status…" />}>
          <StatusPage config={config} />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/status/incidents/:incidentId',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading incident details…" />}>
          <IncidentDetailPage config={config} />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    { path: '/w/:workspaceSlug/p/:projectSlug/docs', element: <Navigate to="/docs" replace /> },
    ...(LazyDesignSystemLab
      ? [
          {
            path: '/dev/design-system/*',
            element: (
              <Suspense fallback={<SystemLoadingState label="Loading design system…" />}>
                <LazyDesignSystemLab />
              </Suspense>
            ),
            errorElement: <RouteErrorPage />,
          },
        ]
      : []),
    {
      path: '/sdk/:section?',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading SDK…" />}>
          <SdkExplorerPage />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
    },
    {
      path: '/docs',
      element: (
        <Suspense fallback={<SystemLoadingState label="Loading documentation…" />}>
          <DocsLayout />
        </Suspense>
      ),
      errorElement: <RouteErrorPage />,
      children: [
        {
          index: true,
          element: (
            <Suspense fallback={<SystemLoadingState compact label="Loading guide…" />}>
              <DocsPortalPage />
            </Suspense>
          ),
        },
        {
          path: 'getting-started/quick-start',
          element: <Navigate to="/docs/getting-started/quickstart" replace />,
        },
        {
          path: 'sdk',
          element: <Navigate to="/docs/sdk/typescript-sdk" replace />,
        },
        {
          path: 'algorithms',
          element: <Navigate to="/docs/algorithms/lamport-clocks" replace />,
        },
        ...(LazyMdxPreviewPage
          ? [
              {
                path: 'dev/mdx-preview',
                element: (
                  <Suspense fallback={<SystemLoadingState compact label="Loading MDX preview…" />}>
                    <LazyMdxPreviewPage />
                  </Suspense>
                ),
              },
            ]
          : []),
        {
          path: ':section/:slug',
          element: (
            <Suspense fallback={<SystemLoadingState compact label="Loading article…" />}>
              <DocsArticleView />
            </Suspense>
          ),
        },
        {
          path: '*',
          element: (
            <Suspense fallback={<SystemLoadingState compact label="Loading page…" />}>
              <DocsArticleView />
            </Suspense>
          ),
        },
      ],
    },
    {
      element: <ApplicationShell config={config} />,
      errorElement: <RouteErrorPage />,
      children: [
        {
          errorElement: <RouteErrorPage />,
          children,
        },
      ],
    },
  ];
}

export function createAppRouter(config: WebConfig) {
  return createBrowserRouter(buildAppRoutes(config));
}

export function createTestRouter(config: WebConfig, initialEntries: string[] = ['/overview']) {
  return createMemoryRouter(buildAppRoutes(config), { initialEntries });
}
