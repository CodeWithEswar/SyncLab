import { useEffect, useRef, useState } from 'react';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type PendingOperationRecord,
  type SdkConflictRecord,
  type SdkTransportAdapter,
  type StoredRecordEnvelope,
  type SyncClient,
  type TransportPushOutcome,
} from '@synclab/sdk';
import { createInMemoryStorageAdapter } from '@synclab/sdk/testing';
import { Badge, Button, Card, CodeBlock, Icon, Input } from '@synclab/ui';
import { z } from 'zod';

const labTasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

interface HubState {
  seq: number;
  log: { seq: number; record: StoredRecordEnvelope }[];
  receipts: Map<string, TransportPushOutcome>;
  records: Map<string, StoredRecordEnvelope>;
  dropNextResponse: boolean;
  injectConflictOnce: boolean;
}

function createHub(): HubState {
  return {
    seq: 0,
    log: [],
    receipts: new Map(),
    records: new Map(),
    dropNextResponse: false,
    injectConflictOnce: false,
  };
}

function makeHubTransport(hub: HubState, onlineRef: { current: boolean }): SdkTransportAdapter {
  return {
    adapterId: 'lab-in-memory-hub',
    protocolVersion: 'sync/v1',
    async push(ops) {
      if (!onlineRef.current) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      const outcomes: TransportPushOutcome[] = [];
      for (const op of ops) {
        const existing = hub.receipts.get(op.operationId);
        if (existing) {
          outcomes.push(existing);
          continue;
        }
        if (hub.injectConflictOnce) {
          hub.injectConflictOnce = false;
          const remote = hub.records.get(op.recordId);
          const outcome: TransportPushOutcome = {
            operationId: op.operationId,
            status: 'conflicted',
            conflict: {
              conflictId: `cf_${op.operationId.slice(0, 8)}`,
              collection: op.collection,
              recordId: op.recordId,
              localRevision: op.nextRevision,
              remoteRevision: (remote?.revision ?? op.nextRevision) + 1,
              localPayload: op.payload,
              remotePayload: remote?.data ?? { id: op.recordId, title: 'Edited on Device B', completed: false },
              status: 'open',
              detectedAt: new Date().toISOString(),
            },
          };
          hub.receipts.set(op.operationId, outcome);
          outcomes.push(outcome);
          continue;
        }
        hub.seq += 1;
        const stored: StoredRecordEnvelope = {
          id: op.recordId,
          collection: op.collection,
          data: op.payload ?? {},
          revision: op.nextRevision,
          deleted: op.opType === 'remove',
          updatedAt: new Date().toISOString(),
        };
        hub.records.set(op.recordId, stored);
        hub.log.push({ seq: hub.seq, record: stored });
        const ack: TransportPushOutcome = {
          operationId: op.operationId,
          status: 'acknowledged',
          authoritativeRevision: op.nextRevision,
        };
        hub.receipts.set(op.operationId, ack);
        outcomes.push(ack);
      }
      if (hub.dropNextResponse) {
        hub.dropNextResponse = false;
        throw new Error('Simulated lost HTTP response after server commit.');
      }
      return outcomes;
    },
    async pull(cursor) {
      if (!onlineRef.current) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      const since = cursor ? Number(cursor) : 0;
      const changes = hub.log.filter((entry) => entry.seq > since).map((entry) => entry.record);
      return {
        changes,
        nextCursor: String(hub.seq),
        hasMore: false,
      };
    },
    async lookupReceipt(operationId) {
      if (!onlineRef.current) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      return hub.receipts.get(operationId) ?? null;
    },
  };
}

/**
 * Real two-replica offline synchronization sandbox powered by two live createSyncClient instances
 * sharing an in-memory mock hub. Zero fake counters.
 */
export function OfflineTwoReplicaPlayground() {
  const hubRef = useRef<HubState>(createHub());
  const onlineARef = useRef(true);
  const onlineBRef = useRef(true);
  const clientARef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);
  const clientBRef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);

  const [ready, setReady] = useState(false);
  const [onlineA, setOnlineA] = useState(true);
  const [pendingA, setPendingA] = useState(0);
  const [recordsA, setRecordsA] = useState<readonly StoredRecordEnvelope[]>([]);
  const [recordsB, setRecordsB] = useState<readonly StoredRecordEnvelope[]>([]);
  const [hubCount, setHubCount] = useState(0);
  const [checkpointB, setCheckpointB] = useState<string | null>(null);
  const [note, setNote] = useState('Initialize both replicas to begin.');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [seqCounter, setSeqCounter] = useState(1);

  const disposeBoth = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    clientARef.current = null;
    clientBRef.current = null;
    await Promise.allSettled([a?.dispose(), b?.dispose()]);
  };

  useEffect(() => {
    return () => {
      void disposeBoth();
    };
  }, []);

  const refresh = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    const [stA, stB, listA, listB] = await Promise.all([
      a.getStatus(),
      b.getStatus(),
      a.collection('tasks').list(),
      b.collection('tasks').list(),
    ]);
    setPendingA(stA.pendingCount);
    setCheckpointB(stB.checkpoint);
    setRecordsA(listA);
    setRecordsB(listB);
    setHubCount(hubRef.current.records.size);
  };

  const init = async () => {
    setBusy('init');
    setError(null);
    try {
      await disposeBoth();
      hubRef.current = createHub();
      onlineARef.current = true;
      onlineBRef.current = true;
      setOnlineA(true);
      const a = createSyncClient({
        workspaceId: 'ws-multi-lab',
        projectId: 'proj-multi-lab',
        replicaId: 'device-a',
        collections: [labTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeHubTransport(hubRef.current, onlineARef),
      });
      const b = createSyncClient({
        workspaceId: 'ws-multi-lab',
        projectId: 'proj-multi-lab',
        replicaId: 'device-b',
        collections: [labTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeHubTransport(hubRef.current, onlineBRef),
      });
      await Promise.all([a.initialize(), b.initialize()]);
      await Promise.all([a.start(), b.start()]);
      clientARef.current = a;
      clientBRef.current = b;
      setReady(true);
      setSeqCounter(1);
      setNote('Both replicas initialized. Try taking Device A offline and creating a record.');
      await refresh();
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const toggleOfflineA = () => {
    const next = !onlineARef.current;
    onlineARef.current = next;
    setOnlineA(next);
    setNote(
      next
        ? 'Device A reconnected. Push pending changes to the shared hub.'
        : 'Device A is offline. Local edits still commit atomically to its outbox.',
    );
  };

  const createOnA = async () => {
    if (!clientARef.current) return;
    setBusy('create');
    setError(null);
    try {
      const id = `task-${seqCounter}`;
      await clientARef.current.collection('tasks').create({
        id,
        title: `Offline draft #${seqCounter}`,
        completed: false,
      });
      setSeqCounter((n) => n + 1);
      setNote(`Device A saved "${id}" locally${onlineARef.current ? '.' : ' while offline.'}`);
      await refresh();
    } catch (err) {
      setError(`${toSdkError(err).code} · ${toSdkError(err).recommendedAction}`);
    } finally {
      setBusy(null);
    }
  };

  const pushFromA = async () => {
    if (!clientARef.current) return;
    setBusy('push');
    setError(null);
    try {
      const res = await clientARef.current.push();
      setNote(
        `Device A pushed ${res.pushedCount} op(s): ${res.acknowledgedCount} acknowledged by hub.`,
      );
      await refresh();
    } catch (err) {
      const e = toSdkError(err);
      setError(`${e.code} · Operation stayed queued locally.`);
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const pullIntoB = async () => {
    if (!clientBRef.current) return;
    setBusy('pull');
    setError(null);
    try {
      const res = await clientBRef.current.pull();
      setNote(
        `Device B pulled ${res.pulledCount} change(s). Checkpoint is now ${res.checkpoint ?? 'null'}.`,
      );
      await refresh();
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card id="two-replica" className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-base font-bold text-[var(--foreground)]">
            Two-device offline synchronization
          </h3>
          <p className="sdk-note">
            Two real <code>createSyncClient</code> instances sharing an in-memory mock hub
            (non-durable sandbox).
          </p>
        </div>
        <Button size="sm" variant={ready ? 'ghost' : 'primary'} loading={busy === 'init'} loadingText="Initializing…" onClick={() => void init()}>
          <Icon name={ready ? 'refresh' : 'play'} size={14} />
          {ready ? 'Reset sandbox' : 'Initialize replicas'}
        </Button>
      </div>

      {ready && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <Icon name="device" size={15} /> Device A
                </span>
                <Badge size="sm" tone={onlineA ? 'success' : 'warning'}>
                  {onlineA ? 'Online' : 'Offline'}
                </Badge>
              </div>
              <p className="font-mono text-xs text-[var(--foreground-muted)]">
                {recordsA.length} records · {pendingA} pending
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" disabled={!!busy} onClick={toggleOfflineA}>
                  {onlineA ? 'Go offline' : 'Reconnect'}
                </Button>
                <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === 'create'} loadingText="Saving…" onClick={() => void createOnA()}>
                  Create record
                </Button>
                <Button size="sm" variant="primary" disabled={!!busy || pendingA === 0} loading={busy === 'push'} loadingText="Pushing…" onClick={() => void pushFromA()}>
                  Push
                </Button>
              </div>
              <ul className="space-y-1 pt-1 font-mono text-xs">
                {recordsA.map((r) => (
                  <li key={r.id} className="truncate">
                    {r.id}: {String(r.data['title'])} (v{r.revision})
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-4 text-center">
              <span className="inline-flex items-center justify-center gap-1.5 text-sm font-bold">
                <Icon name="database" size={15} /> Shared mock hub
              </span>
              <p className="font-mono text-2xl font-bold tabular-nums">{hubCount}</p>
              <p className="text-xs text-[var(--foreground-muted)]">
                Authoritative records · seq {hubRef.current.seq}
              </p>
            </div>

            <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <Icon name="device" size={15} /> Device B
                </span>
                <Badge size="sm" tone="info">
                  cp: {checkpointB ?? 'none'}
                </Badge>
              </div>
              <p className="font-mono text-xs text-[var(--foreground-muted)]">
                {recordsB.length} records synced
              </p>
              <Button size="sm" variant="primary" disabled={!!busy} loading={busy === 'pull'} loadingText="Pulling…" onClick={() => void pullIntoB()}>
                Pull changes
              </Button>
              <ul className="space-y-1 pt-1 font-mono text-xs">
                {recordsB.map((r) => (
                  <li key={r.id} className="truncate">
                    {r.id}: {String(r.data['title'])} (v{r.revision})
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="sdk-note" role="status">
            {error ? <span className="text-[var(--danger-foreground)]">{error}</span> : note}
          </p>
        </>
      )}
    </Card>
  );
}

/**
 * Interactive conflict resolution lab using client.conflicts.list() & client.conflicts.resolve().
 */
export function ConflictResolutionTutorial() {
  const hubRef = useRef<HubState>(createHub());
  const clientRef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);
  const [stage, setStage] = useState<'idle' | 'ready' | 'conflicted' | 'resolved'>('idle');
  const [conflict, setConflict] = useState<SdkConflictRecord | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState('Merged: Ship v1.1');
  const [finalRecord, setFinalRecord] = useState<StoredRecordEnvelope | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      void clientRef.current?.dispose().catch(() => undefined);
    };
  }, []);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await clientRef.current?.dispose().catch(() => undefined);
      hubRef.current = createHub();
      const online = { current: true };
      const c = createSyncClient({
        workspaceId: 'ws-conflict',
        projectId: 'proj-conflict',
        replicaId: 'device-a',
        collections: [labTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeHubTransport(hubRef.current, online),
      });
      await c.initialize();
      await c.start();
      await c.collection('tasks').create({ id: 'doc-1', title: 'Base title', completed: false });
      await c.push();
      clientRef.current = c;
      setConflict(null);
      setFinalRecord(null);
      setStage('ready');
    } catch (e) {
      setError(toSdkError(e).code);
    } finally {
      setBusy(false);
    }
  };

  const triggerConflict = async () => {
    if (!clientRef.current) return;
    setBusy(true);
    setError(null);
    try {
      hubRef.current.records.set('doc-1', {
        id: 'doc-1',
        collection: 'tasks',
        data: { id: 'doc-1', title: 'Device B: Ship v2', completed: false },
        revision: 2,
        deleted: false,
        updatedAt: new Date().toISOString(),
      });
      hubRef.current.injectConflictOnce = true;
      await clientRef.current.collection('tasks').update('doc-1', { title: 'Device A: Ship v1' });
      await clientRef.current.push();
      const list = await clientRef.current.conflicts.list();
      setConflict(list[0] ?? null);
      setStage('conflicted');
    } catch (e) {
      setError(toSdkError(e).code);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async () => {
    if (!clientRef.current || !conflict) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await clientRef.current.conflicts.resolve({
        conflictId: conflict.conflictId,
        resolvedData: { title: resolvedTitle.trim() || 'Resolved title', completed: false },
      });
      setFinalRecord(updated);
      setStage('resolved');
    } catch (e) {
      setError(`${toSdkError(e).code} · ${toSdkError(e).recommendedAction}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="conflict-lab" className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Manual conflict resolution</h3>
          <p className="sdk-note">
            Persistent SDK replicas require <code>conflictPolicy: &apos;manual&apos;</code> so edits
            are never silently overwritten.
          </p>
        </div>
        <Button size="sm" variant={stage === 'idle' ? 'primary' : 'ghost'} loading={busy} onClick={() => void start()}>
          {stage === 'idle' ? 'Start conflict scenario' : 'Reset'}
        </Button>
      </div>

      {stage === 'ready' && (
        <div className="space-y-3">
          <p className="text-sm text-[var(--foreground-secondary)]">
            Base record <code>doc-1</code> is synced at revision 1 (<code>&quot;Base title&quot;</code>).
            Now simulate concurrent edits on Device A and Device B.
          </p>
          <Button size="sm" variant="primary" loading={busy} loadingText="Simulating…" onClick={() => void triggerConflict()}>
            Simulate concurrent edit
          </Button>
        </div>
      )}

      {stage === 'conflicted' && conflict && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-3 text-xs">
              <p className="mb-1 font-bold">Base (v1)</p>
              <code>&quot;Base title&quot;</code>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--warning-border)] bg-[var(--warning-bg)]/40 p-3 text-xs">
              <p className="mb-1 font-bold">Device A (local v{conflict.localRevision})</p>
              <code>{String(conflict.localPayload?.['title'] ?? '')}</code>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--information-border)] bg-[var(--information-bg)]/40 p-3 text-xs">
              <p className="mb-1 font-bold">Device B (remote v{conflict.remoteRevision})</p>
              <code>{String(conflict.remotePayload?.['title'] ?? '')}</code>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Resolved title"
              value={resolvedTitle}
              onChange={(e) => setResolvedTitle(e.target.value)}
            />
            <Button size="sm" variant="primary" loading={busy} loadingText="Resolving…" onClick={() => void resolve()}>
              Resolve conflict
            </Button>
          </div>
        </div>
      )}

      {stage === 'resolved' && finalRecord && (
        <div className="space-y-2">
          <Badge tone="success">Conflict resolved explicitly</Badge>
          <CodeBlock language="json" code={JSON.stringify(finalRecord, null, 2)} compact />
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-[var(--danger-foreground)]">
          {error}
        </p>
      )}
    </Card>
  );
}

/**
 * Interactive crash recovery tutorial demonstrating lost response after server commit ->
 * outcome_unknown -> receipt lookup reconciling to 1 authoritative effect.
 */
export function CrashRecoveryTutorial() {
  const hubRef = useRef<HubState>(createHub());
  const clientRef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);
  const [step, setStep] = useState<'idle' | 'queued' | 'unknown' | 'reconciled'>('idle');
  const [op, setOp] = useState<PendingOperationRecord | null>(null);
  const [serverEffects, setServerEffects] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    return () => {
      void clientRef.current?.dispose().catch(() => undefined);
    };
  }, []);

  const setupAndCreate = async () => {
    setBusy(true);
    try {
      await clientRef.current?.dispose().catch(() => undefined);
      hubRef.current = createHub();
      hubRef.current.dropNextResponse = true;
      const c = createSyncClient({
        workspaceId: 'ws-recovery',
        projectId: 'proj-recovery',
        replicaId: 'device-a',
        collections: [labTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeHubTransport(hubRef.current, { current: true }),
      });
      await c.initialize();
      await c.start();
      await c.collection('tasks').create({ id: 'order-1', title: 'Purchase Order #101', completed: false });
      const ops = await c.getPendingOperations();
      clientRef.current = c;
      setOp(ops[0] ?? null);
      setServerEffects(hubRef.current.log.length);
      setMessage('Operation saved locally with a stable operationId. Next push will commit on the server and drop the response.');
      setStep('queued');
    } finally {
      setBusy(false);
    }
  };

  const pushAndLoseResponse = async () => {
    if (!clientRef.current) return;
    setBusy(true);
    try {
      await clientRef.current.push();
    } catch {
      const ops = await clientRef.current.getPendingOperations();
      setOp(ops[0] ?? null);
      setServerEffects(hubRef.current.log.length);
      setMessage('Response lost! Server already applied 1 authoritative write, while the client safely marked the op "outcome_unknown" without regenerating its ID.');
      setStep('unknown');
    } finally {
      setBusy(false);
    }
  };

  const reconcile = async () => {
    if (!clientRef.current) return;
    setBusy(true);
    try {
      const summary = await clientRef.current.push();
      const ops = await clientRef.current.getPendingOperations();
      setOp(ops[0] ?? null);
      setServerEffects(hubRef.current.log.length);
      setMessage(
        `Reconciled! acknowledgedCount = ${summary.acknowledgedCount}. Server log still has exactly ${hubRef.current.log.length} authoritative effect (zero duplicates).`,
      );
      setStep('reconciled');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="recovery-lab" className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Lost-response recovery (idempotency)</h3>
          <p className="sdk-note">
            Memory sandbox simulation. Shows why retrying with the same <code>operationId</code>{' '}
            yields one authoritative effect.
          </p>
        </div>
        <Button size="sm" variant={step === 'idle' ? 'primary' : 'ghost'} loading={busy} onClick={() => void setupAndCreate()}>
          {step === 'idle' ? 'Create order & arm fault' : 'Reset'}
        </Button>
      </div>

      {step !== 'idle' && (
        <>
          <dl className="sdk-metrics">
            <div>
              <dt>Client op status</dt>
              <dd className="!text-base">{op?.status ?? 'none'}</dd>
            </div>
            <div>
              <dt>Server effects</dt>
              <dd>{serverEffects}</dd>
            </div>
            <div>
              <dt>Operation ID</dt>
              <dd className="!text-sm">{op ? op.operationId.slice(0, 8) + '…' : '—'}</dd>
            </div>
          </dl>

          <p className="text-sm text-[var(--foreground-secondary)]" role="status">
            {message}
          </p>

          <div className="flex flex-wrap gap-2">
            {step === 'queued' && (
              <Button size="sm" variant="primary" loading={busy} loadingText="Sending…" onClick={() => void pushAndLoseResponse()}>
                Push &amp; drop response
              </Button>
            )}
            {step === 'unknown' && (
              <Button size="sm" variant="primary" loading={busy} loadingText="Reconciling…" onClick={() => void reconcile()}>
                Recover via receipt lookup
              </Button>
            )}
            {step === 'reconciled' && (
              <Badge tone="success">1 authoritative effect · 0 duplicates</Badge>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
