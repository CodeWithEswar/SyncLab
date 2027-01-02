import { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  ContextualEmptyState,
  CopyableValue,
  EmptyState,
  Icon,
  KeyValueList,
  LoadingState,
  SearchInput,
  Select,
  Sheet,
  SheetContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
  cn,
} from '@synclab/ui';
import type { UseLocalDatabaseResult } from '../../lib/sqlite/useLocalDatabase';
import {
  formatOperationTypeLabel,
  formatRelativeTime,
  formatShortId,
  type ProjectDeviceOption,
} from '../operation-studio/operations-api';
import { ApiClientError } from '../workspaces/workspace-api';

export type CloudOperationStatus = 'pending' | 'applied' | 'conflicted' | 'rejected';

export interface CloudOperationCounts {
  readonly total: number;
  readonly pending: number;
  readonly applied: number;
  readonly conflicted: number;
  readonly rejected: number;
}

export interface CloudOperationSummary {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly status: CloudOperationStatus;
  readonly payloadHash: string;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

const CLOUD_STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'applied', label: 'Acknowledged' },
  { value: 'conflicted', label: 'Conflicted' },
  { value: 'rejected', label: 'Rejected' },
] as const;

function cloudStatusTone(
  status: CloudOperationStatus,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' {
  switch (status) {
    case 'applied':
      return 'success';
    case 'pending':
      return 'info';
    case 'conflicted':
      return 'warning';
    case 'rejected':
      return 'danger';
  }
}

function cloudStatusLabel(status: CloudOperationStatus): string {
  switch (status) {
    case 'applied':
      return 'Acknowledged';
    case 'pending':
      return 'Pending';
    case 'conflicted':
      return 'Conflicted';
    case 'rejected':
      return 'Rejected';
  }
}

export interface ProjectQueueMetricsProps {
  readonly counts: CloudOperationCounts | null;
  readonly cloudStatusLabelText: string;
  readonly localOutboxCount: number | null;
  readonly localInboxCount: number | null;
  readonly localStatusLabelText: string;
}

export function ProjectQueueMetricGrid({
  counts,
  cloudStatusLabelText,
  localOutboxCount,
  localInboxCount,
  localStatusLabelText,
}: ProjectQueueMetricsProps) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
      <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <span className="truncate text-xs text-[var(--foreground-muted)]">Pending</span>
        <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
          {counts ? counts.pending : '—'}
        </span>
        <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
          {counts ? 'Awaiting commit' : cloudStatusLabelText}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <span className="truncate text-xs text-[var(--foreground-muted)]">Acknowledged</span>
        <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
          {counts ? counts.applied : '—'}
        </span>
        <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
          {counts ? 'Authoritative DB' : cloudStatusLabelText}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <span className="truncate text-xs text-[var(--foreground-muted)]">
          Conflicted / rejected
        </span>
        <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
          {counts ? counts.conflicted + counts.rejected : '—'}
        </span>
        <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
          {counts
            ? `${counts.conflicted} conflicted · ${counts.rejected} rejected`
            : cloudStatusLabelText}
        </span>
      </Card>
      <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <span className="truncate text-xs text-[var(--foreground-muted)]">Local outbox</span>
        <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
          {localOutboxCount !== null ? localOutboxCount : '—'}
        </span>
        <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
          {localInboxCount !== null ? `Inbox: ${localInboxCount} · OPFS` : localStatusLabelText}
        </span>
      </Card>
    </div>
  );
}

export interface ProjectQueueCapacityCardProps {
  readonly cloudCount: number | null;
  readonly localOutboxCount: number | null;
  readonly localInboxCount: number | null;
  readonly deviceCount: number;
  readonly schemaVersion: number | null;
  readonly onOpenLocalStorage: () => void;
}

/**
 * Honest project-mode capacity summary.
 * Never reuses hardcoded sandbox limits (20 ops / 64 KiB) for real projects.
 */
export function ProjectQueueCapacityCard({
  cloudCount,
  localOutboxCount,
  localInboxCount,
  deviceCount,
  schemaVersion,
  onOpenLocalStorage,
}: ProjectQueueCapacityCardProps) {
  return (
    <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Queue capacity
          </h2>
          <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
            Not configured
          </Badge>
        </div>
        <Button
          size="compact"
          variant="outline"
          className="shrink-0 whitespace-nowrap"
          onClick={onOpenLocalStorage}
        >
          Storage quota
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Cloud operations
          </p>
          <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
            {cloudCount !== null ? cloudCount : '—'}
          </p>
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Local OPFS outbox
          </p>
          <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
            {localOutboxCount !== null ? localOutboxCount : '—'}
          </p>
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Local OPFS inbox
          </p>
          <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
            {localInboxCount !== null ? localInboxCount : '—'}
          </p>
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Devices / schema
          </p>
          <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
            {deviceCount} · {schemaVersion !== null ? `v${schemaVersion}` : '—'}
          </p>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
        Per-project queue byte/count backpressure caps are not yet exposed by the API.
        Authoritative rows reflect <span className="font-mono">public.sync_operations</span>; browser
        SQLite worker inspection is currently read-only for table counts, schema, and encryption.
      </p>
    </Card>
  );
}

export interface ProjectQueueOperationsPanelProps {
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly isCloudUnconfigured: boolean;
  readonly operations: readonly CloudOperationSummary[];
  readonly devices: readonly ProjectDeviceOption[];
  readonly selectedDeviceId: string;
  readonly onDeviceFilterChange: (deviceId: string) => void;
  readonly onRetry: () => void;
  readonly onNavigate: (path: string) => void;
  readonly links: {
    readonly localStorage: string;
    readonly dataFoundation: string;
    readonly sync: string;
    readonly operations: string;
    readonly conflicts: string;
  };
  readonly filterMode?: 'all' | 'recovery';
}

export function ProjectQueueOperationsPanel({
  isAuthenticated,
  isLoading,
  isError,
  error,
  isCloudUnconfigured,
  operations,
  devices,
  selectedDeviceId,
  onDeviceFilterChange,
  onRetry,
  onNavigate,
  links,
  filterMode = 'all',
}: ProjectQueueOperationsPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CloudOperationStatus>('all');
  const [inspectOp, setInspectOp] = useState<CloudOperationSummary | null>(null);

  const deviceNameById = useMemo(
    () => new Map(devices.map((d) => [d.id, d.name])),
    [devices],
  );

  const scopedOps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return operations.filter((op) => {
      if (filterMode === 'recovery' && op.status !== 'conflicted' && op.status !== 'rejected') {
        return false;
      }
      if (filterMode === 'all' && statusFilter !== 'all' && op.status !== statusFilter) {
        return false;
      }
      if (selectedDeviceId !== 'all' && op.deviceId !== selectedDeviceId) {
        return false;
      }
      if (!q) return true;
      return (
        op.operationId.toLowerCase().includes(q) ||
        op.recordId.toLowerCase().includes(q) ||
        op.operationType.toLowerCase().includes(q) ||
        (op.collectionName?.toLowerCase().includes(q) ?? false) ||
        (op.collectionSlug?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [filterMode, operations, search, selectedDeviceId, statusFilter]);

  const errStatus = error instanceof ApiClientError ? error.status : undefined;

  if (!isAuthenticated) {
    return (
      <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <ContextualEmptyState
          domain="operations"
          scope="panel"
          title="Sign in to inspect project queues"
          description="Authenticated workspace members can view authoritative operations for their projects."
          primaryAction={
            <Button size="sm" variant="outline" onClick={() => onNavigate(links.localStorage)}>
              Open Local Storage
            </Button>
          }
        />
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
        <LoadingState label="Loading project operations…" />
      </Card>
    );
  }

  if (isError) {
    return (
      <Alert
        tone={errStatus === 403 ? 'warning' : 'danger'}
        title={
          errStatus === 403 ? 'Queue inspection restricted' : 'Unable to load project operations'
        }
        description={
          errStatus === 403
            ? 'Your workspace role does not grant operations:read permission.'
            : 'The API request failed. Live queue state cannot be verified right now.'
        }
        {...(errStatus === 403
          ? {}
          : {
              action: (
                <Button size="sm" variant="outline" onClick={onRetry}>
                  Try again
                </Button>
              ),
            })}
      />
    );
  }

  if (isCloudUnconfigured) {
    return (
      <div className="space-y-4">
        <Alert
          tone="info"
          title="Cloud PostgreSQL queue storage not configured"
          description="The API returned storageStatus: not_enabled_live. Configure DATABASE_URL on the server to inspect persisted sync operations."
          action={
            <Button size="sm" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          }
        />
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <EmptyState
            icon="queue"
            title="Project operation feed unavailable"
            description="No synthetic operations are injected into live projects. Switch to Sandbox mode to experiment with the queue state machine."
          />
        </Card>
      </div>
    );
  }

  const deviceFilterOptions = [
    { value: 'all', label: 'All devices' },
    ...devices.map((d) => ({ value: d.id, label: d.name })),
  ];

  const hasFilters =
    search.trim().length > 0 ||
    selectedDeviceId !== 'all' ||
    (filterMode === 'all' && statusFilter !== 'all');

  const inspectMetadataJson = inspectOp
    ? JSON.stringify(
        {
          operationId: inspectOp.operationId,
          operationType: inspectOp.operationType,
          protocolVersion: inspectOp.protocolVersion,
          collectionId: inspectOp.collectionId,
          collectionName: inspectOp.collectionName,
          recordId: inspectOp.recordId,
          deviceId: inspectOp.deviceId,
          baseRevision: inspectOp.baseRevision,
          resultRevision: inspectOp.resultRevision,
          status: inspectOp.status,
          payloadHash: inspectOp.payloadHash,
          receivedAt: inspectOp.receivedAt,
          processedAt: inspectOp.processedAt,
          errorCode: inspectOp.errorCode,
        },
        null,
        2,
      )
    : '';

  return (
    <div className="min-w-0 space-y-3">
      {/* Compact responsive toolbar */}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            placeholder="Search operation, record, or collection…"
            aria-label={filterMode === 'recovery' ? 'Search recovery queue' : 'Search project operations'}
          />
        </div>
        <div className="flex min-w-0 items-center gap-2">
          {devices.length > 0 ? (
            <div className="min-w-0 flex-1 sm:w-44 sm:flex-none">
              <Select
                aria-label="Filter by device"
                value={selectedDeviceId}
                onValueChange={onDeviceFilterChange}
                options={deviceFilterOptions}
              />
            </div>
          ) : null}
          {filterMode === 'all' ? (
            <div className="min-w-0 flex-1 sm:w-40 sm:flex-none">
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as 'all' | CloudOperationStatus)}
                options={CLOUD_STATUS_OPTIONS}
              />
            </div>
          ) : null}
        </div>
      </div>

      {scopedOps.length === 0 ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex flex-col items-center gap-3">
            <EmptyState
              icon="queue"
              title={
                filterMode === 'recovery'
                  ? hasFilters
                    ? 'No matching recovery operations'
                    : 'No conflicted or rejected operations'
                  : hasFilters
                    ? 'No matching operations'
                    : 'No cloud operations recorded'
              }
              description={
                filterMode === 'recovery'
                  ? 'Conflicted or rejected operations requiring attention will appear here.'
                  : hasFilters
                    ? 'Adjust your search, device, or status filter to view queued operations.'
                    : 'Operations pushed through Synchronization or Mutations will appear here.'
              }
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasFilters ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    onDeviceFilterChange('all');
                  }}
                >
                  Clear filters
                </Button>
              ) : filterMode === 'all' ? (
                <>
                  <Button size="sm" onClick={() => onNavigate(links.sync)}>
                    Open Synchronization
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onNavigate(links.dataFoundation)}
                  >
                    Open Data Foundation
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </Card>
      ) : (
        <>
          {/* Mobile & tablet card layout */}
          <div className="grid gap-2.5 lg:hidden">
            {scopedOps.map((op) => {
              const deviceLabel =
                (op.deviceId ? deviceNameById.get(op.deviceId) : undefined) ??
                (op.deviceId ? formatShortId(op.deviceId) : 'Server');
              return (
                <Card
                  key={op.operationId}
                  className="min-w-0 space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                        {formatOperationTypeLabel(op.operationType)}
                      </p>
                      <p className="truncate font-mono text-xs text-[var(--foreground-muted)]">
                        {formatShortId(op.operationId)}
                      </p>
                    </div>
                    <Badge
                      tone={cloudStatusTone(op.status)}
                      size="compact"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {cloudStatusLabel(op.status)}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)]/60 pt-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Collection</p>
                      <p className="truncate font-medium text-[var(--foreground)]">
                        {op.collectionName ?? op.collectionSlug ?? formatShortId(op.collectionId)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Device</p>
                      <p className="truncate text-[var(--foreground)]">{deviceLabel}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Revisions</p>
                      <p className="font-mono text-[var(--foreground)] tabular-nums">
                        {op.baseRevision ?? '—'} → {op.resultRevision ?? '—'}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Received</p>
                      <p className="text-[var(--foreground-muted)]">
                        {formatRelativeTime(op.receivedAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-[var(--border)]/60 pt-2.5">
                    {op.status === 'conflicted' ? (
                      <Button
                        size="compact"
                        variant="outline"
                        onClick={() => onNavigate(links.conflicts)}
                      >
                        Conflicts
                      </Button>
                    ) : null}
                    <Button size="compact" variant="secondary" onClick={() => setInspectOp(op)}>
                      Inspect
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop table layout — single bordered Table frame (--radius-panel) */}
          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Operation</TableHead>
                  <TableHead className="whitespace-nowrap">Collection</TableHead>
                  <TableHead className="whitespace-nowrap">Device</TableHead>
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                  <TableHead className="whitespace-nowrap">Revisions</TableHead>
                  <TableHead className="whitespace-nowrap">Received</TableHead>
                  <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scopedOps.map((op) => {
                  const deviceLabel =
                    (op.deviceId ? deviceNameById.get(op.deviceId) : undefined) ??
                    (op.deviceId ? formatShortId(op.deviceId) : 'Server');
                  return (
                    <TableRow key={op.operationId}>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium text-[var(--foreground)]">
                            {formatOperationTypeLabel(op.operationType)}
                          </span>
                          <CopyableValue
                            value={op.operationId}
                            displayValue={formatShortId(op.operationId)}
                            label="Copy operation ID"
                            className="w-fit"
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {op.collectionName ?? op.collectionSlug ?? formatShortId(op.collectionId)}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-[var(--foreground-muted)]">
                        {deviceLabel}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          tone={cloudStatusTone(op.status)}
                          size="compact"
                          className="whitespace-nowrap"
                        >
                          {cloudStatusLabel(op.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                        {op.baseRevision ?? '—'} → {op.resultRevision ?? '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Timestamp value={op.receivedAt} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button
                          size="compact"
                          variant="outline"
                          className="whitespace-nowrap"
                          onClick={() => setInspectOp(op)}
                        >
                          Inspect
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Sheet open={inspectOp !== null} onOpenChange={(open) => !open && setInspectOp(null)}>
        <SheetContent
          side="right"
          title="Operation metadata"
          description="Authoritative record from public.sync_operations (mutation payload omitted)."
          className="w-full max-w-xl"
          footer={
            inspectOp ? (
              <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setInspectOp(null);
                    onNavigate(links.operations);
                  }}
                >
                  Open Operation Inspector
                </Button>
                <div className="flex gap-2">
                  {inspectOp.status === 'conflicted' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setInspectOp(null);
                        onNavigate(links.conflicts);
                      }}
                    >
                      Resolve conflict
                    </Button>
                  ) : null}
                  <Button size="sm" onClick={() => setInspectOp(null)}>
                    Close
                  </Button>
                </div>
              </div>
            ) : undefined
          }
        >
          {inspectOp ? (
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone={cloudStatusTone(inspectOp.status)} size="compact">
                  {cloudStatusLabel(inspectOp.status)}
                </Badge>
                <CopyableValue
                  value={inspectOp.payloadHash}
                  displayValue={`SHA-256: ${formatShortId(inspectOp.payloadHash)}`}
                  label="Copy payload SHA-256"
                />
              </div>

              <KeyValueList
                items={[
                  {
                    label: 'Operation ID',
                    value: (
                      <CopyableValue
                        value={inspectOp.operationId}
                        displayValue={formatShortId(inspectOp.operationId)}
                        label="Copy operation ID"
                      />
                    ),
                  },
                  {
                    label: 'Record ID',
                    value: (
                      <CopyableValue
                        value={inspectOp.recordId}
                        displayValue={formatShortId(inspectOp.recordId)}
                        label="Copy record ID"
                      />
                    ),
                  },
                  {
                    label: 'Collection',
                    value:
                      inspectOp.collectionName ??
                      inspectOp.collectionSlug ??
                      formatShortId(inspectOp.collectionId),
                  },
                  {
                    label: 'Type / Protocol',
                    value: `${inspectOp.operationType} · v${inspectOp.protocolVersion}`,
                    mono: true,
                  },
                  {
                    label: 'Revisions',
                    value: `${inspectOp.baseRevision ?? '—'} → ${inspectOp.resultRevision ?? '—'}`,
                    mono: true,
                  },
                  {
                    label: 'Received',
                    value: <Timestamp value={inspectOp.receivedAt} />,
                  },
                  ...(inspectOp.errorCode
                    ? [{ label: 'Error code', value: inspectOp.errorCode, mono: true }]
                    : []),
                ]}
              />

              <CodeBlock
                title="Metadata snapshot"
                language="json"
                code={inspectMetadataJson}
                allowCopy
                allowWrapToggle
                allowDownload
                filename={`operation-${inspectOp.operationId.slice(0, 8)}.json`}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export interface ProjectQueueLocalPanelProps {
  readonly localDb: UseLocalDatabaseResult;
  readonly localBadge: {
    readonly tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline';
    readonly label: string;
  };
  readonly onOpenLocalStorage: () => void;
}

export function ProjectQueueInboxPanel({
  localDb,
  localBadge,
  onOpenLocalStorage,
}: ProjectQueueLocalPanelProps) {
  const counts = localDb.tableCounts;
  const rows = [
    { label: 'Local inbox', table: 'local_inbox', count: counts?.['local_inbox'] ?? null },
    { label: 'Local outbox', table: 'local_outbox', count: counts?.['local_outbox'] ?? null },
    {
      label: 'Checkpoints',
      table: 'local_sync_checkpoints',
      count: counts?.['local_sync_checkpoints'] ?? null,
    },
    {
      label: 'Receipts',
      table: 'local_operation_receipts',
      count: counts?.['local_operation_receipts'] ?? null,
    },
  ];

  return (
    <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Local OPFS SQLite tables
          </h2>
          <Badge tone={localBadge.tone} size="compact" className="shrink-0 whitespace-nowrap">
            {localBadge.label}
          </Badge>
        </div>
        <Button size="compact" variant="outline" onClick={onOpenLocalStorage}>
          Open Local Storage
        </Button>
      </div>

      {localDb.status === 'initializing' ? (
        <LoadingState label="Opening browser OPFS SQLite database…" />
      ) : localDb.status === 'failed' || localDb.status === 'locked' ? (
        <Alert
          tone={localDb.status === 'locked' ? 'warning' : 'danger'}
          title={
            localDb.status === 'locked'
              ? 'Local database is locked by another tab'
              : 'Unable to open browser OPFS SQLite database'
          }
          description={
            localDb.errorMessage ??
            'Retry opening the isolated background Worker database for this project.'
          }
          action={
            <Button size="sm" variant="outline" onClick={() => void localDb.openDatabase(false)}>
              Retry DB
            </Button>
          }
        />
      ) : localDb.status === 'unsupported' ? (
        <Alert
          tone="info"
          title="OPFS SQLite unavailable in this browser"
          description="This browser context does not expose Web Workers, WebAssembly, or OPFS support."
        />
      ) : localDb.status === 'ready' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {rows.map((item) => (
              <div
                key={item.table}
                className="min-w-0 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-3"
              >
                <p className="truncate text-xs text-[var(--foreground-muted)]">{item.label}</p>
                <p className="mt-1 font-mono text-lg font-bold text-[var(--foreground)] tabular-nums">
                  {item.count ?? 0}
                </p>
                <p className="truncate font-mono text-[0.625rem] text-[var(--foreground-subtle)]">
                  {item.table}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            Browser worker inspection exposes verified table counts and read-only browsing. Open
            Local Storage to inspect individual inbox or checkpoint rows.
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <EmptyState
            icon="database"
            title="Local OPFS database not opened"
            description="Open the isolated browser SQLite Worker database to inspect local_inbox and local_outbox counts."
          />
          <Button size="sm" onClick={() => void localDb.openDatabase(false)}>
            Open DB
          </Button>
        </div>
      )}
    </Card>
  );
}

export interface ProjectQueueDiagnosticsPanelProps {
  readonly cloudBadge: {
    readonly tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline';
    readonly label: string;
  };
  readonly localBadge: {
    readonly tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline';
    readonly label: string;
  };
  readonly storageStatus: string | undefined;
  readonly schemaVersion: number | null;
  readonly deviceCount: number;
  readonly persistenceMode: string | null;
  readonly links: {
    readonly localStorage: string;
    readonly dataFoundation: string;
    readonly sync: string;
    readonly devices: string;
    readonly conflicts: string;
    readonly operations: string;
  };
  readonly onNavigate: (path: string) => void;
}

export function ProjectQueueDiagnosticsPanel({
  cloudBadge,
  localBadge,
  storageStatus,
  schemaVersion,
  deviceCount,
  persistenceMode,
  links,
  onNavigate,
}: ProjectQueueDiagnosticsPanelProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Runtime boundaries</h2>
          <Badge tone={cloudBadge.tone} size="compact">
            {cloudBadge.label}
          </Badge>
        </div>
        <KeyValueList
          items={[
            { label: 'Authoritative source', value: 'public.sync_operations (PG)', mono: true },
            { label: 'API storage status', value: storageStatus ?? 'unchecked', mono: true },
            { label: 'Local SQLite worker', value: localBadge.label },
            { label: 'Persistence mode', value: persistenceMode ?? 'unavailable', mono: true },
            {
              label: 'Local schema version',
              value: schemaVersion !== null ? `v${schemaVersion}` : '—',
              mono: true,
            },
            { label: 'Registered devices', value: String(deviceCount), mono: true },
            {
              label: 'Worker queue writes',
              value: 'Read/inspect only (QUE-001 honest boundary)',
            },
          ]}
        />
      </Card>

      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">Connected modules</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { label: 'Operation Inspector', to: links.operations, icon: 'queue' as const },
            { label: 'Synchronization', to: links.sync, icon: 'syncArrows' as const },
            { label: 'Local Storage', to: links.localStorage, icon: 'database' as const },
            { label: 'Data Foundation', to: links.dataFoundation, icon: 'storage' as const },
            { label: 'Devices', to: links.devices, icon: 'device' as const },
            { label: 'Conflicts', to: links.conflicts, icon: 'conflict' as const },
          ].map((item) => (
            <button
              key={item.to}
              type="button"
              onClick={() => onNavigate(item.to)}
              className={cn(
                'flex items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--foreground)] transition-colors',
                'hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              )}
            >
              <span className="flex min-w-0 items-center gap-2 truncate">
                <Icon name={item.icon} size={14} className="shrink-0 text-[var(--foreground-muted)]" />
                <span className="truncate">{item.label}</span>
              </span>
              <Icon name="arrowRight" size={14} className="shrink-0 text-[var(--foreground-subtle)]" />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
