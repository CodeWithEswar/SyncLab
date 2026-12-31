import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  JsonPreview,
  KeyValueList,
  PanelBody,
  PanelHeader,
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
  PersistentQueueEngine,
  type MutationContext,
  type OutboxStatus,
  type QueueCapacitySnapshot,
  type QueueOperationRecord,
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

const COLLECTION_ID = '00000000-0000-4000-8000-0000000000d1';

function statusTone(
  status: OutboxStatus,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' {
  switch (status) {
    case 'acknowledged':
      return 'success';
    case 'claimed':
    case 'in_flight':
      return 'info';
    case 'retry_waiting':
    case 'outcome_unknown':
    case 'conflict':
      return 'warning';
    case 'rejected':
    case 'dead_letter':
      return 'danger';
    default:
      return 'outline';
  }
}

function QueueCapacityIndicator({ capacity }: { readonly capacity: QueueCapacitySnapshot }) {
  const pct = Math.min(100, Math.round(Math.max(capacity.countRatio, capacity.bytesRatio) * 100));
  const barColor =
    capacity.level === 'critical'
      ? 'bg-[var(--danger)]'
      : capacity.level === 'warning'
        ? 'bg-[var(--warning)]'
        : 'bg-[var(--foreground)]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--foreground)]">Queue capacity</span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[var(--foreground-muted)]">
            {capacity.pendingCount} / {capacity.maxPendingOperations} ops · {capacity.pendingBytes}{' '}
            / {capacity.maxPendingBytes} B
          </span>
          <Badge
            tone={
              capacity.level === 'critical'
                ? 'danger'
                : capacity.level === 'warning'
                  ? 'warning'
                  : 'success'
            }
          >
            {capacity.level}
          </Badge>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Queue capacity utilization"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]"
      >
        <div className={`h-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function QueueStudioPage() {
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

  const { clockRef, mutStore, mutEngine, qStore, qEngine } = useMemo(() => {
    const ref = { now: new Date('2026-12-28T12:00:00.000Z') };
    const mStore = new MemoryMutationStore(SANDBOX_CONTEXT, [
      {
        id: COLLECTION_ID,
        name: 'Inventory',
        slug: 'inventory',
        schemaDefinition: {
          required: ['item', 'qty'],
          properties: {
            item: { type: 'string', minLength: 1, maxLength: 60 },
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
    const queueStore = new MemoryQueueStore(SANDBOX_CONTEXT);
    const queueEngine = new PersistentQueueEngine(queueStore, {
      clock: () => ref.now,
      capacityPolicy: { maxPendingOperations: 20, maxPendingBytes: 64 * 1024, warnRatio: 0.75 },
    });
    return {
      clockRef: ref,
      mutStore: mStore,
      mutEngine: new LocalMutationEngine(mStore),
      qStore: queueStore,
      qEngine: queueEngine,
    };
  }, []);

  const [tick, setTick] = useState(0);
  const [seqCounter, setSeqCounter] = useState(1);
  const [busy, setBusy] = useState(false);
  const [inspectOp, setInspectOp] = useState<QueueOperationRecord | null>(null);
  const [lastRecordId, setLastRecordId] = useState<string | null>(null);
  const [lastRecordRev, setLastRecordRev] = useState<number>(0);

  const bump = () => setTick((t) => t + 1);

  const snapshot = useMemo(() => {
    void tick;
    return qEngine.getSnapshot();
  }, [qEngine, tick]);

  const operations = useMemo(() => {
    void tick;
    return qStore.listOperations();
  }, [qStore, tick]);

  const leases = useMemo(() => {
    void tick;
    return qStore.listLeases();
  }, [qStore, tick]);

  const events = useMemo(() => {
    void tick;
    return qStore.listEvents(50);
  }, [qStore, tick]);

  const inboxEntries = useMemo(() => {
    void tick;
    return qStore.listInboxEntries();
  }, [qStore, tick]);

  const consistency = useMemo(() => {
    void tick;
    return qEngine.checkConsistency();
  }, [qEngine, tick]);

  const previewBatch = useMemo(() => {
    void tick;
    return qEngine.previewNextBatch({ maxOperations: 5 });
  }, [qEngine, tick]);

  const deadLetters = operations.filter((o) => o.status === 'dead_letter');

  const enqueueMutation = async (chainOnLast: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const useUpdate = chainOnLast && lastRecordId !== null;
      const recordId = useUpdate ? lastRecordId : generateOperationId();
      const opId = generateOperationId();
      const res = await mutEngine.execute(
        SANDBOX_CONTEXT,
        useUpdate
          ? {
              type: 'update',
              operationId: opId,
              collectionId: COLLECTION_ID,
              recordId,
              expectedLocalRevision: lastRecordRev,
              payload: { item: 'Stock batch', qty: lastRecordRev * 10 },
              schemaVersion: 1,
            }
          : {
              type: 'create',
              operationId: opId,
              collectionId: COLLECTION_ID,
              recordId,
              payload: { item: 'Stock batch', qty: 10 },
              schemaVersion: 1,
            },
        {
          policy: { role: 'editor', authState: 'guest-local' },
          checkQueueCapacity: (bytes) => {
            const cap = qEngine.checkCapacity(bytes);
            return cap.canAccept
              ? null
              : { code: 'QUEUE_CAPACITY_EXCEEDED', message: cap.reason ?? 'Queue is full.' };
          },
        },
      );

      if (res.status === 'committed') {
        const entry = mutStore.getOutboxEntry(opId);
        if (entry) qStore.seedFromOutboxEntry(entry, useUpdate ? 5 : 10);
        setLastRecordId(res.recordId);
        setLastRecordRev(res.localRevision);
        bump();
        notify({
          title: useUpdate ? 'Chained update queued' : 'Create operation queued',
          description: `seq #${res.localSequence}`,
          variant: 'success',
        });
      } else {
        notify({ title: res.error.code, description: res.error.message, variant: 'warning' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = () => {
    const claimed = qEngine.claimNextBatch({
      ownerId: 'sandbox-worker-1',
      ttlMs: 10_000,
      maxOperations: 5,
    });
    bump();
    if (claimed.status === 'claimed') {
      notify({
        title: `Claimed ${claimed.operations.length} op(s)`,
        description: `Fencing token #${claimed.lease.fencingToken}`,
        variant: 'info',
      });
    } else {
      notify({ title: 'No eligible operations to claim', variant: 'info' });
    }
  };

  const handleAdvanceAndRecover = () => {
    clockRef.now = new Date(clockRef.now.getTime() + 15_000);
    const recovered = qEngine.recoverStaleClaims();
    bump();
    notify({
      title: 'Stale claim recovery finished',
      description: `${recovered.recoveredToPending.length} to pending · ${recovered.markedOutcomeUnknown.length} outcome_unknown`,
      variant: recovered.markedOutcomeUnknown.length > 0 ? 'warning' : 'success',
    });
  };

  const handleIngest = async (mode: 'valid' | 'duplicate' | 'conflict') => {
    const seq = mode === 'valid' ? String(seqCounter) : '1';
    const qty = mode === 'conflict' ? 999 : 10;
    const result = await qEngine.ingestInboxChange({
      workspaceId: SANDBOX_CONTEXT.workspaceId,
      projectId: SANDBOX_CONTEXT.projectId,
      streamId: 'main',
      change: {
        sequence: seq,
        collectionId: COLLECTION_ID,
        recordId: '00000000-0000-4000-8000-000000000f01',
        operationId: '00000000-0000-4000-8000-000000000f02',
        changeType: 'create',
        recordRevision: seq,
        schemaVersion: 1,
        payload: { item: 'Demo item', qty },
        committedAt: '2026-12-28T12:00:00.000Z',
      },
    });
    if (mode === 'valid' && result.status === 'received') {
      setSeqCounter((s) => s + 1);
    }
    bump();
    notify({
      title: `Inbox: ${result.status}`,
      description:
        result.status === 'quarantined' ? result.error.message : `stream main seq ${seq}`,
      variant: result.status === 'quarantined' ? 'warning' : 'info',
    });
  };

  const studioBody = (
    <>
      <Alert
        tone="warning"
        title="Isolated browser sandbox — no network synchronization active"
        description="Runs the real @synclab/core PersistentQueueEngine and @synclab/algorithms scheduler against an in-memory transactional store. Real durable SQLite persistence executes in @synclab/sqlite-adapter (QUE-001, QUE-002)."
      />

      <ContentPanel>
        <PanelBody className="space-y-4">
          <QueueCapacityIndicator capacity={snapshot.capacity} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={() => void enqueueMutation(false)}>
              Enqueue create
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!lastRecordId || busy}
              onClick={() => void enqueueMutation(true)}
            >
              Enqueue chained update
            </Button>
            <Button size="sm" variant="outline" onClick={handleClaim}>
              Claim batch
            </Button>
            <Button size="sm" variant="outline" onClick={handleAdvanceAndRecover}>
              Expire clock &amp; recover stale claims
            </Button>
          </div>
        </PanelBody>
      </ContentPanel>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="outbox">Outbox ({operations.length})</TabsTrigger>
          <TabsTrigger value="inbox">Inbox ({inboxEntries.length})</TabsTrigger>
          <TabsTrigger value="dependencies">Dependencies</TabsTrigger>
          <TabsTrigger value="dead-letters">Dead Letters ({deadLetters.length})</TabsTrigger>
          <TabsTrigger value="leases">Leases ({leases.length})</TabsTrigger>
          <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Persisted state counts (actual engine state)
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Pending', value: String(snapshot.countsByStatus.pending), mono: true },
                  { label: 'Claimed', value: String(snapshot.countsByStatus.claimed), mono: true },
                  {
                    label: 'In flight',
                    value: String(snapshot.countsByStatus.in_flight),
                    mono: true,
                  },
                  {
                    label: 'Outcome unknown',
                    value: String(snapshot.outcomeUnknownCount),
                    mono: true,
                  },
                  { label: 'Dead letter', value: String(snapshot.deadLetterCount), mono: true },
                  { label: 'Active leases', value: String(snapshot.activeLeaseCount), mono: true },
                  {
                    label: 'Preview next batch',
                    value: `${previewBatch.operations.length} op(s), ${previewBatch.totalBytes} B`,
                    mono: true,
                  },
                  {
                    label: 'Applied inbox cursors',
                    value:
                      Object.keys(snapshot.contiguousAppliedCursors).length === 0
                        ? 'None yet'
                        : JSON.stringify(snapshot.contiguousAppliedCursors),
                    mono: true,
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="outbox">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Operation ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Token</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {operations.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    Outbox is empty. Enqueue a local mutation above to test scheduling and leasing.
                  </TableCell>
                </TableRow>
              ) : (
                operations.map((op) => (
                  <TableRow key={op.operationId}>
                    <TableCell className="font-mono text-xs">{op.localSequence}</TableCell>
                    <TableCell className="font-mono text-xs">{op.priority}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {op.operationId.slice(0, 8)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{op.operationType}</TableCell>
                    <TableCell>
                      <Badge tone={statusTone(op.status)}>{op.status}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {op.fencingToken > 0 ? `#${op.fencingToken}` : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        {op.status === 'claimed' && op.claimOwner ? (
                          <Button
                            size="compact"
                            variant="outline"
                            onClick={() => {
                              qEngine.transitionOperation({
                                operationId: op.operationId,
                                toStatus: 'in_flight',
                                actor: op.claimOwner ?? 'worker',
                                leaseOwnerId: op.claimOwner ?? 'worker',
                                fencingToken: op.fencingToken,
                              });
                              bump();
                            }}
                          >
                            Mark in_flight
                          </Button>
                        ) : null}
                        {op.status === 'pending' || op.status === 'outcome_unknown' ? (
                          <Button
                            size="compact"
                            variant="ghost"
                            onClick={() => {
                              qEngine.transitionOperation({
                                operationId: op.operationId,
                                toStatus: 'dead_letter',
                                actor: 'sandbox-operator',
                                errorCode: 'SIMULATED_EXHAUSTION',
                                errorCategory: 'operator',
                              });
                              bump();
                            }}
                          >
                            Dead-letter
                          </Button>
                        ) : null}
                        <Button size="compact" variant="outline" onClick={() => setInspectOp(op)}>
                          Inspect
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="inbox" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void handleIngest('valid')}>
              Ingest seq #{seqCounter}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void handleIngest('duplicate')}>
              Send duplicate seq #1
            </Button>
            <Button size="sm" variant="outline" onClick={() => void handleIngest('conflict')}>
              Send conflicting seq #1
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stream</TableHead>
                <TableHead>Sequence</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Error</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inboxEntries.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    No incoming changes staged yet.
                  </TableCell>
                </TableRow>
              ) : (
                inboxEntries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-mono text-xs">{entry.streamId}</TableCell>
                    <TableCell className="font-mono text-xs">{entry.changeSequence}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          entry.status === 'applied'
                            ? 'success'
                            : entry.status === 'quarantined'
                              ? 'danger'
                              : 'info'
                        }
                      >
                        {entry.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{entry.errorCode ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      {entry.status === 'received' ? (
                        <Button
                          size="compact"
                          variant="outline"
                          onClick={() => {
                            qEngine.transitionInboxEntry(entry.id, 'validated');
                            qEngine.transitionInboxEntry(entry.id, 'ready');
                            qEngine.transitionInboxEntry(entry.id, 'applied');
                            bump();
                          }}
                        >
                          Mark applied
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="dependencies">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Deterministic topological dependency list (accessible view)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-2">
              {previewBatch.hasCycle ? (
                <Alert
                  tone="danger"
                  title="Dependency cycle detected"
                  description={`Blocked operation IDs: ${previewBatch.cycleBlockedIds.join(', ')}`}
                />
              ) : null}
              {operations.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">No operations queued.</p>
              ) : (
                <ol className="space-y-1.5 text-xs font-mono">
                  {operations.map((op) => (
                    <li
                      key={op.operationId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] px-3 py-2"
                    >
                      <span>
                        #{op.localSequence} · {op.operationId.slice(0, 8)} ({op.operationType}, p
                        {op.priority})
                      </span>
                      <span className="text-[var(--foreground-subtle)]">
                        predecessor:{' '}
                        {op.predecessorOperationId
                          ? op.predecessorOperationId.slice(0, 8)
                          : 'none (root)'}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="dead-letters">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Operation ID</TableHead>
                <TableHead>Error code</TableHead>
                <TableHead>Fingerprint</TableHead>
                <TableHead className="text-right">Recovery</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deadLetters.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    No dead-letter operations.
                  </TableCell>
                </TableRow>
              ) : (
                deadLetters.map((op) => (
                  <TableRow key={op.operationId}>
                    <TableCell className="font-mono text-xs">
                      {op.operationId.slice(0, 8)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{op.lastErrorCode ?? '—'}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {op.fingerprint.slice(0, 12)}…
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="compact"
                        variant="outline"
                        onClick={() => {
                          qEngine.reprocessDeadLetter(op.operationId, 'sandbox-operator');
                          bump();
                          notify({
                            title: 'Reprocessed to pending',
                            description: 'Immutable operationId preserved.',
                            variant: 'success',
                          });
                        }}
                      >
                        Reprocess
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="leases">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fencing Token</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Ops</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leases.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    No leases issued yet.
                  </TableCell>
                </TableRow>
              ) : (
                leases.map((lease) => (
                  <TableRow key={lease.leaseId}>
                    <TableCell className="font-mono text-xs">#{lease.fencingToken}</TableCell>
                    <TableCell className="font-mono text-xs">{lease.ownerId}</TableCell>
                    <TableCell className="font-mono text-xs">{lease.operationIds.length}</TableCell>
                    <TableCell>
                      <Badge tone={lease.status === 'active' ? 'info' : 'outline'}>
                        {lease.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Timestamp value={lease.expiresAt} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="diagnostics" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Read-only consistency audit
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <Badge tone={consistency.ok ? 'success' : 'danger'}>
                {consistency.ok ? 'Consistent' : 'Integrity errors found'}
              </Badge>
              {consistency.issues.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Zero consistency issues across {consistency.operationCount} outbox operation(s),{' '}
                  {consistency.activeLeaseCount} active lease(s), and {consistency.inboxCount} inbox
                  entry/entries.
                </p>
              ) : (
                <ul className="space-y-1 text-xs font-mono text-[var(--foreground-muted)]">
                  {consistency.issues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`}>
                      [{issue.severity}] {issue.code}: {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Transition event log ({events.length})
              </span>
            </PanelHeader>
            <PanelBody>
              {events.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  No transitions recorded yet.
                </p>
              ) : (
                <ul className="space-y-1 font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                  {events.slice(0, 20).map((evt) => (
                    <li key={evt.id}>
                      {evt.operationId.slice(0, 8)} · {evt.fromStatus ?? 'init'} → {evt.toStatus} (
                      {evt.actor})
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>

      <Dialog open={inspectOp !== null} onOpenChange={(open) => !open && setInspectOp(null)}>
        <DialogContent
          title="Immutable Outbox Envelope"
          description="Operation contents remain separate from mutable delivery metadata (QUE-003)."
        >
          {inspectOp ? (
            <div className="space-y-3">
              <p className="break-all font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                SHA-256: {inspectOp.fingerprint}
              </p>
              <JsonPreview
                value={JSON.parse(inspectOp.canonicalEnvelope) as Record<string, unknown>}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell workspace={workspace} project={project} active="queues">
        {studioBody}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Queue Management Studio"
        description="Inspect durable outbox/inbox state machines, deterministic topological batches, monotonic fencing leases, backpressure, and dead-letter recovery."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">In-memory sandbox</Badge>
            <Badge tone="outline">Outbox: {snapshot.totalOutbox}</Badge>
            <Badge tone="outline">Inbox: {inboxEntries.length}</Badge>
          </div>
        }
      />
      {studioBody}
    </PageLayout>
  );
}
