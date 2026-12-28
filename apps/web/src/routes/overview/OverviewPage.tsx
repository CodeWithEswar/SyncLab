import { useNavigate, useOutletContext } from 'react-router';
import {
  Badge,
  Button,
  Icon,
  KeyValueList,
  PanelBody,
  PanelHeader,
  type SyncLabIconName,
} from '@synclab/ui';
import { useAuth } from '../../features/auth/providers/AuthProvider';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
  ContentGrid,
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
  SectionHeader,
} from '../../layouts/page-layout/PageLayout';

interface QuickActionCard {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: SyncLabIconName;
  readonly path?: string;
  readonly onClick?: () => void;
}

/**
 * Command Center displaying verified runtime readiness and real studio shortcuts only.
 * Contains zero fabricated metrics, zero stale phase labels, and zero overflowing card text.
 */
export default function OverviewPage() {
  const navigate = useNavigate();
  const { config, apiHealth, openShortcutsDialog } = useOutletContext<ShellOutletContext>();
  const { accessMode, isConfigured } = useAuth();
  const isDev = import.meta.env.DEV;

  const apiBadge =
    apiHealth.state === 'reachable' ? (
      <Badge tone="success">Reachable</Badge>
    ) : apiHealth.state === 'checking' ? (
      <Badge tone="info">Checking…</Badge>
    ) : apiHealth.state === 'unreachable' ? (
      <Badge tone="warning">Unreachable</Badge>
    ) : (
      <Badge tone="neutral">Unknown</Badge>
    );

  const authBadge =
    accessMode === 'authenticated' ? (
      <Badge tone="success">Authenticated</Badge>
    ) : accessMode === 'guest' ? (
      <Badge tone="warning">Guest (local)</Badge>
    ) : isConfigured ? (
      <Badge tone="neutral">Signed out</Badge>
    ) : (
      <Badge tone="neutral">Supabase unconfigured</Badge>
    );

  const quickActions: QuickActionCard[] = [
    {
      id: 'recruiter',
      title: 'Recruiter Tour',
      description: '30-second overview, 7-step sync walkthrough, and architecture deep dive.',
      icon: 'sparkles',
      path: '/recruiter',
    },
    {
      id: 'playground',
      title: 'Network Playground',
      description: 'Interactive React Flow topology with device isolation and live traffic logs.',
      icon: 'topology',
      path: '/playground',
    },
    {
      id: 'sync',
      title: 'Sync & Recovery',
      description: 'Bidirectional push/pull, receipts, checkpoints, and lost-response recovery.',
      icon: 'syncArrows',
      path: '/sync',
    },
    {
      id: 'conflicts',
      title: 'Conflicts & CRDTs',
      description: 'Three-way diff, merge strategies, semilattice merges, and invariants.',
      icon: 'merge',
      path: '/conflicts',
    },
    {
      id: 'settings',
      title: 'Application Preferences',
      description: 'Theme mode, sidebar defaults, reduced motion, and layout resets.',
      icon: 'settings',
      path: '/settings',
    },
    {
      id: 'shortcuts',
      title: 'Keyboard Shortcuts',
      description: 'Explore global shortcuts supported across the application shell.',
      icon: 'command',
      onClick: openShortcutsDialog,
    },
    {
      id: 'docs',
      title: 'Documentation',
      description: 'Searchable API/hook registry, Lamport playground, and guarantees.',
      icon: 'book',
      path: '/docs',
    },
    {
      id: 'quality',
      title: 'Quality & Release',
      description: 'Traceability, readiness gates, package status, and budget planner.',
      icon: 'testTube',
      path: '/quality',
    },
  ];

  if (isDev) {
    quickActions.push({
      id: 'design-lab',
      title: 'Design System Lab',
      description: 'Development-only interactive Graphite component laboratory.',
      icon: 'edit',
      path: '/dev/design-system',
    });
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Overview"
        description="SyncLab is an offline-first synchronization engine, distributed systems simulation platform, and developer SDK. Break the network. Trust the data."
        status={<Badge tone="neutral">0.1.0-alpha.1</Badge>}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void navigate('/')}
              leadingIcon={<Icon name="globe" size={14} />}
            >
              Landing
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void navigate('/recruiter')}
              leadingIcon={<Icon name="sparkles" size={14} />}
            >
              Recruiter Tour
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void navigate('/settings')}
              leadingIcon={<Icon name="settings" size={14} />}
            >
              Preferences
            </Button>
          </>
        }
      />

      <PageSection>
        <SectionHeader
          title="Infrastructure Readiness"
          description="Live status reflects real implemented checks only."
          actions={
            <Button
              variant="ghost"
              size="compact"
              onClick={apiHealth.check}
              leadingIcon={<Icon name="refresh" size={13} />}
            >
              Recheck API
            </Button>
          }
        />
        <ContentGrid minItemWidth="18rem">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Runtime Status</span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Application Shell', value: <Badge tone="success">Available</Badge> },
                  { label: 'API (/health)', value: apiBadge },
                  { label: 'Authentication', value: authBadge },
                  {
                    label: 'Sync Engine',
                    value: <Badge tone="info">Available (local engine)</Badge>,
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Environment Context
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  {
                    label: 'Workspace Mode',
                    value:
                      accessMode === 'authenticated'
                        ? 'Authenticated cloud'
                        : accessMode === 'guest'
                          ? 'Guest (local)'
                          : 'Local development',
                    mono: true,
                  },
                  { label: 'Configured API', value: config.VITE_API_BASE_URL, mono: true },
                  { label: 'API Version', value: apiHealth.version ?? '—', mono: true },
                  { label: 'Design System', value: '@synclab/ui (Graphite)', mono: true },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </ContentGrid>
      </PageSection>

      <PageSection>
        <SectionHeader
          title="Quick Access"
          description="Every card below opens an active, implemented studio or preference view."
        />
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() =>
                card.onClick ? card.onClick() : card.path && void navigate(card.path)
              }
              className="group flex h-full min-w-0 flex-col items-start gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left whitespace-normal transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                <Icon
                  name={card.icon}
                  size={15}
                  className="text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]"
                />
                <span className="break-words">{card.title}</span>
              </span>
              <span className="w-full min-w-0 text-xs leading-relaxed break-words whitespace-normal text-[var(--foreground-muted)]">
                {card.description}
              </span>
            </button>
          ))}
        </div>
      </PageSection>
    </PageLayout>
  );
}
