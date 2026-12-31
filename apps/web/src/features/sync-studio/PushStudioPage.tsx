import { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  KeyValueList,
  PanelBody,
  PanelHeader,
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
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';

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
  { value: 'lose-response', label: 'Lose response after server commit' },
  { value: 'offline', label: 'Disconnected before request' },
] as const;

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
  const networkModeRef = useRef<LabNetworkMode>('normal');
  const serverRef = useRef<{
    receipts: Map<string, LabServerReceipt>;
    revisions: Map<string, number>;
    changeSeq: number;
    changeLog: LabServerReceipt[];
  }>({
    receipts: new Map(),
    revisions: new Map(),
    changeSeq: 0,
    changeLog: [],
  });

  const engines = useMemo(() => {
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
        const mode = networkModeRef.current;
        if (mode === 'offline') {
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

        // Process operations idempotently in the isolated sandbox server ledger
        const srv = serverRef.current;
        const results = request.operations.map((op) => {
          const existing = srv.receipts.get(op.operationId);
          if (existing) {
            return {
              operationId: op.operationId,
              status: 'duplicate' as const,
              originalResultRevision: existing.resultRevision,
              receiptId: existing.receiptId,
              changeLogSequence: existing.changeLogSequence,
            };
          }
          const nextRev = (srv.revisions.get(op.recordId) ?? 0) + 1;
          srv.revisions.set(op.recordId, nextRev);
          srv.changeSeq += 1;
          const receipt: LabServerReceipt = {
            receiptId: generateOperationId(),
            operationId: op.operationId,
            fingerprint: qStore.getOperation(op.operationId)?.fingerprint ?? 'a'.repeat(64),
            resultRevision: String(nextRev),
            changeLogSequence: String(srv.changeSeq),
            committedAt: new Date().toISOString(),
            recordId: op.recordId,
            opType: op.operation.type,
          };
          srv.receipts.set(op.operationId, receipt);
          srv.changeLog.push(receipt);
          return {
            operationId: op.operationId,
            status: 'applied' as const,
            resultRevision: receipt.resultRevision,
            receiptId: receipt.receiptId,
            changeLogSequence: receipt.changeLogSequence,
          };
        });

        if (mode === 'lose-response') {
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
                'Authoritative receipt committed, but HTTP response was lost. Replay preserves idempotency.',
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

    return { mutStore, mutEngine, qStore, qEngine, recStore, pushEngine };
  }, []);

  const [tick, setTick] = useState(0);
  const [networkMode, setNetworkMode] = useState<LabNetworkMode>('normal');
  const [pushing, setPushing] = useState(false);
  const [lastSummary, setLastSummary] = useState<PushExecutionSummary | null>(null);
  const [pullCursor, setPullCursor] = useState('0');
  const [lastPullCount, setLastPullCount] = useState(0);
  const [lastSyncMode, setLastSyncMode] = useState<'idle' | 'push' | 'pull' | 'bidirectional'>(
    'idle',
  );

  const bump = () => setTick((t) => t + 1);
  const setMode = (mode: LabNetworkMode) => {
    networkModeRef.current = mode;
    setNetworkMode(mode);
  };

  const queueSnapshot = useMemo(() => {
    void tick;
    return engines.qEngine.getSnapshot();
  }, [engines.qEngine, tick]);
  const operations = useMemo(() => {
    void tick;
    return engines.qStore.listOperations();
  }, [engines.qStore, tick]);
  const requestHistory = useMemo(() => {
    void tick;
    return engines.pushEngine.getRequestHistory();
  }, [engines.pushEngine, tick]);
  const localReceipts = useMemo(() => {
    void tick;
    return engines.recStore.listReceipts();
  }, [engines.recStore, tick]);
  const metrics = useMemo(() => {
    void tick;
    return engines.pushEngine.getMetrics();
  }, [engines.pushEngine, tick]);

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
      setLastSummary(summary);
      bump();
      notify({
        title: `Push lifecycle: ${summary.lifecycle}`,
        description: `${summary.appliedCount} applied · ${summary.duplicateCount} duplicate · ${summary.unknownCount} unknown`,
        variant: summary.unknownCount > 0 || summary.lifecycle === 'failed' ? 'warning' : 'success',
      });
    } finally {
      setPushing(false);
    }
  };

  const handleRequeueUnknown = (operationId: string) => {
    engines.qEngine.transitionOperation({
      operationId,
      toStatus: 'pending',
      actor: 'studio-operator',
      reason: 'Operator replaying same operationId to reconcile unknown outcome',
    });
    bump();
    notify({
      title: 'Requeued with original operationId',
      description: 'Safe to replay against authoritative receipt ledger.',
      variant: 'info',
    });
  };

  const handlePullSandbox = () => {
    const after = BigInt(pullCursor);
    const unseen = serverRef.current.changeLog.filter((c) => BigInt(c.changeLogSequence) > after);
    if (unseen.length > 0) {
      const next = unseen[unseen.length - 1]?.changeLogSequence ?? pullCursor;
      setPullCursor(next);
      setLastPullCount((prev) => prev + unseen.length);
    }
    setLastSyncMode('pull');
    bump();
    notify({
      title: `Pull complete: ${unseen.length} new change(s)`,
      description: `Durable checkpoint at seq #${
        unseen.length > 0 ? unseen[unseen.length - 1]?.changeLogSequence : pullCursor
      }`,
      variant: 'info',
    });
  };

  const handleSyncBoth = async () => {
    await handlePush();
    handlePullSandbox();
    setLastSyncMode('bidirectional');
  };

  const srvReceipts = [...serverRef.current.receipts.values()];
  const srvChangeLog = [...serverRef.current.changeLog];

  const studioBody = (
    <>
      <Alert
        tone="warning"
        title="Interactive laboratory mode — live PostgreSQL sync requires DATABASE_URL"
        description="Runs the real @synclab/core PushSyncEngine, ack validator, and reconciliation logic against an isolated in-memory receipt ledger. Fastify push, pull, snapshot bootstrap, and checkpoint routes are implemented in apps/api and @synclab/postgres-adapter and activate when DATABASE_URL is configured (PUSH-025: push alone does not imply replica convergence)."
      />

      <ContentPanel>
        <PanelBody className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <label
              htmlFor="push-network-mode"
              className="mb-1 block text-xs font-medium text-[var(--foreground)]"
            >
              Laboratory network behavior
            </label>
            <Select
              id="push-network-mode"
              value={networkMode}
              onValueChange={(v) => setMode(v as LabNetworkMode)}
              options={NETWORK_MODE_OPTIONS}
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleQueueCreate()}>
            Queue local record
          </Button>
          <Button size="sm" loading={pushing} disabled={pushing} onClick={() => void handlePush()}>
            Push Changes ({queueSnapshot.countsByStatus.pending})
          </Button>
          <Button size="sm" variant="outline" onClick={handlePullSandbox}>
            Pull Changes
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={pushing}
            onClick={() => void handleSyncBoth()}
          >
            Sync now
          </Button>
        </PanelBody>
      </ContentPanel>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="operations">Operations ({operations.length})</TabsTrigger>
          <TabsTrigger value="requests">Requests ({requestHistory.length})</TabsTrigger>
          <TabsTrigger value="receipts">Receipts ({srvReceipts.length})</TabsTrigger>
          <TabsTrigger value="change-log">Change Log ({srvChangeLog.length})</TabsTrigger>
          <TabsTrigger value="checkpoints">Checkpoints</TabsTrigger>
          <TabsTrigger value="idempotency">Idempotency</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Measured synchronization metrics
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Lifecycle state', value: lastSummary?.lifecycle ?? 'idle', mono: true },
                  { label: 'Total push runs', value: String(metrics.totalRuns), mono: true },
                  { label: 'Applied operations', value: String(metrics.totalApplied), mono: true },
                  {
                    label: 'Duplicate replays caught',
                    value: String(metrics.totalDuplicates),
                    mono: true,
                  },
                  {
                    label: 'Conflicts detected',
                    value: String(metrics.totalConflicts),
                    mono: true,
                  },
                  { label: 'Unknown outcomes', value: String(metrics.totalUnknown), mono: true },
                  {
                    label: 'Last request duration',
                    value:
                      metrics.lastRequestDurationMs !== null
                        ? `${metrics.lastRequestDurationMs} ms`
                        : '—',
                    mono: true,
                  },
                  {
                    label: 'Pull checkpoint position',
                    value: `seq #${pullCursor} (mode: ${lastSyncMode})`,
                    mono: true,
                  },
                  {
                    label: 'Pulled changes (sandbox)',
                    value: String(lastPullCount),
                    mono: true,
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>

          {lastSummary ? (
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Execution timeline ({lastSummary.totalDurationMs} ms)
                </span>
              </PanelHeader>
              <PanelBody>
                <ol className="space-y-1.5 font-mono text-xs text-[var(--foreground-muted)]">
                  {lastSummary.timeline.map((step) => (
                    <li key={step.id} className="flex items-center justify-between gap-2">
                      <span>
                        [{step.stage}] {step.message}
                      </span>
                      <span className="text-[var(--foreground-subtle)]">
                        {step.durationMs !== undefined ? `${step.durationMs} ms` : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              </PanelBody>
            </ContentPanel>
          ) : null}
        </TabsContent>

        <TabsContent value="operations">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Operation ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Queue Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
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
                    <TableCell className="font-mono text-xs">{op.localSequence}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {op.operationId.slice(0, 8)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{op.operationType}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          op.status === 'acknowledged'
                            ? 'success'
                            : op.status === 'outcome_unknown'
                              ? 'warning'
                              : 'outline'
                        }
                      >
                        {op.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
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
        </TabsContent>

        <TabsContent value="requests">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request ID</TableHead>
                <TableHead>Endpoint</TableHead>
                <TableHead>Ops</TableHead>
                <TableHead>Bytes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Duration</TableHead>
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
                    <TableCell className="font-mono text-xs">
                      {req.requestId.slice(0, 12)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {req.method} {req.path}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{req.operationCount}</TableCell>
                    <TableCell className="font-mono text-xs">{req.encodedRequestBytes} B</TableCell>
                    <TableCell>
                      <Badge tone={req.outcome === 'ok' ? 'success' : 'warning'}>
                        {req.httpStatus ?? req.outcome}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{req.durationMs} ms</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="receipts">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Operation ID</TableHead>
                <TableHead>Server Revision</TableHead>
                <TableHead>Change Seq</TableHead>
                <TableHead>Local Reconciled</TableHead>
                <TableHead>Committed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {srvReceipts.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    No authoritative receipts recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                srvReceipts.map((r) => {
                  const local = localReceipts.find((l) => l.operationId === r.operationId);
                  return (
                    <TableRow key={r.receiptId}>
                      <TableCell className="font-mono text-xs">
                        {r.operationId.slice(0, 8)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">v{r.resultRevision}</TableCell>
                      <TableCell className="font-mono text-xs">#{r.changeLogSequence}</TableCell>
                      <TableCell>
                        <Badge tone={local?.appliedToQueue ? 'success' : 'warning'}>
                          {local?.appliedToQueue ? 'reconciled' : 'pending replay'}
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
        </TabsContent>

        <TabsContent value="change-log">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Record ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Rev</TableHead>
                <TableHead>Operation</TableHead>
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
                    <TableCell className="font-mono text-xs">#{c.changeLogSequence}</TableCell>
                    <TableCell className="font-mono text-xs">{c.recordId.slice(0, 8)}</TableCell>
                    <TableCell className="font-mono text-xs">{c.opType}</TableCell>
                    <TableCell className="font-mono text-xs">v{c.resultRevision}</TableCell>
                    <TableCell className="font-mono text-xs">{c.operationId.slice(0, 8)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="checkpoints">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Read-only checkpoint &amp; recovery inspector
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Stream ID', value: 'default', mono: true },
                  { label: 'Durable local cursor', value: `seq #${pullCursor}`, mono: true },
                  {
                    label: 'Server high-water mark',
                    value: `seq #${serverRef.current.changeSeq}`,
                    mono: true,
                  },
                  { label: 'Arbitrary cursor editing', value: 'Disabled (PULL-007, PULL-015)' },
                  {
                    label: 'Pending outbox preservation',
                    value: 'Guaranteed on resync (PULL-016)',
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="idempotency">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Idempotency guarantees, fingerprinting &amp; retention policy
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <KeyValueList
                items={[
                  { label: 'Canonicalization & hash', value: 'jcs-sha256-v1', mono: true },
                  {
                    label: 'Authoritative uniqueness scope',
                    value: '(workspace_id, project_id, operation_id)',
                    mono: true,
                  },
                  {
                    label: 'Duplicate replays caught (session)',
                    value: String(metrics.totalDuplicates),
                    mono: true,
                  },
                  {
                    label: 'Unknown outcomes preserved',
                    value: String(metrics.totalUnknown),
                    mono: true,
                  },
                  {
                    label: 'Full receipt retention window',
                    value: '90 days (compact identity tombstones retained)',
                  },
                  {
                    label: 'Automated receipt cleanup',
                    value: 'Disabled (dry-run only — IDEM-022)',
                  },
                ]}
              />
              <p className="text-xs text-[var(--foreground-muted)]">
                Fingerprint equality verifies the canonical immutable operation representation, not
                actor identity or authorization. SyncLab guarantees retryable at-least-once delivery
                with duplicate-safe authoritative processing — never exactly-once network delivery.
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </>
  );

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell workspace={workspace} project={project} active="sync">
        {studioBody}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Synchronization Studio"
        description="Unified bidirectional push/pull execution, redacted request history, authoritative receipts, change-log ordering, checkpoints, and lost-response laboratory."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated sync sandbox</Badge>
            <Badge tone="outline">Pending: {queueSnapshot.countsByStatus.pending}</Badge>
            <Badge tone="outline">Cursor: #{pullCursor}</Badge>
            <Badge tone="outline">Unknown: {queueSnapshot.outcomeUnknownCount}</Badge>
          </div>
        }
      />
      {studioBody}
    </PageLayout>
  );
}
