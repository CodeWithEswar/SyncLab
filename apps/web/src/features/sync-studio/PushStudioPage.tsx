import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SegmentedControl,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
  useToast,
  type SegmentedOption,
} from '@synclab/ui';
import type { MutationContext } from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
import {
  InspectorContent,
  InspectorFooter,
  InspectorHeader,
  ResponsiveInspector,
} from '../../components/inspection';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import { createLab, type LabNetworkMode } from '../devices/lab';
import { useReplicaPicker } from '../devices/ReplicaPicker';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import {
  useProjectQuery,
  useProjectsQuery,
  useWorkspaceQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { ExecutionTimeline } from './ExecutionTimeline';
import { PushSyncLiveView } from './PushSyncLiveView';
import { SyncPipelineStrip } from './SyncPipelineStrip';
import {
  fetchApiReadiness,
  humanizeSyncLifecycle,
  outcomeBadgeTone,
  truncateSyncId,
  type SyncStudioMode,
} from './sync-types';

const SANDBOX_CONTEXT: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: true,
};

const LAST_SYNC_PROJECT_KEY = 'synclab.sync.lastProject.v1';

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastSyncProject(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_SYNC_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProjectRef>;
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug.length > 0 &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug.length > 0
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastSyncProject(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_SYNC_PROJECT_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

const NETWORK_MODE_OPTIONS = [
  { value: 'normal', label: 'Normal delivery' },
  { value: 'lose-response', label: 'Lose response after commit' },
  { value: 'offline', label: 'Offline before request' },
] as const;

const NETWORK_MODE_LABELS: Readonly<Record<LabNetworkMode, string>> = {
  normal: 'Normal delivery',
  'lose-response': 'Lose response after commit',
  offline: 'Offline before request',
};

const STUDIO_MODE_OPTIONS: readonly SegmentedOption<SyncStudioMode>[] = [
  { value: 'live', label: 'Live project', icon: 'network' },
  { value: 'simulation', label: 'Simulation', icon: 'testTube' },
];

function useSimulationState(apiBaseUrl: string, enabled: boolean) {
  const { notify } = useToast();
  const readinessQuery = useQuery({
    queryKey: ['api-readiness', apiBaseUrl],
    enabled,
    queryFn: ({ signal }) => fetchApiReadiness(apiBaseUrl, signal),
    staleTime: 30_000,
  });
  const livePgReady = readinessQuery.data?.checks.postgres?.status === 'ready';

  const networkModeRef = useRef<LabNetworkMode>('normal');
  const [instanceKey, setInstanceKey] = useState(0);

  const engines = useMemo(() => {
    void instanceKey;
    return createLab(SANDBOX_CONTEXT, networkModeRef);
  }, [instanceKey]);

  const [tick, setTick] = useState(0);
  const [networkMode, setNetworkMode] = useState<LabNetworkMode>('normal');
  const [pushing, setPushing] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const bump = () => setTick((t) => t + 1);
  const setNetMode = (next: LabNetworkMode) => {
    networkModeRef.current = next;
    setNetworkMode(next);
  };

  const queueSnapshot = useMemo(() => {
    void tick;
    return engines.qEngine.getSnapshot();
  }, [engines, tick]);
  const operations = useMemo(() => {
    void tick;
    return engines.qStore.listOperations();
  }, [engines, tick]);
  const requestHistory = useMemo(() => {
    void tick;
    return engines.pushEngine.getRequestHistory();
  }, [engines, tick]);
  const localReceipts = useMemo(() => {
    void tick;
    return engines.recStore.listReceipts();
  }, [engines, tick]);
  const metrics = useMemo(() => {
    void tick;
    return engines.pushEngine.getMetrics();
  }, [engines, tick]);
  const srvReceipts = useMemo(() => {
    void tick;
    return [...engines.serverLedger.receipts.values()];
  }, [engines, tick]);
  const srvChangeLog = useMemo(() => {
    void tick;
    return [...engines.serverLedger.changeLog];
  }, [engines, tick]);
  const runs = useMemo(() => {
    void tick;
    return [...engines.runs];
  }, [engines, tick]);

  const latestSummary = runs[0] ?? null;
  const pendingCount = queueSnapshot.countsByStatus.pending;
  const ackCount = queueSnapshot.countsByStatus.acknowledged;
  const unknownCount = queueSnapshot.outcomeUnknownCount;

  const statusMeta = latestSummary
    ? humanizeSyncLifecycle(latestSummary.lifecycle, unknownCount > 0)
    : humanizeSyncLifecycle('idle');

  const handleQueueCreate = async () => {
    const opId = generateOperationId();
    const res = await engines.mutEngine.execute(
      SANDBOX_CONTEXT,
      {
        type: 'create',
        operationId: opId,
        collectionId: engines.collectionId,
        recordId: generateOperationId(),
        payload: { product: 'Rice batch', qty: 100 },
        schemaVersion: 1,
      },
      { policy: { role: 'editor', authState: 'guest-local' } },
    );
    if (res.status === 'committed') {
      const entry = engines.mutStore.getOutboxEntry(opId);
      if (entry) engines.qStore.seedFromOutboxEntry(entry);
      bump();
      notify({
        title: 'Queued local operation',
        description: `seq #${res.localSequence}`,
        variant: 'success',
      });
    }
  };

  const handlePush = async () => {
    if (pushing) return;
    setPushing(true);
    try {
      const summary = await engines.pushEngine.executePush({
        ownerId: 'studio-push-runner',
        maxBatches: 3,
      });
      engines.runs = [summary, ...engines.runs].slice(0, 20);
      setSelectedRunId(summary.runId);
      engines.lastSyncMode = 'push';
      bump();
    } finally {
      setPushing(false);
    }
  };

  const handleRequeueUnknown = (operationId: string) => {
    engines.qEngine.transitionOperation({
      operationId,
      toStatus: 'pending',
      actor: 'studio-operator',
      reason: 'Replaying original operationId to reconcile unknown outcome',
    });
    bump();
    notify({
      title: 'Queued for safe replay',
      description: 'Original operationId preserved for idempotent receipt verification.',
      variant: 'info',
    });
  };

  const handleRecoverAllUnknown = async () => {
    const unknownOps = engines.qStore
      .listOperations()
      .filter((op) => op.status === 'outcome_unknown');
    if (unknownOps.length === 0) return;
    for (const op of unknownOps) {
      engines.qEngine.transitionOperation({
        operationId: op.operationId,
        toStatus: 'pending',
        actor: 'studio-operator',
        reason: 'Reconciling unknown outcome via idempotent replay',
      });
    }
    bump();
    await handlePush();
  };

  const handlePullSandbox = () => {
    const after = BigInt(engines.pullCursor);
    const unseen = engines.serverLedger.changeLog.filter(
      (c) => BigInt(c.changeLogSequence) > after,
    );
    if (unseen.length > 0) {
      const next = unseen[unseen.length - 1]?.changeLogSequence ?? engines.pullCursor;
      engines.pullCursor = next;
      engines.lastPullCount += unseen.length;
    }
    engines.lastSyncMode = 'pull';
    bump();
    notify({
      title: `Pull complete: ${unseen.length} change(s)`,
      description: `Checkpoint at seq #${engines.pullCursor}`,
      variant: 'info',
    });
  };

  const handleSyncNow = async () => {
    if (unknownCount > 0 && pendingCount === 0) {
      await handleRecoverAllUnknown();
      handlePullSandbox();
      engines.lastSyncMode = 'bidirectional';
      bump();
      return;
    }
    await handlePush();
    handlePullSandbox();
    engines.lastSyncMode = 'bidirectional';
    bump();
  };

  const handleClearTimeline = () => {
    engines.runs = [];
    setSelectedRunId(null);
    bump();
  };

  const handleResetSandbox = () => {
    setResetOpen(false);
    setConfigOpen(false);
    setSelectedRunId(null);
    setActiveTab('overview');
    setInstanceKey((k) => k + 1);
    bump();
    notify({
      title: 'Simulation reset',
      description: 'Isolated in-memory state cleared. Real project records untouched.',
      variant: 'info',
    });
  };

  return (
    <div className="space-y-4">
      {/* Compact synchronization control card with progressive disclosure */}
      <Card className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {statusMeta.label}
              </span>
              <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                Simulation
              </Badge>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="icon"
                    size="compact"
                    aria-label="Simulation environment details"
                    className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="info" size={13} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 space-y-2 p-3.5 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">Isolated sync sandbox</p>
                  <p className="leading-relaxed text-[var(--foreground-muted)]">
                    Runs the real <code className="font-mono">PushSyncEngine</code>, ack validator,
                    and in-memory receipt ledger. Faults injected here never modify project records.
                  </p>
                  <div className="flex items-center justify-between border-t border-[var(--border)] pt-2 text-[0.6875rem]">
                    <span className="text-[var(--foreground-muted)]">Live PostgreSQL API</span>
                    <span className="font-mono text-[var(--foreground)]">
                      {readinessQuery.isLoading
                        ? 'checking…'
                        : livePgReady
                          ? 'ready'
                          : readinessQuery.isError
                            ? 'unreachable'
                            : 'not configured'}
                    </span>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--foreground-muted)]">
              <span>{NETWORK_MODE_LABELS[networkMode]}</span>
              <span className="font-mono tabular-nums">Checkpoint #{engines.pullCursor}</span>
              {latestSummary ? (
                <Timestamp value={latestSummary.completedAt ?? latestSummary.startedAt} mode="time" />
              ) : null}
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap sm:justify-end">
            <Button
              type="button"
              size="sm"
              loading={pushing}
              loadingText="Synchronizing…"
              disabled={pushing}
              className="h-9 flex-1 rounded-full px-4 text-xs whitespace-nowrap sm:flex-none"
              onClick={() => void handleSyncNow()}
            >
              {unknownCount > 0 && pendingCount === 0 ? 'Recover outcome' : 'Sync now'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-9 shrink-0 rounded-full px-3.5 text-xs whitespace-nowrap"
              onClick={() => setConfigOpen(true)}
            >
              <Icon name="settings" size={14} />
              Configure
            </Button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="icon"
                  aria-label="More sync actions"
                  className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                >
                  <Icon name="more" size={15} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[14rem]">
                <DropdownMenuLabel>Operations</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => void handleQueueCreate()}>
                  <Icon name="add" size={14} />
                  Queue local record
                </DropdownMenuItem>
                <DropdownMenuItem disabled={pushing} onSelect={() => void handlePush()}>
                  <Icon name="syncArrows" size={14} />
                  Push changes ({pendingCount})
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handlePullSandbox}>
                  <Icon name="download" size={14} />
                  Pull changes
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>Recovery</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={unknownCount === 0 || pushing}
                  onSelect={() => void handleRecoverAllUnknown()}
                >
                  <Icon name="recovery" size={14} />
                  Reconcile unknown ({unknownCount})
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>Simulation</DropdownMenuLabel>
                <DropdownMenuItem destructive onSelect={() => setResetOpen(true)}>
                  <Icon name="delete" size={14} />
                  Reset simulation
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>

      {unknownCount > 0 ? (
        <Alert
          tone="warning"
          title="Confirmation pending — response interrupted"
          description={`${unknownCount} operation(s) were sent, but the response was lost. Server receipt ledger may already hold the commit; replay safely with the original operation ID to reconcile without duplicates.`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={pushing}
                onClick={() => void handleRecoverAllUnknown()}
              >
                Reconcile receipts
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setActiveTab('operations')}>
                Inspect
              </Button>
            </div>
          }
        />
      ) : null}

      {/* 4 responsive KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Pending</span>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {pendingCount}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Acknowledged</span>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {ackCount}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Duplicate replays</span>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {metrics.totalDuplicates}
          </span>
        </Card>
        <Card
          className={`flex flex-col gap-1 rounded-[var(--radius-card)] border p-4 ${
            unknownCount > 0
              ? 'border-[var(--warning-border)] bg-[var(--warning-bg)]'
              : 'border-[var(--border)] bg-[var(--surface)]'
          }`}
        >
          <span
            className={`text-xs ${
              unknownCount > 0
                ? 'text-[var(--warning-foreground)]'
                : 'text-[var(--foreground-muted)]'
            }`}
          >
            Unknown outcomes
          </span>
          <span
            className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${
              unknownCount > 0 ? 'text-[var(--warning-foreground)]' : 'text-[var(--foreground)]'
            }`}
          >
            {unknownCount}
          </span>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="inline-flex w-max min-w-full flex-nowrap sm:w-auto sm:min-w-0">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Overview
            </TabsTrigger>
            <TabsTrigger value="operations" className="whitespace-nowrap">
              Operations ({operations.length})
            </TabsTrigger>
            <TabsTrigger value="requests" className="whitespace-nowrap">
              Requests ({requestHistory.length})
            </TabsTrigger>
            <TabsTrigger value="receipts" className="whitespace-nowrap">
              Receipts ({srvReceipts.length})
            </TabsTrigger>
            <TabsTrigger value="change-log" className="whitespace-nowrap">
              Change Log ({srvChangeLog.length})
            </TabsTrigger>
            <TabsTrigger value="checkpoints" className="whitespace-nowrap">
              Checkpoints
            </TabsTrigger>
            <TabsTrigger value="idempotency" className="whitespace-nowrap">
              Idempotency
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="space-y-4">
          <SyncPipelineStrip
            stages={[
              {
                id: 'sim-local',
                label: 'Local SQLite',
                detail: `${pendingCount} pending op${pendingCount === 1 ? '' : 's'}`,
                icon: 'storage',
                tone: pendingCount > 0 ? 'info' : 'neutral',
                onClick: () => setActiveTab('operations'),
              },
              {
                id: 'sim-push',
                label: 'Push Sync',
                detail:
                  networkMode === 'offline'
                    ? 'Offline policy'
                    : networkMode === 'lose-response'
                      ? 'Drop response'
                      : 'Ready to dispatch',
                icon: 'syncArrows',
                tone:
                  networkMode === 'offline'
                    ? 'danger'
                    : networkMode === 'lose-response'
                      ? 'warning'
                      : 'success',
                onClick: () => setConfigOpen(true),
              },
              {
                id: 'sim-server',
                label: 'Authoritative server',
                detail: `${srvReceipts.length} committed receipt${srvReceipts.length === 1 ? '' : 's'}`,
                icon: 'database',
                tone: srvReceipts.length > 0 ? 'success' : 'neutral',
                onClick: () => setActiveTab('receipts'),
              },
              {
                id: 'sim-pull',
                label: 'Pull Sync',
                detail: `Checkpoint #${engines.pullCursor}`,
                icon: 'download',
                tone: Number(engines.pullCursor) > 0 ? 'success' : 'neutral',
                onClick: () => setActiveTab('checkpoints'),
              },
            ]}
          />

          <ExecutionTimeline
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={setSelectedRunId}
            onClearHistory={handleClearTimeline}
          />
        </TabsContent>

        <TabsContent value="operations">
          {operations.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="queue"
              title="No local operations queued"
              description="Queue a simulated local record mutation to inspect outbox ordering, push delivery, and receipt reconciliation."
              primaryAction={
                <Button size="sm" variant="secondary" onClick={() => void handleQueueCreate()}>
                  Queue local record
                </Button>
              }
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {operations.map((op) => (
                  <Card
                    key={op.operationId}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                        #{op.localSequence} · {op.operationType}
                      </span>
                      <Badge
                        tone={outcomeBadgeTone(op.status)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {op.status}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[var(--foreground-muted)]">
                      {truncateSyncId(op.operationId)}
                    </p>
                    {op.status === 'outcome_unknown' ? (
                      <div className="flex justify-end border-t border-[var(--border)]/70 pt-2">
                        <Button
                          size="compact"
                          variant="outline"
                          onClick={() => handleRequeueUnknown(op.operationId)}
                        >
                          Replay same ID
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable title={`Operations (${operations.length})`}>
                  <Table className="min-w-[34rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Type</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {operations.map((op) => (
                        <TableRow key={op.operationId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.localSequence}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(op.operationId)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.operationType}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              tone={outcomeBadgeTone(op.status)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {op.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            {op.status === 'outcome_unknown' ? (
                              <Button
                                size="compact"
                                variant="outline"
                                onClick={() => handleRequeueUnknown(op.operationId)}
                              >
                                Replay same ID
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="requests">
          {requestHistory.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="activity"
              title="No push requests executed yet"
              description="Authorization headers and tokens are never recorded in sanitized request history."
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {requestHistory.map((req) => (
                  <Card
                    key={req.requestId}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono font-semibold text-[var(--foreground)]">
                        {req.method} {req.path}
                      </span>
                      <Badge
                        tone={req.outcome === 'ok' ? 'success' : 'warning'}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {req.httpStatus ?? req.outcome}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[var(--foreground-muted)] tabular-nums">
                      <span>{truncateSyncId(req.requestId)}</span>
                      <span>
                        {req.operationCount} ops · {req.durationMs} ms
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable title={`Requests (${requestHistory.length})`}>
                  <Table className="min-w-[38rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Request ID</TableHead>
                        <TableHead className="whitespace-nowrap">Endpoint</TableHead>
                        <TableHead className="whitespace-nowrap">Ops</TableHead>
                        <TableHead className="whitespace-nowrap">Bytes</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap">Duration</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {requestHistory.map((req) => (
                        <TableRow key={req.requestId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(req.requestId)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {req.method} {req.path}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {req.operationCount}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {req.encodedRequestBytes} B
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              tone={req.outcome === 'ok' ? 'success' : 'warning'}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {req.httpStatus ?? req.outcome}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {req.durationMs} ms
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="receipts">
          {srvReceipts.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="check"
              title="No receipts recorded yet"
              description="Simulated authoritative receipts appear here after dispatching queued operations."
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {srvReceipts.map((r) => {
                  const local = localReceipts.find((l) => l.operationId === r.operationId);
                  return (
                    <Card
                      key={r.receiptId}
                      className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono font-semibold text-[var(--foreground)]">
                          {truncateSyncId(r.operationId)}
                        </span>
                        <Badge
                          tone={local?.appliedToQueue ? 'success' : 'warning'}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {local?.appliedToQueue && local.outcome !== 'unknown'
                            ? 'reconciled'
                            : 'awaiting replay'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--foreground-muted)] tabular-nums">
                        <span className="font-mono">
                          v{r.resultRevision} · #{r.changeLogSequence}
                        </span>
                        <Timestamp value={r.committedAt} mode="local" />
                      </div>
                    </Card>
                  );
                })}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable title={`Simulated receipts (${srvReceipts.length})`}>
                  <Table className="min-w-[36rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Revision</TableHead>
                        <TableHead className="whitespace-nowrap">Change Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Reconciled</TableHead>
                        <TableHead className="whitespace-nowrap">Committed</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {srvReceipts.map((r) => {
                        const local = localReceipts.find((l) => l.operationId === r.operationId);
                        return (
                          <TableRow key={r.receiptId}>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {truncateSyncId(r.operationId)}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                              v{r.resultRevision}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                              #{r.changeLogSequence}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge
                                tone={local?.appliedToQueue ? 'success' : 'warning'}
                                size="compact"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {local?.appliedToQueue && local.outcome !== 'unknown'
                                  ? 'reconciled'
                                  : 'awaiting replay'}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Timestamp value={r.committedAt} mode="local" />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="change-log">
          {srvChangeLog.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="layers"
              title="Read-only change log is empty"
              description="Committed change sequences appear here in strict monotonic order."
            />
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {srvChangeLog.map((c) => (
                  <Card
                    key={c.changeLogSequence}
                    className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                        #{c.changeLogSequence} · {c.opType}
                      </span>
                      <Badge tone="neutral" size="compact" className="shrink-0 font-mono">
                        v{c.resultRevision}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[var(--foreground-muted)]">
                      Record: {truncateSyncId(c.recordId)} · Op: {truncateSyncId(c.operationId)}
                    </p>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable title={`Simulated change log (${srvChangeLog.length})`}>
                  <Table className="min-w-[32rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Record ID</TableHead>
                        <TableHead className="whitespace-nowrap">Type</TableHead>
                        <TableHead className="whitespace-nowrap">Rev</TableHead>
                        <TableHead className="whitespace-nowrap">Operation</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {srvChangeLog.map((c) => (
                        <TableRow key={c.changeLogSequence}>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            #{c.changeLogSequence}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(c.recordId)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {c.opType}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            v{c.resultRevision}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(c.operationId)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="checkpoints">
          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs sm:p-5">
            <dl className="divide-y divide-[var(--border)] sm:grid sm:grid-cols-3 sm:gap-4 sm:divide-y-0">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Stream ID</dt>
                <dd className="font-mono font-semibold text-[var(--foreground)]">default</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Durable local cursor</dt>
                <dd className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  seq #{engines.pullCursor}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Server high-water mark</dt>
                <dd className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  seq #{engines.serverLedger.changeSeq}
                </dd>
              </div>
            </dl>
          </Card>
        </TabsContent>

        <TabsContent value="idempotency">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs sm:p-5">
            <dl className="divide-y divide-[var(--border)] sm:grid sm:grid-cols-3 sm:gap-4 sm:divide-y-0">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Canonical hash</dt>
                <dd className="font-mono font-semibold text-[var(--foreground)]">jcs-sha256-v1</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Total push runs</dt>
                <dd className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {metrics.totalRuns}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0 sm:flex-col sm:items-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">
                  Unknown events (cumulative)
                </dt>
                <dd className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {metrics.totalUnknown}
                </dd>
              </div>
            </dl>
            <p className="text-[var(--foreground-muted)]">
              SyncLab guarantees retryable at-least-once delivery with duplicate-safe authoritative
              processing — never exactly-once network delivery.
            </p>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Progressive-disclosure configuration inspector */}
      <ResponsiveInspector open={configOpen} onOpenChange={setConfigOpen}>
        <InspectorHeader title="Synchronization settings" closeLabel="Close configuration" />
        <InspectorContent className="space-y-5">
          <FormField>
            <FieldLabel htmlFor="sync-network-mode">Delivery policy (simulation)</FieldLabel>
            <Select
              id="sync-network-mode"
              aria-label="Laboratory network behavior"
              value={networkMode}
              onValueChange={(v) => setNetMode(v as LabNetworkMode)}
              options={NETWORK_MODE_OPTIONS}
            />
          </FormField>

          <Alert
            tone="info"
            title="Isolated simulation only"
            description="Delivery faults apply solely to this in-memory sandbox and never affect real project records or PostgreSQL tables."
          />

          <div className="space-y-2 border-t border-[var(--border)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--foreground)]">Reset</h3>
            <p className="text-xs text-[var(--foreground-muted)]">
              Clear all simulated operations, requests, receipts, change-log entries, and
              checkpoints from browser memory.
            </p>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setResetOpen(true)}
            >
              Reset simulation
            </Button>
          </div>
        </InspectorContent>
        <InspectorFooter>
          <Button type="button" variant="secondary" size="sm" onClick={() => setConfigOpen(false)}>
            Done
          </Button>
        </InspectorFooter>
      </ResponsiveInspector>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent
          title="Reset simulation state?"
          description="Clears all simulated operations, requests, receipts, change-log entries, and checkpoints in memory. Real project data is never touched."
          confirmLabel="Reset simulation"
          cancelLabel="Cancel"
          destructive
          onConfirm={handleResetSandbox}
        />
      </AlertDialog>
    </div>
  );
}

function StandaloneAuthenticatedSync() {
  const { config } = useOutletContext<ShellOutletContext>();
  const [searchParams, setSearchParams] = useSearchParams();
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);
  const [mode, setViewMode] = useState<SyncStudioMode>('live');

  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    const last = readLastSyncProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [selectedWsSlug, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const targetProject: ProjectDto | null = useMemo(() => {
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastSyncProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, projectParam, projects]);

  // Separate selector browsing state so clicking another workspace inside
  // `ProjectScopeSelector` immediately loads that workspace's projects instead
  // of being overridden by the current URL's `wsParam`.
  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, selectedWsSlug, workspaces]);

  const selectorProjectsQuery = useProjectsQuery(selectorWorkspace?.id);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  useProjectRealtimeScope(config, activeWorkspace?.id, targetProject?.id);

  useEffect(() => {
    if (!activeWorkspace || !targetProject) return;
    writeLastSyncProject({
      workspaceSlug: activeWorkspace.slug,
      projectSlug: targetProject.slug,
    });
    if (wsParam !== activeWorkspace.slug || projectParam !== targetProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', targetProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeWorkspace, projectParam, setSearchParams, targetProject, wsParam]);

  const handleSelectWorkspace = useCallback((ws: WorkspaceSummaryDto) => {
    setSelectedWsSlug(ws.slug);
  }, []);

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastSyncProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setSelectedWsSlug(ws.slug);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', ws.slug);
          next.set('project', proj.slug);
          next.delete('replica');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const apiBaseUrl = config.VITE_API_BASE_URL;
  const simBody = useSimulationState(apiBaseUrl, mode === 'simulation');

  if (workspacesQuery.isLoading || (activeWorkspace && projectsQuery.isLoading)) {
    return (
      <PageLayout variant="wide" className="gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
        <Skeleton className="h-[4.5rem] w-full" />
        <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
      </PageLayout>
    );
  }

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Synchronization"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <ProjectScopeSelector
              workspaces={workspaces}
              selectedWorkspace={selectorWorkspace}
              projects={selectorProjects}
              selectedProject={
                selectorWorkspace?.id === activeWorkspace?.id ? targetProject : null
              }
              loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
              onSelectWorkspace={handleSelectWorkspace}
              onSelectProject={handleSelectProject}
              className="w-full sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
            />
            {activeWorkspace && targetProject ? (
              <SegmentedControl
                aria-label="Synchronization execution mode"
                value={mode}
                onValueChange={setViewMode}
                options={STUDIO_MODE_OPTIONS}
                className="flex w-full flex-nowrap sm:inline-flex sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
              />
            ) : null}
          </div>
        }
      />

      {!activeWorkspace || !targetProject ? (
        <EmptyState
          titleAs="h2"
          icon="syncArrows"
          title="Select a project to inspect synchronization"
          description="Connect a workspace and project to view live PostgreSQL receipts, change logs, checkpoints, and replica sync status."
          primaryAction={
            activeWorkspace ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                  Create or select project
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="primary">
                <Link to="/workspaces">Open workspaces</Link>
              </Button>
            )
          }
        />
      ) : mode === 'live' ? (
        <PushSyncLiveView
          key={`${activeWorkspace.slug}:${targetProject.slug}`}
          apiBaseUrl={apiBaseUrl}
          workspace={activeWorkspace}
          project={targetProject}
          registryOverride={{
            workspaceSlug: activeWorkspace.slug,
            projectSlug: targetProject.slug,
            cloud: true,
          }}
          hideProjectIdentity
          onSwitchToSimulation={() => setViewMode('simulation')}
        />
      ) : (
        simBody
      )}
    </PageLayout>
  );
}

function GuestOrProjectScopedSync() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const navigate = useNavigate();
  const replica = useReplicaPicker();
  const isProjectScoped = Boolean(workspaceSlug && projectSlug);
  const workspaceQuery = useWorkspaceQuery(isProjectScoped ? workspaceSlug : undefined);
  const projectQuery = useProjectQuery(
    isProjectScoped ? workspaceQuery.data?.id : undefined,
    isProjectScoped ? projectSlug : undefined,
  );
  const workspace = workspaceQuery.data;
  const project = projectQuery.data;

  const apiBaseUrl =
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined)?.replace(/\/+$/, '') ??
    'http://localhost:4000';

  const [mode, setViewMode] = useState<SyncStudioMode>(isProjectScoped ? 'live' : 'simulation');
  const activeMode: SyncStudioMode = isProjectScoped ? mode : 'simulation';
  const simBody = useSimulationState(apiBaseUrl, activeMode === 'simulation');

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell
        workspace={workspace}
        project={project}
        active="sync"
        actions={
          <SegmentedControl
            aria-label="Push Sync execution mode"
            value={activeMode}
            onValueChange={setViewMode}
            options={STUDIO_MODE_OPTIONS}
            className="hidden h-9 shrink-0 sm:inline-flex"
          />
        }
      >
        <div className="space-y-4">
          <SegmentedControl
            aria-label="Push Sync execution mode"
            value={activeMode}
            onValueChange={setViewMode}
            options={STUDIO_MODE_OPTIONS}
            className="flex w-full flex-nowrap sm:hidden [&>button]:flex-1 [&>button]:justify-center"
          />
          {activeMode === 'live' ? (
            <PushSyncLiveView
              apiBaseUrl={apiBaseUrl}
              workspace={workspace}
              project={project}
              onSwitchToSimulation={() => setViewMode('simulation')}
            />
          ) : (
            simBody
          )}
        </div>
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Synchronization"
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void navigate('/devices')}
          >
            Devices
          </Button>
        }
      />
      {replica.hasDevices && replica.picker}
      {replica.lab ? replica.panel : simBody}
    </PageLayout>
  );
}

export default function PushStudioPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const { accessMode } = useAuth();
  if (accessMode === 'authenticated' && !(workspaceSlug && projectSlug)) {
    return <StandaloneAuthenticatedSync />;
  }
  return <GuestOrProjectScopedSync />;
}
