import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Icon,
  PanelBody,
  PanelHeader,
  Skeleton,
  Timestamp,
  Tooltip,
  useCopyToClipboard,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import { ContentPanel } from '../../layouts/page-layout/PageLayout';
import { RequestFailure } from '../workspaces/RequestFailure';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import {
  ActivityTimelineSkeleton,
  WorkspaceActivityTimeline,
} from '../workspaces/WorkspaceActivityTimeline';
import { WorkspaceMetricCard } from '../workspaces/WorkspaceDetailsShell';
import { useMembersQuery, useProjectSummaryQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';

const ROLE_LABELS: Readonly<Record<string, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

function formatCount(value: number | null | undefined, loading: boolean): string {
  if (loading) return '—';
  if (typeof value !== 'number') return '—';
  return value.toLocaleString();
}

function truncateId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

function CopyableIdValue({ label, value }: { readonly label: string; readonly value: string }) {
  const { copy } = useCopyToClipboard();
  const { notify } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void copy(value).then((ok) => {
      if (!ok) return;
      setCopied(true);
      notify({ title: `${label} copied`, variant: 'success' });
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Tooltip content={value}>
        <span className="min-w-0 truncate font-mono text-xs text-[var(--foreground)] whitespace-nowrap">
          <span className="sm:hidden">{idShort(value)}</span>
          <span className="hidden sm:inline">{truncateId(value)}</span>
        </span>
      </Tooltip>
      <Tooltip content={copied ? 'Copied' : `Copy ${label.toLowerCase()}`}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Copy ${label}`}
          onClick={handleCopy}
          className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-subtle)] hover:text-[var(--foreground)]"
        >
          <Icon name={copied ? 'check' : 'copy'} size={12} />
        </Button>
      </Tooltip>
    </div>
  );
}

function idShort(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 6)}…${id.slice(-3)}`;
}

interface ResourceRow {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly icon: SyncLabIconName;
  readonly to: string;
  readonly scopeLabel: string;
  readonly scopeTone: 'success' | 'neutral';
  readonly scopeMuted?: boolean;
  readonly metric: string;
}

export interface ProjectOverviewPanelProps {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
}

export function ProjectOverviewPanel({ workspace, project }: ProjectOverviewPanelProps) {
  const navigate = useNavigate();
  const summaryQuery = useProjectSummaryQuery(workspace.id, project.id);
  const membersQuery = useMembersQuery(workspace.id);

  const summary = summaryQuery.data;
  const isLoading = summaryQuery.isLoading;
  const isError = summaryQuery.isError;
  const canReadAudit = roleHasPermission(workspace.role, 'audit:read');

  const workspaceBase = `/w/${encodeURIComponent(workspace.slug)}`;
  const projectBase = `${workspaceBase}/p/${encodeURIComponent(project.slug)}`;

  const sync = summary?.sync;
  const res = summary?.resources;

  const openConflicts = typeof sync?.openConflicts === 'number' ? sync.openConflicts : 0;
  const rejectedOps = typeof sync?.rejectedOperations === 'number' ? sync.rejectedOperations : 0;
  const conflictedOps =
    typeof sync?.conflictedOperations === 'number' ? sync.conflictedOperations : 0;
  const failedRuns = typeof res?.failedSimulationRuns === 'number' ? res.failedSimulationRuns : 0;
  const needsAttention =
    openConflicts > 0 || rejectedOps > 0 || conflictedOps > 0 || failedRuns > 0;

  const attentionParts: string[] = [];
  if (openConflicts > 0) {
    attentionParts.push(
      `${openConflicts.toLocaleString()} open ${openConflicts === 1 ? 'conflict' : 'conflicts'}`,
    );
  }
  if (conflictedOps > 0) {
    attentionParts.push(
      `${conflictedOps.toLocaleString()} conflicted ${conflictedOps === 1 ? 'operation' : 'operations'}`,
    );
  }
  if (rejectedOps > 0) {
    attentionParts.push(
      `${rejectedOps.toLocaleString()} rejected ${rejectedOps === 1 ? 'operation' : 'operations'}`,
    );
  }
  if (failedRuns > 0) {
    attentionParts.push(
      `${failedRuns.toLocaleString()} failed simulation ${failedRuns === 1 ? 'run' : 'runs'}`,
    );
  }

  const metricHint = (
    loading: boolean,
    error: boolean,
    value: string | undefined,
    fallback: string,
  ) => (loading ? undefined : error ? 'Unavailable' : (value ?? fallback));

  const resourcesList: readonly ResourceRow[] = [
    {
      id: 'data',
      label: 'Data foundation',
      description: 'Schemas, collections, and project records',
      icon: 'database',
      to: `${projectBase}/data`,
      scopeLabel: 'Cloud + Local',
      scopeTone: 'success',
      metric:
        typeof res?.collections === 'number' && typeof res?.records === 'number'
          ? `${res.collections} collections · ${res.records} records`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'devices',
      label: 'Virtual devices',
      description: 'Replica identities and lifecycle state',
      icon: 'device',
      to: `${projectBase}/devices`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof res?.devices === 'number'
          ? `${res.devices} ${res.devices === 1 ? 'device' : 'devices'}${typeof res.activeDevices === 'number' ? ` · ${res.activeDevices} active` : ''}`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'datasets',
      label: 'Datasets',
      description: 'Domain schemas, invariants, and synthetic data',
      icon: 'layers',
      to: `${projectBase}/datasets`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof res?.records === 'number'
          ? `${res.records} ${res.records === 1 ? 'record' : 'records'}`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'conflicts',
      label: 'Conflict inspector',
      description: '3-way diffs, classification, and merge drafts',
      icon: 'conflict',
      to: `${projectBase}/conflicts`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof sync?.openConflicts === 'number' && typeof sync?.totalConflicts === 'number'
          ? `${sync.openConflicts} open · ${sync.totalConflicts} total`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'chaos',
      label: 'Chaos & simulations',
      description: 'Failure scenarios and deterministic runs',
      icon: 'chaos',
      to: `${projectBase}/chaos`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof res?.scenarios === 'number' && typeof res?.simulationRuns === 'number'
          ? `${res.scenarios} scenarios · ${res.simulationRuns} runs`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'convergence',
      label: 'Consistency & CRDTs',
      description: 'Merkle convergence checks and replicated state',
      icon: 'convergence',
      to: `${projectBase}/convergence`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof res?.consistencyRuns === 'number' && typeof res?.crdtStates === 'number'
          ? `${res.consistencyRuns} checks · ${res.crdtStates} states`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'topology',
      label: 'Topology & network',
      description: 'Graph layouts and fault-injection policies',
      icon: 'topology',
      to: `${projectBase}/playground`,
      scopeLabel: 'Project-scoped',
      scopeTone: 'neutral',
      metric:
        typeof res?.topologyLayouts === 'number' && typeof res?.networkPolicies === 'number'
          ? `${res.topologyLayouts} layouts · ${res.networkPolicies} policies`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'benchmarks',
      label: 'Benchmarks',
      description: 'Workload throughput and latency suites',
      icon: 'speed',
      to: `${projectBase}/benchmarks`,
      scopeLabel: 'Global lab',
      scopeTone: 'neutral',
      scopeMuted: true,
      metric:
        typeof res?.benchmarks === 'number'
          ? `${res.benchmarks} saved ${res.benchmarks === 1 ? 'result' : 'results'}`
          : isLoading
            ? 'Loading…'
            : 'Unavailable',
    },
    {
      id: 'storage',
      label: 'Local storage',
      description: 'Browser SQLite / OPFS persistence inspector',
      icon: 'storage',
      to: `${projectBase}/storage`,
      scopeLabel: 'Local lab',
      scopeTone: 'neutral',
      scopeMuted: true,
      metric: 'Device-local',
    },
    {
      id: 'queues',
      label: 'Operation queues',
      description: 'Outbox and inbox scheduling simulator',
      icon: 'queueStack',
      to: `${projectBase}/queues`,
      scopeLabel: 'Local lab',
      scopeTone: 'neutral',
      scopeMuted: true,
      metric: 'Device-local',
    },
  ];

  const syncBuckets: readonly {
    label: string;
    value: number | null | undefined;
    tone: 'neutral' | 'success' | 'warning' | 'danger';
  }[] = [
    { label: 'Pending', value: sync?.pendingOperations, tone: 'neutral' },
    { label: 'Applied', value: sync?.appliedOperations, tone: 'success' },
    { label: 'Conflicted', value: sync?.conflictedOperations, tone: 'warning' },
    { label: 'Rejected', value: sync?.rejectedOperations, tone: 'danger' },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* 4 compact operational summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <WorkspaceMetricCard
          label="Collections"
          value={isError ? '—' : formatCount(res?.collections, isLoading)}
          hint={metricHint(
            isLoading,
            isError,
            typeof res?.records === 'number'
              ? `${res.records.toLocaleString()} ${res.records === 1 ? 'record' : 'records'}`
              : undefined,
            'Cloud schema',
          )}
          icon="database"
        />
        <WorkspaceMetricCard
          label="Sync operations"
          value={isError ? '—' : formatCount(sync?.totalOperations, isLoading)}
          hint={metricHint(
            isLoading,
            isError,
            typeof sync?.pendingOperations === 'number'
              ? `${sync.pendingOperations.toLocaleString()} pending`
              : undefined,
            'Server log',
          )}
          icon="syncArrows"
        />
        <WorkspaceMetricCard
          label="Open conflicts"
          value={isError ? '—' : formatCount(sync?.openConflicts, isLoading)}
          hint={metricHint(
            isLoading,
            isError,
            typeof sync?.totalConflicts === 'number'
              ? sync.totalConflicts === 0
                ? 'None recorded'
                : `${sync.totalConflicts.toLocaleString()} total`
              : undefined,
            'Conflict tracker',
          )}
          icon="conflict"
        />
        <WorkspaceMetricCard
          label="Devices"
          value={isError ? '—' : formatCount(res?.devices, isLoading)}
          hint={metricHint(
            isLoading,
            isError,
            typeof res?.activeDevices === 'number'
              ? `${res.activeDevices.toLocaleString()} active`
              : undefined,
            'Registered replicas',
          )}
          icon="device"
        />
      </div>

      {/* Conditional attention alert — only displayed when real issues exist */}
      {!isLoading && !isError && needsAttention ? (
        <Alert
          tone="warning"
          title="Attention required"
          description={`Detected ${attentionParts.join(', ')} in this project.`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {openConflicts > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void navigate(`${projectBase}/conflicts`)}
                >
                  Inspect conflicts
                </Button>
              ) : null}
              {rejectedOps > 0 || conflictedOps > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void navigate(`${projectBase}/sync`)}
                >
                  Open push sync
                </Button>
              ) : null}
            </div>
          }
        />
      ) : null}

      {/* Responsive 2-column operational workspace */}
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left column: Synchronization overview + Engineering resources */}
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-7">
          <ContentPanel>
            <PanelHeader className="flex flex-nowrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Icon
                  name="syncArrows"
                  size={15}
                  className="shrink-0 text-[var(--foreground-muted)]"
                />
                <span className="min-w-0 truncate text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
                  Synchronization overview
                </span>
                <Badge
                  tone="neutral"
                  size="sm"
                  className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
                >
                  Cloud
                </Badge>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Tooltip content="Push sync">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="Push sync"
                    leadingIcon={<Icon name="syncArrows" size={14} className="sm:hidden" />}
                    onClick={() => void navigate(`${projectBase}/sync`)}
                    className="size-8 min-h-0 shrink-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                  >
                    <span className="hidden sm:inline">Push sync</span>
                  </Button>
                </Tooltip>
                <Tooltip content="Queues">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Queues"
                    leadingIcon={<Icon name="queueStack" size={14} className="sm:hidden" />}
                    onClick={() => void navigate(`${projectBase}/queues`)}
                    className="size-8 min-h-0 shrink-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                  >
                    <span className="hidden sm:inline">Queues</span>
                  </Button>
                </Tooltip>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              {isError ? (
                <RequestFailure
                  error={summaryQuery.error}
                  retry={() => void summaryQuery.refetch()}
                  busy={summaryQuery.isFetching}
                />
              ) : isLoading ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <Skeleton key={idx} className="h-16 rounded-[var(--radius-lg)]" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {syncBuckets.map((bucket) => (
                      <div
                        key={bucket.label}
                        className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                            {bucket.label}
                          </span>
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                bucket.tone === 'success'
                                  ? 'var(--success-foreground)'
                                  : bucket.tone === 'warning'
                                    ? 'var(--warning-foreground)'
                                    : bucket.tone === 'danger'
                                      ? 'var(--danger-foreground)'
                                      : 'var(--foreground-subtle)',
                            }}
                          />
                        </div>
                        <span className="text-lg font-bold tracking-[-0.02em] text-[var(--foreground)] tabular-nums">
                          {typeof bucket.value === 'number' ? bucket.value.toLocaleString() : '—'}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--foreground-muted)]">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="tabular-nums">
                        Checkpoints:{' '}
                        <strong className="font-semibold text-[var(--foreground)]">
                          {formatCount(sync?.checkpoints, false)}
                        </strong>
                      </span>
                      <span>
                        Last sync:{' '}
                        <strong className="font-semibold text-[var(--foreground)]">
                          {sync?.lastSuccessfulSyncAt ? (
                            <Timestamp value={sync.lastSuccessfulSyncAt} mode="relative" />
                          ) : (
                            'Not synced yet'
                          )}
                        </strong>
                      </span>
                    </div>
                    <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Local lab queues are isolated per browser
                    </span>
                  </div>
                </>
              )}
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader className="flex flex-nowrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Icon name="apps" size={15} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="truncate text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
                  Engineering resources
                </span>
              </div>
              <span className="hidden shrink-0 text-[0.6875rem] text-[var(--foreground-subtle)] sm:inline">
                Live project counts & studio scope
              </span>
            </PanelHeader>
            <div className="divide-y divide-[var(--border)]">
              {resourcesList.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  className="group flex min-w-0 flex-nowrap items-center justify-between gap-3 px-4 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:px-5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]">
                      <Icon name={item.icon} size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-nowrap items-center gap-2">
                        <span className="min-w-0 truncate text-[0.8125rem] font-semibold text-[var(--foreground)] whitespace-nowrap">
                          {item.label}
                        </span>
                        <Badge
                          tone={item.scopeTone}
                          size="sm"
                          className={
                            item.scopeMuted
                              ? 'shrink-0 whitespace-nowrap bg-transparent text-[var(--foreground-subtle)]'
                              : 'shrink-0 whitespace-nowrap'
                          }
                        >
                          {item.scopeLabel}
                        </Badge>
                      </div>
                      <p className="truncate text-xs text-[var(--foreground-subtle)]">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="hidden text-right text-xs text-[var(--foreground-muted)] tabular-nums whitespace-nowrap sm:inline">
                      {item.metric}
                    </span>
                    <Icon
                      name="arrowRight"
                      size={14}
                      className="text-[var(--foreground-subtle)] transition-transform duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--foreground)]"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </ContentPanel>
        </div>

        {/* Right column: Recent activity + Compact project details */}
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-5">
          <ContentPanel>
            <PanelHeader className="flex flex-nowrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Icon
                  name="activity"
                  size={15}
                  className="shrink-0 text-[var(--foreground-muted)]"
                />
                <span className="truncate text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
                  Recent activity
                </span>
              </div>
              {canReadAudit ? (
                <Link
                  to={`${workspaceBase}/activity`}
                  className="shrink-0 text-xs font-medium text-[var(--foreground-muted)] whitespace-nowrap transition-colors hover:text-[var(--foreground)]"
                >
                  View all
                </Link>
              ) : null}
            </PanelHeader>
            <PanelBody>
              {isLoading ? (
                <ActivityTimelineSkeleton rows={4} />
              ) : isError ? (
                <div className="flex flex-col items-start gap-2 text-xs text-[var(--foreground-muted)]">
                  <span>Recent project activity is currently unavailable.</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void summaryQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : !canReadAudit || summary?.recentActivityStatus === 'restricted' ? (
                <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] p-3.5 text-xs text-[var(--foreground-muted)]">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-subtle)]">
                    <Icon name="lock" size={14} />
                  </span>
                  <p className="leading-relaxed">
                    Project audit history requires Owner or Admin access.
                  </p>
                </div>
              ) : summary?.recentActivityStatus === 'unavailable' ? (
                <div className="flex flex-col items-start gap-2 text-xs text-[var(--foreground-muted)]">
                  <span>Unable to load audit events right now.</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void summaryQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : (summary?.recentActivity.length ?? 0) === 0 ? (
                <div className="relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] px-4 py-8 text-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-60"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle, color-mix(in srgb, var(--foreground) 14%, transparent) 1px, transparent 1px)',
                      backgroundSize: '12px 12px',
                    }}
                  />
                  <span className="relative z-10 grid size-9 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)]">
                    <Icon name="activity" size={16} />
                  </span>
                  <div className="relative z-10 space-y-0.5">
                    <p className="text-xs font-semibold text-[var(--foreground)]">
                      No project activity yet
                    </p>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Changes to this project appear here automatically.
                    </p>
                  </div>
                </div>
              ) : (
                <WorkspaceActivityTimeline
                  events={summary?.recentActivity ?? []}
                  members={membersQuery.data ?? []}
                  compact
                  expandable={false}
                />
              )}
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader className="flex flex-nowrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Icon name="info" size={15} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="truncate text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
                  Project details
                </span>
              </div>
              <Link
                to={`${projectBase}/settings`}
                className="shrink-0 text-xs font-medium text-[var(--foreground-muted)] whitespace-nowrap transition-colors hover:text-[var(--foreground)]"
              >
                Settings
              </Link>
            </PanelHeader>
            <PanelBody>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-3.5 sm:gap-x-4">
                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Workspace
                  </dt>
                  <dd className="min-w-0">
                    <Link
                      to={workspaceBase}
                      className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:underline"
                    >
                      <SyncedWorkspaceAvatar
                        workspaceId={workspace.id}
                        name={workspace.name}
                        avatarConfig={workspace.avatarConfig}
                        size="sm"
                        className="size-4 shrink-0 rounded-[5px]"
                      />
                      <span className="truncate whitespace-nowrap">{workspace.name}</span>
                    </Link>
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Slug
                  </dt>
                  <dd className="truncate font-mono text-xs text-[var(--foreground)] whitespace-nowrap">
                    /{project.slug}
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Status
                  </dt>
                  <dd>
                    <Badge
                      tone={project.status === 'active' ? 'success' : 'warning'}
                      size="sm"
                      className="shrink-0 capitalize whitespace-nowrap"
                    >
                      {project.status}
                    </Badge>
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Your role
                  </dt>
                  <dd>
                    <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                      {ROLE_LABELS[workspace.role] ?? workspace.role}
                    </Badge>
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Created
                  </dt>
                  <dd className="truncate text-xs text-[var(--foreground)] whitespace-nowrap">
                    <Timestamp value={project.createdAt} mode="date" />
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Last updated
                  </dt>
                  <dd className="truncate text-xs text-[var(--foreground)] whitespace-nowrap">
                    <Timestamp value={project.updatedAt} mode="relative" />
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Project ID
                  </dt>
                  <dd>
                    <CopyableIdValue label="Project ID" value={project.id} />
                  </dd>
                </div>

                <div className="min-w-0 space-y-1">
                  <dt className="text-[0.6875rem] font-medium text-[var(--foreground-subtle)]">
                    Workspace ID
                  </dt>
                  <dd>
                    <CopyableIdValue label="Workspace ID" value={project.workspaceId} />
                  </dd>
                </div>
              </dl>
            </PanelBody>
          </ContentPanel>
        </div>
      </div>
    </div>
  );
}
