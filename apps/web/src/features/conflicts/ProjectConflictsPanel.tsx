import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  SearchInput,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
  Tooltip,
  useToast,
} from '@synclab/ui';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ConflictInspector } from './ConflictInspector';
import {
  conflictStatusTone,
  fetchProjectConflicts,
  formatConflictStatusLabel,
  formatConflictTypeLabel,
  resolveProjectConflict,
  truncateConflictId,
  type ProjectConflictDto,
  type ProjectConflictStatus,
  type ProjectResolutionStrategy,
} from './conflicts-api';

export interface ProjectConflictsPanelProps {
  readonly apiBaseUrl: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly mode: 'open' | 'history';
  readonly onOpenLaboratory: () => void;
}

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'open', label: 'Unresolved' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
] as const;

export function ProjectConflictsPanel({
  apiBaseUrl,
  workspaceId,
  projectId,
  mode,
  onOpenLaboratory,
}: ProjectConflictsPanelProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, getAccessToken } = useAuth();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectConflictStatus>(
    mode === 'open' ? 'open' : 'all',
  );
  const [selected, setSelected] = useState<ProjectConflictDto | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const queryStatus: 'all' | ProjectConflictStatus = mode === 'history' ? 'all' : statusFilter;

  const conflictsQuery = useQuery({
    queryKey: queryKeys.conflicts.list(identity?.userId, workspaceId, projectId, queryStatus),
    enabled: Boolean(workspaceId && projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectConflicts(apiBaseUrl, token, workspaceId, projectId, queryStatus, signal);
    },
  });

  const rows = useMemo(() => {
    const items = conflictsQuery.data?.conflicts ?? [];
    const scoped =
      mode === 'history' ? items.filter((c) => c.status !== 'open') : items;
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((c) =>
      `${c.id} ${c.recordId} ${c.collectionName ?? ''} ${c.collectionSlug ?? ''} ${c.deviceName ?? ''} ${c.conflictType} ${formatConflictTypeLabel(c.conflictType)}`
        .toLowerCase()
        .includes(q),
    );
  }, [conflictsQuery.data?.conflicts, mode, search]);

  const counts = conflictsQuery.data?.counts;
  const offline = conflictsQuery.data?.storageStatus === 'not_enabled_live';

  const handleResolve = async (input: {
    readonly conflict: ProjectConflictDto;
    readonly status: 'resolved' | 'dismissed';
    readonly strategy: ProjectResolutionStrategy;
    readonly resolvedPayload?: Record<string, unknown>;
  }) => {
    setResolving(true);
    setResolveError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const res = await resolveProjectConflict(
        apiBaseUrl,
        token,
        workspaceId,
        projectId,
        input.conflict.id,
        {
          status: input.status,
          strategy: input.strategy,
          expectedServerRevision: input.conflict.serverRevision,
          ...(input.resolvedPayload ? { resolvedPayload: input.resolvedPayload } : {}),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.conflicts.projectPrefix(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.operations(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.receipts(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.changeLog(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.summary(identity?.userId, workspaceId, projectId),
        }),
      ]);
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: 'conflict.resolved',
          scope: 'project',
          entityType: 'conflict',
          accountId: identity.userId,
          workspaceId,
          projectId,
          entityId: input.conflict.id,
          executionScope: 'live',
        });
      }
      setSelected(null);
      notify({
        title: input.status === 'dismissed' ? 'Conflict dismissed' : 'Conflict resolved',
        description: res.appliedRevision
          ? `Record updated to v${res.appliedRevision} (change seq #${res.changeLogSequence ?? '—'}).`
          : 'Resolution recorded atomically.',
        variant: 'success',
      });
    } catch (err) {
      setResolveError(err instanceof Error ? err.message : 'Unable to resolve conflict.');
    } finally {
      setResolving(false);
    }
  };

  if (conflictsQuery.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading project conflicts">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-[var(--radius-card)]" />
          ))}
        </div>
        <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mode === 'open' ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Unresolved', value: offline || !counts ? '—' : String(counts.open) },
            { label: 'Resolved', value: offline || !counts ? '—' : String(counts.resolved) },
            { label: 'Dismissed', value: offline || !counts ? '—' : String(counts.dismissed) },
            { label: 'Total', value: offline || !counts ? '—' : String(counts.total) },
          ].map((kpi) => (
            <Card
              key={kpi.label}
              className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <span className="text-xs text-[var(--foreground-muted)]">{kpi.label}</span>
              <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
                {kpi.value}
              </span>
            </Card>
          ))}
        </div>
      ) : null}

      {offline ? (
        <Alert
          tone="warning"
          title="PostgreSQL conflict storage unavailable"
          description="Set DATABASE_URL on the API server to inspect and resolve authoritative project conflicts. Use Laboratory mode to explore merge algorithms safely."
          action={
            <Button size="sm" variant="outline" onClick={onOpenLaboratory}>
              Open Laboratory
            </Button>
          }
        />
      ) : null}

      {conflictsQuery.error ? (
        <Alert
          tone="danger"
          title="Unable to load conflicts"
          description={conflictsQuery.error.message}
          action={
            <Button size="sm" variant="outline" onClick={() => void conflictsQuery.refetch()}>
              Retry
            </Button>
          }
        />
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <SearchInput
            aria-label="Search conflicts"
            placeholder="Search record, collection, or device…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {mode === 'open' ? (
            <div className="w-40">
              <Select
                aria-label="Filter conflicts by status"
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as 'all' | ProjectConflictStatus)}
                options={STATUS_FILTER_OPTIONS}
              />
            </div>
          ) : null}
          <Tooltip content="Refresh conflicts">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Refresh conflicts"
              onClick={() => void conflictsQuery.refetch()}
              className="size-9 min-h-0 shrink-0 rounded-full p-0"
            >
              <Icon
                name="refresh"
                size={14}
                {...(conflictsQuery.isFetching ? { className: 'animate-spin' } : {})}
              />
            </Button>
          </Tooltip>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="conflict"
          title={
            mode === 'history'
              ? 'No resolved conflicts yet'
              : statusFilter === 'open'
                ? 'No unresolved conflicts'
                : 'No conflicts found'
          }
          description={
            mode === 'history'
              ? 'Resolved and dismissed conflicts for this project will appear here.'
              : 'Concurrent replica edits that require review appear here automatically. Explore merge strategies anytime in the Laboratory tab.'
          }
          primaryAction={
            <Button size="sm" variant="secondary" onClick={onOpenLaboratory}>
              Open Laboratory
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-2.5 sm:hidden">
            {rows.map((c) => (
              <Card
                key={c.id}
                className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--foreground)]">
                      {formatConflictTypeLabel(c.conflictType)}
                    </p>
                    <p className="truncate text-[var(--foreground-muted)]">
                      {c.collectionName ?? c.collectionSlug ?? 'Collection'} ·{' '}
                      <span className="font-mono">{truncateConflictId(c.recordId)}</span>
                    </p>
                  </div>
                  <Badge tone={conflictStatusTone(c.status)} size="compact" className="shrink-0">
                    {formatConflictStatusLabel(c.status)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2 text-[var(--foreground-muted)]">
                  <span className="truncate">{c.deviceName ?? 'Unknown device'}</span>
                  <Timestamp value={c.createdAt} mode="local" />
                </div>
                <div className="flex justify-end border-t border-[var(--border)]/70 pt-2">
                  <Button
                    size="compact"
                    variant="secondary"
                    onClick={() => {
                      setResolveError(null);
                      setSelected(c);
                    }}
                  >
                    {c.status === 'open' ? 'Review & resolve' : 'Inspect'}
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block">
            <ExpandableTable
              title={`${mode === 'history' ? 'Resolution history' : 'Project conflicts'} (${rows.length})`}
            >
              <Table className="min-w-[44rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Conflict</TableHead>
                    <TableHead>Collection</TableHead>
                    <TableHead>Device</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Detected</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="min-w-0">
                        <p className="font-medium text-[var(--foreground)]">
                          {formatConflictTypeLabel(c.conflictType)}
                        </p>
                        <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                          {truncateConflictId(c.recordId)}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {c.collectionName ?? c.collectionSlug ?? '—'}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {c.deviceName ?? '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge tone={conflictStatusTone(c.status)} size="compact">
                          {formatConflictStatusLabel(c.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Timestamp value={c.createdAt} mode="local" />
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          size="compact"
                          variant="ghost"
                          onClick={() => {
                            setResolveError(null);
                            setSelected(c);
                          }}
                        >
                          {c.status === 'open' ? 'Review' : 'Inspect'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ExpandableTable>
          </div>
        </>
      )}

      <ConflictInspector
        conflict={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open && !resolving) {
            setSelected(null);
            setResolveError(null);
          }
        }}
        resolving={resolving}
        resolveError={resolveError}
        onResolve={handleResolve}
      />
    </div>
  );
}
