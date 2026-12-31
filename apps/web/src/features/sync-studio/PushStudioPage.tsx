import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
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
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SegmentedControl,
  Select,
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
import {
  LocalMutationEngine,
  MemoryMutationStore,
  MemoryQueueStore,
  MemoryReconciliationStore,
  PersistentQueueEngine,
  PushSyncEngine,
  type MutationContext,
  type PushExecutionSummary,
  type PushTransportAdapter,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';
import { ExecutionTimeline } from './ExecutionTimeline';
import { PushSyncLiveView } from './PushSyncLiveView';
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
const COL_ID = '00000000-0000-4000-8000-0000000000d1';

type LabNetworkMode = 'normal' | 'lose-response' | 'offline';

const NETWORK_MODE_OPTIONS = [
  { value: 'normal', label: 'Normal delivery' },
  { value: 'lose-response', label: 'Lose response after commit' },
  { value: 'offline', label: 'Offline before request' },
] as const;

const STUDIO_MODE_OPTIONS: readonly SegmentedOption<SyncStudioMode>[] = [
  { value: 'live', label: 'Live project', icon: 'network' },
  { value: 'simulation', label: 'Simulation', icon: 'testTube' },
];

interface LabServerReceipt {
  readonly receiptId: string;
  readonly operationId: string;
  readonly fingerprint: string;
  readonly resultRevision: string;
  readonly changeLogSequence: string;
  readonly committedAt: string;
  readonly recordId: string;
  readonly opType: 'create' | 'update' | 'delete';
}

interface LabServerLedger {
  receipts: Map<string, LabServerReceipt>;
  revisions: Map<string, number>;
  changeSeq: number;
  changeLog: LabServerReceipt[];
}

export default function PushStudioPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const isProjectScoped = Boolean(workspaceSlug && projectSlug);
  const workspaceQuery = useWorkspaceQuery(isProjectScoped ? workspaceSlug : undefined);
  const projectQuery = useProjectQuery(
    isProjectScoped ? workspaceQuery.data?.id : undefined,
    isProjectScoped ? projectSlug : undefined,
  );
  const workspace = workspaceQuery.data;
  const project = projectQuery.data;
  const { notify } = useToast();

  const apiBaseUrl =
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined)?.replace(/\/+$/, '') ??
    'http://localhost:4000';

  const [mode, setViewMode] = useState<SyncStudioMode>(isProjectScoped ? 'live' : 'simulation');
  const activeMode: SyncStudioMode = isProjectScoped ? mode : 'simulation';

  const readinessQuery = useQuery({
    queryKey: ['api-readiness', apiBaseUrl],
    enabled: activeMode === 'simulation',
    queryFn: ({ signal }) => fetchApiReadiness(apiBaseUrl, signal),
    staleTime: 30_000,
  });
  const livePgReady = readinessQuery.data?.checks.postgres?.status === 'ready';

  const networkModeRef = useRef<LabNetworkMode>('normal');
  const [instanceKey, setInstanceKey] = useState(0);

  // Single authoritative engine + server ledger lifecycle: eliminates HMR/remount
  // desync where server receipts outlived operations, requests, or run metrics.
  const engines = useMemo(() => {
    void instanceKey;
    const serverLedger: LabServerLedger = {
      receipts: new Map(),
      revisions: new Map(),
      changeSeq: 0,
      changeLog: [],
    };
    const mutStore = new MemoryMutationStore(SANDBOX_CONTEXT, [
      {
        id: COL_ID,
        name: 'Inventory',
        slug: 'inventory',
        schemaDefinition: {
          required: ['product', 'qty'],
          properties: {
            product: { type: 'string', minLength: 1, maxLength: 60 },
            qty: { type: 'integer', minimum: 0 },
          },
        },
        schemaVersion: 1,
        conflictStrategy: 'manual',
        createdAt: '2026-12-28T12:00:00.000Z',
        updatedAt: '2026-12-28T12:00:00.000Z',
        archivedAt: null,
      },
    ]);
    const mutEngine = new LocalMutationEngine(mutStore);
    const qStore = new MemoryQueueStore(SANDBOX_CONTEXT);
    const qEngine = new PersistentQueueEngine(qStore);
    const recStore = new MemoryReconciliationStore(qStore, mutStore);

    const labTransport: PushTransportAdapter = {
      push: async (request) => {
        const started = performance.now();
        const curMode = networkModeRef.current;
        if (curMode === 'offline') {
          return {
            ok: false,
            httpStatus: null,
            requestId: request.requestId,
            batchId: request.batchId,
            encodedRequestBytes: JSON.stringify(request).length,
            durationMs: Math.round((performance.now() - started) * 100) / 100,
            error: {
              kind: 'network',
              category: 'outcome_unknown',
              code: 'NETWORK_OFFLINE',
              message: 'Disconnected before request reached server.',
            },
          };
        }

        const results = request.operations.map((op) => {
          const existing = serverLedger.receipts.get(op.operationId);
          if (existing) {
            return {
              operationId: op.operationId,
              status: 'duplicate' as const,
              originalResultRevision: existing.resultRevision,
              receiptId: existing.receiptId,
              changeLogSequence: existing.changeLogSequence,
            };
          }
          const nextRev = (serverLedger.revisions.get(op.recordId) ?? 0) + 1;
          serverLedger.revisions.set(op.recordId, nextRev);
          serverLedger.changeSeq += 1;
          const receipt: LabServerReceipt = {
            receiptId: generateOperationId(),
            operationId: op.operationId,
            fingerprint: qStore.getOperation(op.operationId)?.fingerprint ?? 'a'.repeat(64),
            resultRevision: String(nextRev),
            changeLogSequence: String(serverLedger.changeSeq),
            committedAt: new Date().toISOString(),
            recordId: op.recordId,
            opType: op.operation.type,
          };
          serverLedger.receipts.set(op.operationId, receipt);
          serverLedger.changeLog.push(receipt);
          return {
            operationId: op.operationId,
            status: 'applied' as const,
            resultRevision: receipt.resultRevision,
            receiptId: receipt.receiptId,
            changeLogSequence: receipt.changeLogSequence,
          };
        });

        if (curMode === 'lose-response') {
          return {
            ok: false,
            httpStatus: null,
            requestId: request.requestId,
            batchId: request.batchId,
            encodedRequestBytes: JSON.stringify(request).length,
            durationMs: Math.round((performance.now() - started) * 100) / 100,
            error: {
              kind: 'timeout',
              category: 'outcome_unknown',
              code: 'RESPONSE_LOST_AFTER_COMMIT',
              message:
                'Authoritative receipt committed, but response was lost. Replay preserves idempotency.',
            },
          };
        }

        return {
          ok: true,
          httpStatus: 200,
          requestId: request.requestId,
          batchId: request.batchId,
          encodedRequestBytes: JSON.stringify(request).length,
          durationMs: Math.round((performance.now() - started) * 100) / 100,
          response: {
            messageType: 'sync.push.response',
            protocolVersion: 1,
            requestId: request.requestId,
            batchId: request.batchId,
            results,
          },
        };
      },
    };

    const pushEngine = new PushSyncEngine({
      queueEngine: qEngine,
      reconciliationStore: recStore,
      transport: labTransport,
      isOnline: () => networkModeRef.current !== 'offline',
    });

    return {
      serverLedger,
      mutStore,
      mutEngine,
      qStore,
      qEngine,
      recStore,
      pushEngine,
      runs: [] as PushExecutionSummary[],
      pullCursor: '0',
      lastPullCount: 0,
      lastSyncMode: 'idle' as 'idle' | 'push' | 'pull' | 'bidirectional',
    };
  }, [instanceKey]);

  const [tick, setTick] = useState(0);
  const [networkMode, setNetworkMode] = useState<LabNetworkMode>('normal');
  const [pushing, setPushing] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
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
        collectionId: COL_ID,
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

  const simulationBody = (
    <div className="space-y-4">
      {/* Compact unified synchronization toolbar */}
      <Card className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:p-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="flex shrink-0 items-center gap-1">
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

          <div className="min-w-0 flex-1 sm:max-w-[16rem]">
            <Select
              aria-label="Laboratory network behavior"
              value={networkMode}
              onValueChange={(v) => setNetMode(v as LabNetworkMode)}
              options={NETWORK_MODE_OPTIONS}
            />
          </div>
        </div>

        <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <Button
            type="button"
            size="sm"
            loading={pushing}
            disabled={pushing}
            className="h-9 flex-1 rounded-full px-4 text-xs whitespace-nowrap sm:flex-none"
            onClick={() => void handleSyncNow()}
          >
            {pushing
              ? 'Synchronizing…'
              : unknownCount > 0 && pendingCount === 0
                ? 'Recover outcome'
                : 'Sync now'}
          </Button>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label="More sync actions"
                className="h-9 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
              >
                Actions
                <Icon name="chevronDown" size={13} />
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
      </Card>

      {/* Actionable recovery alert ONLY when unresolved unknown outcome exists */}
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

      {/* 4 clean neutral KPI cards (zero duplicate/unrelated helper subtitles) */}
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
        <div className="overflow-x-auto pb-1">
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
          <Card className="grid grid-cols-2 gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[var(--foreground-muted)]">Status</p>
              <p className="font-medium text-[var(--foreground)]">{statusMeta.label}</p>
            </div>
            <div>
              <p className="text-[var(--foreground-muted)]">Last run type</p>
              <p className="font-medium text-[var(--foreground)] capitalize">
                {engines.lastSyncMode === 'idle' ? '—' : engines.lastSyncMode}
              </p>
            </div>
            <div>
              <p className="text-[var(--foreground-muted)]">Last request RTT</p>
              <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                {metrics.lastRequestDurationMs !== null
                  ? `${metrics.lastRequestDurationMs} ms`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[var(--foreground-muted)]">Checkpoint cursor</p>
              <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                seq #{engines.pullCursor}
              </p>
            </div>
          </Card>

          <ExecutionTimeline
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={setSelectedRunId}
            onClearHistory={handleClearTimeline}
          />
        </TabsContent>

        <TabsContent value="operations">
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
                {operations.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No local operations queued yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  operations.map((op) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
        </TabsContent>

        <TabsContent value="requests">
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
                {requestHistory.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No push requests executed yet. Authorization headers and tokens are never
                      recorded.
                    </TableCell>
                  </TableRow>
                ) : (
                  requestHistory.map((req) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
        </TabsContent>

        <TabsContent value="receipts">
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
                {srvReceipts.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No receipts recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  srvReceipts.map((r) => {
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
                          <Timestamp value={r.committedAt} />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
        </TabsContent>

        <TabsContent value="change-log">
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
                {srvChangeLog.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      Read-only change log is empty.
                    </TableCell>
                  </TableRow>
                ) : (
                  srvChangeLog.map((c) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
        </TabsContent>

        <TabsContent value="checkpoints">
          <Card className="grid gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-[var(--foreground-muted)]">Stream ID</p>
              <p className="font-mono font-semibold text-[var(--foreground)]">default</p>
            </div>
            <div>
              <p className="text-[var(--foreground-muted)]">Durable local cursor</p>
              <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                seq #{engines.pullCursor}
              </p>
            </div>
            <div>
              <p className="text-[var(--foreground-muted)]">Server high-water mark</p>
              <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                seq #{engines.serverLedger.changeSeq}
              </p>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="idempotency">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-[var(--foreground-muted)]">Canonical hash</p>
                <p className="font-mono font-semibold text-[var(--foreground)]">jcs-sha256-v1</p>
              </div>
              <div>
                <p className="text-[var(--foreground-muted)]">Total push runs</p>
                <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {metrics.totalRuns}
                </p>
              </div>
              <div>
                <p className="text-[var(--foreground-muted)]">Unknown events (cumulative)</p>
                <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {metrics.totalUnknown}
                </p>
              </div>
            </div>
            <p className="text-[var(--foreground-muted)]">
              SyncLab guarantees retryable at-least-once delivery with duplicate-safe authoritative
              processing — never exactly-once network delivery.
            </p>
          </Card>
        </TabsContent>
      </Tabs>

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
            simulationBody
          )}
        </div>
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Synchronization Studio"
        description="Bidirectional push/pull execution, redacted request history, authoritative receipts, change-log ordering, and lost-response simulation."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="outline" size="compact" className="shrink-0 whitespace-nowrap">
              Pending: {pendingCount}
            </Badge>
            <Badge tone="outline" size="compact" className="shrink-0 whitespace-nowrap">
              Cursor: #{engines.pullCursor}
            </Badge>
            <Badge tone="outline" size="compact" className="shrink-0 whitespace-nowrap">
              Unknown: {unknownCount}
            </Badge>
          </div>
        }
      />
      {simulationBody}
    </PageLayout>
  );
}
