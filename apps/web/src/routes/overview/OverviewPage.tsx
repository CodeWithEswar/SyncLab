import { useNavigate, useOutletContext } from 'react-router';
import {
  Badge,
  Button,
  EmptyState,
  Icon,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Text,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
  ContentGrid,
  ContentPanel,
  PageHeader,
  PageLayout,
  PageSection,
  SectionHeader,
} from '../../layouts/page-layout/PageLayout';
import { WorkspaceLayout } from '../../layouts/workspace-layout/WorkspaceLayout';
import { usePreferencesStore } from '../../stores/preferences-store';

/**
 * Initial Command Center displaying verified application readiness only.
 * Contains zero fabricated metrics, fake devices, or nonfunctional action buttons.
 */
export default function OverviewPage() {
  const navigate = useNavigate();
  const { config, apiHealth, openCommandPalette, openShortcutsDialog } =
    useOutletContext<ShellOutletContext>();
  const isDev = import.meta.env.DEV;

  const inspectorOpen = usePreferencesStore((state) => state.inspectorOpen);
  const setInspectorOpen = usePreferencesStore((state) => state.setInspectorOpen);
  const panelLayoutVersion = usePreferencesStore((state) => state.panelLayoutVersion);
  const resetPanelLayout = usePreferencesStore((state) => state.resetPanelLayout);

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

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Overview"
        description="SyncLab is an offline-first synchronization engine, distributed systems simulation platform, and developer SDK. Break the network. Trust the data."
        status={<Badge tone="neutral">Phase 03 · Shell Ready</Badge>}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={openCommandPalette}
              leadingIcon={<Icon name="search" size={14} />}
            >
              Command palette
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
                  {
                    label: 'Authentication',
                    value: <Badge tone="neutral">Not configured (Phase 04)</Badge>,
                  },
                  {
                    label: 'Sync Engine',
                    value: <Badge tone="neutral">Not implemented yet</Badge>,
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
                  { label: 'Workspace Mode', value: 'Local development', mono: true },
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
          title="Available Actions"
          description="Every link below navigates to an active, implemented feature."
        />
        <ContentGrid minItemWidth="14rem">
          <Button
            variant="outline"
            className="h-auto justify-start p-4 text-left"
            onClick={() => void navigate('/settings')}
          >
            <span className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <Icon name="settings" size={15} /> Application Preferences
              </span>
              <span className="text-xs font-normal text-[var(--foreground-muted)]">
                Theme mode, sidebar defaults, reduced motion, and layout resets.
              </span>
            </span>
          </Button>
          <Button
            variant="outline"
            className="h-auto justify-start p-4 text-left"
            onClick={openShortcutsDialog}
          >
            <span className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <Icon name="command" size={15} /> Keyboard Shortcuts
              </span>
              <span className="text-xs font-normal text-[var(--foreground-muted)]">
                Explore global shortcuts supported in the application shell.
              </span>
            </span>
          </Button>
          <Button
            variant="outline"
            className="h-auto justify-start p-4 text-left"
            onClick={() => void navigate('/help')}
          >
            <span className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-medium">
                <Icon name="info" size={15} /> Help & Roadmap
              </span>
              <span className="text-xs font-normal text-[var(--foreground-muted)]">
                Review available features and planned studio phases.
              </span>
            </span>
          </Button>
          {isDev ? (
            <Button
              variant="outline"
              className="h-auto justify-start p-4 text-left"
              onClick={() => void navigate('/dev/design-system')}
            >
              <span className="flex flex-col gap-1">
                <span className="inline-flex items-center gap-2 text-sm font-medium">
                  <Icon name="edit" size={15} /> Design System Lab
                </span>
                <span className="text-xs font-normal text-[var(--foreground-muted)]">
                  Development-only interactive component laboratory.
                </span>
              </span>
            </Button>
          ) : null}
        </ContentGrid>
      </PageSection>

      <PageSection>
        <SectionHeader
          title="Developer Workspace Layout"
          description="Reusable resizable split-pane foundation ready for future simulation and inspector studios (layout preview only)."
        />
        <WorkspaceLayout
          layoutResetKey={panelLayoutVersion}
          inspectorTitle="Context Inspector"
          inspectorOpen={inspectorOpen}
          onInspectorOpenChange={setInspectorOpen}
          onResetLayout={resetPanelLayout}
          toolbar={
            <Badge tone="neutral">Layout infrastructure preview — no live sync engine</Badge>
          }
          primary={
            <EmptyState
              icon="network"
              title="Laboratory initialization pending"
              description="Virtual devices, local SQLite storage, fault injection, and real-time operation inspection will occupy this workspace starting in Phases 06–10."
            />
          }
          inspector={
            <div className="space-y-3">
              <p className="font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                Inspector Slot
              </p>
              <Text size="xs" tone="muted">
                Resize the divider with mouse or keyboard arrows, hide this panel, or open it as a
                Sheet on narrow viewports.
              </Text>
              <KeyValueList
                items={[
                  { label: 'State', value: 'Empty slot', mono: true },
                  { label: 'Persistence', value: 'Local UI pref', mono: true },
                ]}
              />
            </div>
          }
        />
      </PageSection>
    </PageLayout>
  );
}
