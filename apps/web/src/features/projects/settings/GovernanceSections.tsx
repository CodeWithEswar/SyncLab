import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_BENCHMARK_SAFETY_BUDGET,
  DEFAULT_EXPERIMENT_BUDGET,
  DEFAULT_REGRESSION_POLICY,
} from '@synclab/core';
import { roleHasPermission, type AuditEventOutcome } from '@synclab/permissions';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  Dialog,
  DialogContent,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Select,
  useToast,
  type SelectOption,
} from '@synclab/ui';
import type { WebConfig } from '../../../env';
import { useAuth } from '../../auth/providers/AuthProvider';
import { crossTabBus } from '../../../lib/realtime/cross-tab-bus';
import { NotificationPreferencesSection } from '../../notifications/NotificationPreferencesSection';
import { AuditEventInspectorDialog } from '../../workspaces/AuditEventInspectorDialog';
import {
  ActivityTimelineSkeleton,
  WorkspaceActivityTimeline,
} from '../../workspaces/WorkspaceActivityTimeline';
import { useAuditEventsPageQuery, useMembersQuery } from '../../workspaces/useWorkspaceQueries';
import {
  ApiClientError,
  apiRequest,
  type AuditEventDto,
  type ProjectDto,
  type WorkspaceSummaryDto,
} from '../../workspaces/workspace-api';
import {
  PolicyList,
  PolicyRow,
  SettingsSectionPanel,
  StudioLinkButton,
} from './SettingsPrimitives';
import { formatByteLimit, getSettingsSectionMeta } from './settings-registry';

const ARENA_HISTORY_KEY = 'synclab.benchmarks.arena-history.v1';
const SUITE_HISTORY_KEY = 'synclab.benchmarks.suite-history.v1';

function countLocalArray(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export function SimulationSettingsSection({ projectBase }: { readonly projectBase: string }) {
  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('simulation')}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <StudioLinkButton to={`${projectBase}/chaos`} label="Chaos" icon="chaos" />
          <StudioLinkButton
            to={`${projectBase}/convergence`}
            label="Convergence"
            icon="convergence"
          />
        </div>
      }
    >
      <PolicyList>
        <PolicyRow
          label="Max actions per scenario"
          value={DEFAULT_EXPERIMENT_BUDGET.maxActions.toLocaleString()}
        />
        <PolicyRow
          label="Max operations per run"
          value={DEFAULT_EXPERIMENT_BUDGET.maxOperations.toLocaleString()}
        />
        <PolicyRow
          label="Max scenario duration"
          value={`${Math.round(DEFAULT_EXPERIMENT_BUDGET.maxDurationMs / 1000)}s`}
        />
        <PolicyRow
          label="Max target devices"
          value={DEFAULT_EXPERIMENT_BUDGET.maxTargetDevices.toLocaleString()}
        />
      </PolicyList>

      <div className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 px-3.5 py-2.5 text-xs text-[var(--foreground-muted)]">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]" />
        <p>
          Chaos, Convergence, and Topology simulations stay isolated from live project collections
          unless you explicitly run a live project action.
        </p>
      </div>
    </SettingsSectionPanel>
  );
}

export function BenchmarksSettingsSection({ projectBase }: { readonly projectBase: string }) {
  const { notify } = useToast();
  const [arenaCount, setArenaCount] = useState(() => countLocalArray(ARENA_HISTORY_KEY));
  const [suiteCount, setSuiteCount] = useState(() => countLocalArray(SUITE_HISTORY_KEY));
  const totalHistory = arenaCount + suiteCount;

  const handleClearHistory = () => {
    try {
      window.localStorage.removeItem(ARENA_HISTORY_KEY);
      window.localStorage.removeItem(SUITE_HISTORY_KEY);
      setArenaCount(0);
      setSuiteCount(0);
      notify({ title: 'Local benchmark history cleared', variant: 'info' });
    } catch {
      notify({ title: 'Unable to clear browser storage', variant: 'error' });
    }
  };

  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('benchmarks')}
      headerAction={
        <StudioLinkButton to={`${projectBase}/benchmarks`} label="Benchmarks" icon="speed" />
      }
    >
      <PolicyList>
        <PolicyRow
          label="Safety budget"
          hint={`Up to ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxDevices} devices · ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxConcurrency} concurrency · ${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxTrials} trials`}
          value={`${DEFAULT_BENCHMARK_SAFETY_BUDGET.maxOperations.toLocaleString()} ops`}
        />
        <PolicyRow
          label="Max payload per op"
          value={formatByteLimit(DEFAULT_BENCHMARK_SAFETY_BUDGET.maxPayloadBytes)}
        />
        <PolicyRow
          label="Max throughput drop"
          value={`${Math.round(DEFAULT_REGRESSION_POLICY.maxThroughputDropRatio * 100)}%`}
        />
        <PolicyRow
          label="Max P95 latency increase"
          value={`${Math.round(DEFAULT_REGRESSION_POLICY.maxP95IncreaseRatio * 100)}%`}
        />
        <PolicyRow
          label="Max memory increase"
          value={`${Math.round(DEFAULT_REGRESSION_POLICY.maxMemoryIncreaseRatio * 100)}%`}
        />
        <PolicyRow
          label="Browser history entries"
          hint={`${arenaCount} arena · ${suiteCount} suite runs stored on this device`}
          value={totalHistory.toLocaleString()}
          badge={
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={totalHistory === 0}
                  className="shrink-0 whitespace-nowrap [overflow-wrap:normal]"
                >
                  Clear
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent
                title="Clear local benchmark history?"
                description="Removes saved Arena and Suite benchmark runs from this browser's localStorage. Does not affect cloud data."
                confirmLabel="Clear history"
                destructive
                onConfirm={handleClearHistory}
              />
            </AlertDialog>
          }
        />
      </PolicyList>

      <div className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 px-3.5 py-2.5 text-xs text-[var(--foreground-muted)]">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]" />
        <p>
          Remote PostgreSQL / k6 load runners are not configured (
          <span className="font-mono">503 BENCHMARK_RUNNER_UNAVAILABLE</span>). Browser runners
          execute locally on this device.
        </p>
      </div>
    </SettingsSectionPanel>
  );
}

export function NotificationsSettingsSection({ config }: { readonly config: WebConfig }) {
  return (
    <SettingsSectionPanel meta={getSettingsSectionMeta('notifications')}>
      <p className="text-xs text-[var(--foreground-muted)]">
        These toggles control your personal in-app notifications across all workspaces.
        Project-specific webhook or email routing is not yet configured.
      </p>
      <NotificationPreferencesSection config={config} />
    </SettingsSectionPanel>
  );
}

const AUDIT_OUTCOME_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All outcomes' },
  { value: 'success', label: 'Success' },
  { value: 'denied', label: 'Denied' },
  { value: 'failure', label: 'Failure' },
];

export function AuditActivitySection({
  workspace,
  project,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
}) {
  const canReadAudit = roleHasPermission(workspace.role, 'audit:read');
  const workspaceBase = `/w/${encodeURIComponent(workspace.slug)}`;
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | AuditEventOutcome>('all');
  const [inspectedEvent, setInspectedEvent] = useState<AuditEventDto | null>(null);

  const auditQuery = useAuditEventsPageQuery(workspace.id, canReadAudit, {
    limit: 25,
    projectId: project.id,
    ...(outcomeFilter !== 'all' ? { outcome: outcomeFilter } : {}),
  });
  const membersQuery = useMembersQuery(workspace.id);

  const projectEvents = useMemo(() => auditQuery.data?.events ?? [], [auditQuery.data?.events]);
  const hasMore = Boolean(auditQuery.data?.hasMore);

  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('audit')}
      headerAction={
        canReadAudit ? (
          <StudioLinkButton
            to={`${workspaceBase}/activity`}
            label="Full audit log"
            icon="activity"
          />
        ) : null
      }
    >
      {!canReadAudit ? (
        <div className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-4">
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)]">
            <Icon name="lock" size={14} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium text-[var(--foreground)]">Audit access restricted</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              Viewing workspace and project audit logs requires Owner or Admin role.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--foreground-muted)]">
              Server-filtered immutable events for <span className="font-mono">{project.slug}</span>
              .
            </p>
            <Select
              aria-label="Filter project audit outcomes"
              value={outcomeFilter}
              onValueChange={(v) => setOutcomeFilter(v as 'all' | AuditEventOutcome)}
              options={AUDIT_OUTCOME_OPTIONS}
              className="h-8 w-36 text-xs"
            />
          </div>

          {auditQuery.isLoading ? (
            <ActivityTimelineSkeleton rows={4} />
          ) : auditQuery.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-4">
              <p className="text-xs text-[var(--foreground-muted)]">
                Unable to load project audit events right now.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void auditQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : projectEvents.length === 0 ? (
            <p className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-4 text-xs text-[var(--foreground-muted)]">
              {outcomeFilter === 'all'
                ? 'No audit events recorded for this project yet.'
                : `No ${outcomeFilter} audit events found for this project.`}
            </p>
          ) : (
            <div className="space-y-3">
              <WorkspaceActivityTimeline
                events={projectEvents}
                members={membersQuery.data ?? []}
                grouped
                expandable
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                  Showing {projectEvents.length}
                  {hasMore ? '+' : ''} server-filtered project events.
                </span>
                <div className="flex items-center gap-2">
                  {projectEvents[0] ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setInspectedEvent(projectEvents[0] ?? null)}
                    >
                      Inspect latest
                    </Button>
                  ) : null}
                  <Link
                    to={`${workspaceBase}/activity`}
                    className="text-xs font-medium text-[var(--foreground-muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
                  >
                    Open full log
                  </Link>
                </div>
              </div>
            </div>
          )}

          <AuditEventInspectorDialog
            event={inspectedEvent}
            members={membersQuery.data ?? []}
            open={inspectedEvent !== null}
            onOpenChange={(open) => {
              if (!open) setInspectedEvent(null);
            }}
          />
        </div>
      )}
    </SettingsSectionPanel>
  );
}

export function DangerZoneSection({
  workspace,
  project,
  config,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
  readonly config: WebConfig;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, getAccessToken } = useAuth();

  const [pendingAction, setPendingAction] = useState<'archive' | 'restore' | 'delete' | null>(null);
  const busy = pendingAction !== null;
  const [error, setError] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const isWritable = workspace.status === 'active' && project.status === 'active';
  const canArchive = isWritable && roleHasPermission(workspace.role, 'project:archive');
  const canRestore =
    workspace.status === 'active' &&
    project.status === 'archived' &&
    roleHasPermission(workspace.role, 'project:restore');
  const canDelete =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'project:delete');

  const confirmationMatches =
    confirmText.trim() === project.slug || confirmText.trim() === project.name;

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({
        queryKey: ['project', identity?.userId, workspace.id, project.slug],
      }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleStatusChange = async (action: 'archive' | 'restore') => {
    if (busy) return;
    setPendingAction(action);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in to update this project.');
        return;
      }
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidate();
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: action === 'archive' ? 'project.archived' : 'project.restored',
          scope: 'workspace',
          entityType: 'project',
          accountId: identity.userId,
          workspaceId: workspace.id,
          projectId: project.id,
          entityId: project.id,
          executionScope: 'live',
        });
      }
      setArchiveOpen(false);
      notify({
        title: action === 'archive' ? 'Project archived' : 'Project restored',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Unable to ${action} project.`);
    } finally {
      setPendingAction(null);
    }
  };

  const handleDelete = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canDelete || busy || !confirmationMatches) return;
    setPendingAction('delete');
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in to delete this project.');
        setPendingAction(null);
        return;
      }
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}`,
        token,
        { method: 'DELETE' },
      );
      await queryClient.invalidateQueries({
        queryKey: ['projects', identity?.userId, workspace.id],
      });
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: 'project.deleted',
          scope: 'workspace',
          entityType: 'project',
          accountId: identity.userId,
          workspaceId: workspace.id,
          projectId: project.id,
          entityId: project.id,
          executionScope: 'live',
        });
      }
      notify({ title: 'Project deleted', variant: 'info' });
      setDeleteOpen(false);
      void navigate(`${base}/projects`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete project.');
      setPendingAction(null);
    }
  };

  return (
    <SettingsSectionPanel meta={getSettingsSectionMeta('danger')}>
      {error ? <FieldError>{error}</FieldError> : null}

      {canArchive ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-semibold text-[var(--foreground)]">Archive project</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              Makes this project read-only until an Owner or Admin restores it.
            </p>
          </div>
          <div className="flex w-full justify-end sm:w-auto sm:shrink-0">
            <AlertDialog
              open={archiveOpen}
              onOpenChange={(open) => {
                if (open) {
                  setError(null);
                  setArchiveOpen(true);
                } else if (pendingAction !== 'archive') {
                  setArchiveOpen(false);
                }
              }}
            >
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  loading={pendingAction === 'archive'}
                  loadingText="Archiving…"
                  disabled={busy && pendingAction !== 'archive'}
                  className="shrink-0 whitespace-nowrap [overflow-wrap:normal]"
                >
                  Archive
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent
                title={`Archive "${project.name}"?`}
                description="Members will retain read access, but edits will be blocked until restored."
                confirmLabel="Archive project"
                loadingText="Archiving…"
                loading={pendingAction === 'archive'}
                preventCloseOnConfirm
                onConfirm={() => void handleStatusChange('archive')}
              />
            </AlertDialog>
          </div>
        </div>
      ) : null}

      {canRestore ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-semibold text-[var(--foreground)]">Restore project</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              Returns this project to active status so edits and sync resume.
            </p>
          </div>
          <div className="flex w-full justify-end sm:w-auto sm:shrink-0">
            <Button
              variant="outline"
              size="sm"
              loading={pendingAction === 'restore'}
              loadingText="Restoring…"
              disabled={busy && pendingAction !== 'restore'}
              className="shrink-0 whitespace-nowrap [overflow-wrap:normal]"
              onClick={() => void handleStatusChange('restore')}
            >
              Restore
            </Button>
          </div>
        </div>
      ) : null}

      {canDelete ? (
        <div
          className="relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-subtle)]/35 p-4 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundImage:
              'radial-gradient(color-mix(in srgb, var(--danger) 24%, transparent) 1px, transparent 1px)',
            backgroundSize: '12px 12px',
          }}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-semibold text-[var(--foreground)]">Delete project</p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              Permanently removes this project from the workspace. This cannot be undone.
            </p>
          </div>
          <div className="flex w-full justify-end sm:w-auto sm:shrink-0">
            <Button
              variant="destructive"
              size="sm"
              loading={pendingAction === 'delete'}
              loadingText="Deleting…"
              disabled={busy && pendingAction !== 'delete'}
              className="shrink-0 whitespace-nowrap [overflow-wrap:normal]"
              onClick={() => {
                setConfirmText('');
                setError(null);
                setDeleteOpen(true);
              }}
            >
              Delete permanently
            </Button>
          </div>
        </div>
      ) : !canArchive && !canRestore ? (
        <div className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-4">
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)]">
            <Icon name="lock" size={14} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium text-[var(--foreground)]">
              Lifecycle actions restricted
            </p>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
              Archiving, restoring, and deleting projects requires Owner or Admin role on an active
              workspace.
            </p>
          </div>
        </div>
      ) : null}

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!open && pendingAction === 'delete') return;
          setDeleteOpen(open);
          if (!open) setConfirmText('');
        }}
      >
        <DialogContent
          title={`Delete "${project.name}"?`}
          description="This permanently removes the project and cannot be undone."
        >
          <form className="space-y-4" onSubmit={(e) => void handleDelete(e)}>
            <FormField>
              <FieldLabel htmlFor="confirm-delete-project">
                Type{' '}
                <Badge tone="neutral" size="sm" className="mx-1 font-mono">
                  {project.slug}
                </Badge>{' '}
                to confirm
              </FieldLabel>
              <Input
                id="confirm-delete-project"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={project.slug}
                autoComplete="off"
                className="font-mono"
              />
            </FormField>
            {error ? <FieldError>{error}</FieldError> : null}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setDeleteOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                loading={pendingAction === 'delete'}
                loadingText="Deleting…"
                disabled={!confirmationMatches}
              >
                Delete project
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SettingsSectionPanel>
  );
}
