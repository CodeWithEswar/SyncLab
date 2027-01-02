import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type PendingOperationRecord,
  type SdkTransportAdapter,
  type StoredRecordEnvelope,
  type SyncClient,
  type TransportPushOutcome,
} from '@synclab/sdk';
import { createInMemoryStorageAdapter } from '@synclab/sdk/testing';
import {
  Button,
  CodeBlock,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  InlineCode,
  Popover,
  PopoverContent,
  PopoverTrigger,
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
  Tooltip,
  cn,
} from '@synclab/ui';
import { z } from 'zod';
import { DocsContent } from '../docs/mdx/DocsContent';
import { SdkInspectorOverlay } from './SdkInspectorOverlay';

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
}

function createHub(): HubState {
  return {
    seq: 0,
    log: [],
    receipts: new Map(),
    records: new Map(),
    dropNextResponse: false,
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

type InspectTarget = 'device-a' | 'hub' | 'device-b' | null;
type SyncPhase = 'idle' | 'push' | 'pull' | null;

const STEP_SNIPPETS: Record<number, { readonly title: string; readonly code: string }> = {
  0: {
    title: 'Initialize both replicas',
    code: `await Promise.all([deviceA.initialize(), deviceB.initialize()]);
await Promise.all([deviceA.start(), deviceB.start()]);`,
  },
  1: {
    title: 'Take Device A offline',
    code: `// Disconnect transport for replica "device-a"
deviceA.pause();`,
  },
  2: {
    title: 'Create a record locally',
    code: `await deviceA.collection('tasks').create({
  id: 'task-1',
  title: 'Offline draft #1',
  completed: false,
});`,
  },
  3: {
    title: 'Reconnect Device A',
    code: `await deviceA.resume();`,
  },
  4: {
    title: 'Push pending operation',
    code: `const pushed = await deviceA.push();
// pushed.acknowledgedCount === 1`,
  },
  5: {
    title: 'Pull changes on Device B',
    code: `const pulled = await deviceB.pull();
// pulled.pulledCount === 1, pulled.checkpoint === '1'`,
  },
};

function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 479px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 479px)');
    const update = () => setCompact(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return compact;
}

function SyncTopologySvg({
  ready,
  onlineA,
  pendingA,
  countA,
  hubCount,
  hubSeq,
  countB,
  checkpointB,
  phase,
  onInspect,
}: {
  readonly ready: boolean;
  readonly onlineA: boolean;
  readonly pendingA: number;
  readonly countA: number;
  readonly hubCount: number;
  readonly hubSeq: number;
  readonly countB: number;
  readonly checkpointB: string | null;
  readonly phase: SyncPhase;
  readonly onInspect: (target: InspectTarget) => void;
}) {
  const uid = useId();
  const compact = useIsCompactViewport();
  const pushActive = phase === 'push';
  const pullActive = phase === 'pull';

  const handleKey = (target: InspectTarget) => (e: React.KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onInspect(target);
    }
  };

  if (compact) {
    return (
      <figure className="m-0">
        <svg
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
          viewBox="0 0 280 248"
          className="mx-auto h-auto w-full max-w-[280px] select-none"
        >
          <title id={`${uid}-t`}>Two-device offline synchronization topology</title>
          <desc id={`${uid}-d`}>
            Device A ({countA} records, {pendingA} pending, {onlineA ? 'online' : 'offline'})
            connects to the shared mock hub ({hubCount} records, seq {hubSeq}), which Device B (
            {countB} records, checkpoint {checkpointB ?? 'none'}) pulls from incrementally.
          </desc>

          {/* Vertical link: Device A -> Hub */}
          <line
            x1="140"
            y1="66"
            x2="140"
            y2="92"
            stroke={
              !onlineA
                ? 'var(--warning-border)'
                : pushActive
                  ? 'var(--interactive-outline)'
                  : 'var(--border-strong)'
            }
            strokeWidth={pushActive ? 2.4 : 1.5}
            strokeDasharray={!onlineA ? '5 4' : undefined}
          />
          {!onlineA && (
            <text
              x="150"
              y="83"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fill="var(--warning-foreground)"
            >
              offline
            </text>
          )}
          {onlineA && pushActive && (
            <circle r="4" fill="var(--interactive-outline)">
              <animateMotion dur="0.7s" repeatCount="1" path="M140,66 L140,92" />
            </circle>
          )}

          {/* Vertical link: Hub -> Device B */}
          <line
            x1="140"
            y1="156"
            x2="140"
            y2="182"
            stroke={pullActive ? 'var(--interactive-outline)' : 'var(--border-strong)'}
            strokeWidth={pullActive ? 2.4 : 1.5}
          />
          {pullActive && (
            <circle r="4" fill="var(--interactive-outline)">
              <animateMotion dur="0.7s" repeatCount="1" path="M140,156 L140,182" />
            </circle>
          )}

          {/* Device A */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Inspect Device A"
            onClick={() => onInspect('device-a')}
            onKeyDown={handleKey('device-a')}
            className="cursor-pointer focus:outline-none"
          >
            <rect
              x="36"
              y="10"
              width="208"
              height="56"
              rx="14"
              fill="var(--sidebar)"
              stroke={onlineA ? 'var(--border-strong)' : 'var(--warning-border)'}
              strokeWidth="1.2"
            />
            <circle
              cx="224"
              cy="28"
              r="3.5"
              fill={onlineA ? 'var(--success-foreground)' : 'var(--warning-foreground)'}
            />
            <text x="54" y="33" fontSize="12.5" fontWeight="700" fill="var(--foreground)">
              Device A
            </text>
            <text
              x="54"
              y="52"
              fontSize="11"
              fontFamily="var(--font-mono)"
              fill="var(--foreground-secondary)"
            >
              {ready ? `${countA} rec · ${pendingA} outbox` : 'idle'}
            </text>
          </g>

          {/* Mock hub */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Inspect shared mock hub"
            onClick={() => onInspect('hub')}
            onKeyDown={handleKey('hub')}
            className="cursor-pointer focus:outline-none"
          >
            <rect
              x="52"
              y="92"
              width="176"
              height="64"
              rx="18"
              fill="var(--card)"
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
            <text x="140" y="114" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--foreground)">
              Mock hub
            </text>
            <text
              x="140"
              y="134"
              textAnchor="middle"
              fontSize="16"
              fontWeight="700"
              fontFamily="var(--font-mono)"
              fill="var(--foreground)"
            >
              {hubCount}
            </text>
            <text
              x="140"
              y="148"
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fill="var(--foreground-muted)"
            >
              seq {hubSeq}
            </text>
          </g>

          {/* Device B */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Inspect Device B"
            onClick={() => onInspect('device-b')}
            onKeyDown={handleKey('device-b')}
            className="cursor-pointer focus:outline-none"
          >
            <rect
              x="36"
              y="182"
              width="208"
              height="56"
              rx="14"
              fill="var(--sidebar)"
              stroke="var(--border-strong)"
              strokeWidth="1.2"
            />
            <circle
              cx="224"
              cy="200"
              r="3.5"
              fill={ready ? 'var(--interactive-outline)' : 'var(--border-strong)'}
            />
            <text x="54" y="205" fontSize="12.5" fontWeight="700" fill="var(--foreground)">
              Device B
            </text>
            <text
              x="54"
              y="224"
              fontSize="11"
              fontFamily="var(--font-mono)"
              fill="var(--foreground-secondary)"
            >
              {ready ? `${countB} rec · cp ${checkpointB ?? '—'}` : 'idle'}
            </text>
          </g>
        </svg>
      </figure>
    );
  }

  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-labelledby={`${uid}-t ${uid}-d`}
        viewBox="0 0 640 164"
        className="h-auto w-full select-none"
      >
        <title id={`${uid}-t`}>Two-device offline synchronization topology</title>
        <desc id={`${uid}-d`}>
          Device A ({countA} records, {pendingA} pending, {onlineA ? 'online' : 'offline'}) connects
          to the shared mock hub ({hubCount} records, seq {hubSeq}), which Device B ({countB}{' '}
          records, checkpoint {checkpointB ?? 'none'}) pulls from incrementally.
        </desc>

        {/* Link: Device A <-> Hub */}
        <line
          x1="176"
          y1="82"
          x2="254"
          y2="82"
          stroke={
            !onlineA
              ? 'var(--warning-border)'
              : pushActive
                ? 'var(--interactive-outline)'
                : 'var(--border-strong)'
          }
          strokeWidth={pushActive ? 2.4 : 1.5}
          strokeDasharray={!onlineA ? '5 4' : undefined}
        />
        {!onlineA && (
          <text
            x="215"
            y="71"
            textAnchor="middle"
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill="var(--warning-foreground)"
          >
            offline
          </text>
        )}
        {onlineA && pushActive && (
          <circle r="4" fill="var(--interactive-outline)">
            <animateMotion dur="0.7s" repeatCount="1" path="M176,82 L254,82" />
          </circle>
        )}

        {/* Link: Hub <-> Device B */}
        <line
          x1="386"
          y1="82"
          x2="464"
          y2="82"
          stroke={pullActive ? 'var(--interactive-outline)' : 'var(--border-strong)'}
          strokeWidth={pullActive ? 2.4 : 1.5}
        />
        {pullActive && (
          <circle r="4" fill="var(--interactive-outline)">
            <animateMotion dur="0.7s" repeatCount="1" path="M386,82 L464,82" />
          </circle>
        )}

        {/* Device A isometric node */}
        <g
          role="button"
          tabIndex={0}
          aria-label="Inspect Device A"
          onClick={() => onInspect('device-a')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onInspect('device-a');
            }
          }}
          className="cursor-pointer focus:outline-none"
        >
          <polygon points="96,22 174,50 96,78 18,50" fill="var(--sidebar)" stroke={onlineA ? 'var(--border-strong)' : 'var(--warning-border)'} strokeWidth="1.2" />
          <polygon points="18,50 96,78 96,136 18,108" fill="var(--card)" stroke={onlineA ? 'var(--border-strong)' : 'var(--warning-border)'} strokeWidth="1.2" />
          <polygon points="96,78 174,50 174,108 96,136" fill="var(--surface-elevated)" stroke={onlineA ? 'var(--border-strong)' : 'var(--warning-border)'} strokeWidth="1.2" />
          <text x="96" y="54" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Device A
          </text>
          <text x="96" y="102" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">
            {ready ? `${countA} rec · ${pendingA} outbox` : 'idle'}
          </text>
          <circle cx="144" cy="50" r="3.5" fill={onlineA ? 'var(--success-foreground)' : 'var(--warning-foreground)'} />
        </g>

        {/* Shared Mock Hub cylinder */}
        <g
          role="button"
          tabIndex={0}
          aria-label="Inspect shared mock hub"
          onClick={() => onInspect('hub')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onInspect('hub');
            }
          }}
          className="cursor-pointer focus:outline-none"
        >
          <ellipse cx="320" cy="48" rx="62" ry="20" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <path d="M258,48 v68 a62,20 0 0 0 124,0 v-68" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <ellipse cx="320" cy="48" rx="62" ry="20" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <text x="320" y="52" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Mock hub
          </text>
          <text x="320" y="96" textAnchor="middle" fontSize="17" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--foreground)">
            {hubCount}
          </text>
          <text x="320" y="114" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            seq {hubSeq}
          </text>
        </g>

        {/* Device B isometric node */}
        <g
          role="button"
          tabIndex={0}
          aria-label="Inspect Device B"
          onClick={() => onInspect('device-b')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onInspect('device-b');
            }
          }}
          className="cursor-pointer focus:outline-none"
        >
          <polygon points="544,22 622,50 544,78 466,50" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <polygon points="466,50 544,78 544,136 466,108" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <polygon points="544,78 622,50 622,108 544,136" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <text x="544" y="54" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Device B
          </text>
          <text x="544" y="102" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">
            {ready ? `${countB} rec · cp ${checkpointB ?? '—'}` : 'idle'}
          </text>
          <circle cx="592" cy="50" r="3.5" fill={ready ? 'var(--interactive-outline)' : 'var(--border-strong)'} />
        </g>
      </svg>
    </figure>
  );
}

/**
 * Interactive two-replica offline synchronization playground powered by two real
 * `createSyncClient` instances sharing an isolated in-memory mock hub.
 */
export function OfflineTwoReplicaPlayground() {
  const hubRef = useRef<HubState>(createHub());
  const onlineARef = useRef(true);
  const onlineBRef = useRef(true);
  const clientARef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);
  const clientBRef = useRef<SyncClient<readonly [typeof labTasks]> | null>(null);
  const infoTimerRef = useRef<number | null>(null);
  const infoPinnedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [onlineA, setOnlineA] = useState(true);
  const [pendingA, setPendingA] = useState(0);
  const [outboxA, setOutboxA] = useState<readonly PendingOperationRecord[]>([]);
  const [recordsA, setRecordsA] = useState<readonly StoredRecordEnvelope[]>([]);
  const [recordsB, setRecordsB] = useState<readonly StoredRecordEnvelope[]>([]);
  const [hubCount, setHubCount] = useState(0);
  const [hubSeq, setHubSeq] = useState(0);
  const [checkpointB, setCheckpointB] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [note, setNote] = useState('Initialize both replicas to begin.');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [phase, setPhase] = useState<SyncPhase>(null);
  const [seqCounter, setSeqCounter] = useState(1);
  const [inspected, setInspected] = useState<InspectTarget>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const disposeBoth = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    clientARef.current = null;
    clientBRef.current = null;
    await Promise.allSettled([a?.dispose(), b?.dispose()]);
  };

  useEffect(() => {
    return () => {
      if (infoTimerRef.current !== null) window.clearTimeout(infoTimerRef.current);
      void disposeBoth();
    };
  }, []);

  const refresh = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    const [stA, stB, listA, listB, opsA] = await Promise.all([
      a.getStatus(),
      b.getStatus(),
      a.collection('tasks').list(),
      b.collection('tasks').list(),
      a.getPendingOperations(),
    ]);
    setPendingA(stA.pendingCount);
    setOutboxA(opsA);
    setCheckpointB(stB.checkpoint);
    setRecordsA(listA);
    setRecordsB(listB);
    setHubCount(hubRef.current.records.size);
    setHubSeq(hubRef.current.seq);
  };

  const init = async () => {
    setBusy('init');
    setError(null);
    setPhase(null);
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
      setStep(1);
      setSeqCounter(1);
      setNote('Both replicas initialized. Take Device A offline and create a record.');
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
    setStep((s) => (!next && s === 1 ? 2 : next && s === 3 ? 4 : s));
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
      setStep((s) => (s === 2 ? 3 : s));
      setNote(`Device A saved "${id}" locally${onlineARef.current ? '.' : ' while offline.'}`);
      await refresh();
    } catch (err) {
      setError(`${toSdkError(err).code} · ${toSdkError(err).recommendedAction}`);
    } finally {
      setBusy(null);
    }
  };

  const pushFromA = async (simulateDrop = false) => {
    if (!clientARef.current) return;
    setBusy('push');
    setError(null);
    setPhase('push');
    if (simulateDrop) hubRef.current.dropNextResponse = true;
    try {
      const res = await clientARef.current.push();
      setStep((s) => (s === 4 ? 5 : s));
      setNote(
        `Device A pushed ${res.pushedCount} op(s): ${res.acknowledgedCount} acknowledged by hub.`,
      );
      await refresh();
    } catch (err) {
      const e = toSdkError(err);
      setError(`${e.code} · Operation stayed queued locally for idempotent retry.`);
      await refresh();
    } finally {
      setBusy(null);
      window.setTimeout(() => setPhase(null), 700);
    }
  };

  const pullIntoB = async () => {
    if (!clientBRef.current) return;
    setBusy('pull');
    setError(null);
    setPhase('pull');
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
      window.setTimeout(() => setPhase(null), 700);
    }
  };

  const snippet = STEP_SNIPPETS[step] ?? STEP_SNIPPETS[0];
  const progressPct = Math.round((step / 5) * 100);

  return (
    <div className="space-y-8">
      <section
        id="two-replica"
        className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]"
      >
        {/* Compact single-row header */}
        <div className="flex h-11 flex-nowrap items-center justify-between gap-2 px-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
              <span className="sm:hidden">Sync</span>
              <span className="hidden sm:inline">Synchronization playground</span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
              Step {step} of 5
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <Popover
              open={infoOpen}
              onOpenChange={(next) => {
                if (infoTimerRef.current !== null) window.clearTimeout(infoTimerRef.current);
                setInfoOpen(next);
                infoPinnedRef.current = next;
              }}
              modal={false}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Sandbox information"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'touch') return;
                    if (infoTimerRef.current !== null) window.clearTimeout(infoTimerRef.current);
                    setInfoOpen(true);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'touch' || infoPinnedRef.current) return;
                    infoTimerRef.current = window.setTimeout(() => {
                      if (!infoPinnedRef.current) setInfoOpen(false);
                    }, 140);
                  }}
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="info" size={15} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={6} className="w-64 p-3">
                <div className="space-y-1 text-xs leading-relaxed">
                  <p className="font-semibold text-[var(--foreground)]">Memory sandbox</p>
                  <p className="text-[var(--foreground-muted)]">
                    Two independent <InlineCode>createSyncClient</InlineCode> instances share an
                    isolated in-memory mock hub. Data is temporary and never sent to Supabase.
                  </p>
                </div>
              </PopoverContent>
            </Popover>

            {ready && (
              <>
                <Tooltip content="Reset sandbox">
                  <button
                    type="button"
                    aria-label="Reset sandbox"
                    onClick={() => void init()}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="refresh" size={14} />
                  </button>
                </Tooltip>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="More sync actions"
                      disabled={!!busy}
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <Icon name="more" size={15} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[13rem]">
                    <DropdownMenuItem onSelect={() => void pushFromA(true)}>
                      <Icon name="warning" size={14} className="text-[var(--warning-foreground)]" />
                      <span>Push with dropped response</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('device-a')}>
                      <Icon name="device" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Inspect Device A</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('hub')}>
                      <Icon name="database" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Inspect mock hub</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('device-b')}>
                      <Icon name="device" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Inspect Device B</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>

        {/* Thin progress line */}
        <div
          role="progressbar"
          aria-label="Synchronization progress"
          aria-valuemin={0}
          aria-valuemax={5}
          aria-valuenow={step}
          className="h-0.5 w-full overflow-hidden bg-[var(--border)]"
        >
          <div
            className="h-full origin-left bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-200"
            style={{ transform: `scaleX(${Math.max(0, progressPct / 100)})` }}
          />
        </div>

        {/* Integrated isometric SVG topology */}
        <div className="space-y-4 p-4 sm:p-5">
          <SyncTopologySvg
            ready={ready}
            onlineA={onlineA}
            pendingA={pendingA}
            countA={recordsA.length}
            hubCount={hubCount}
            hubSeq={hubSeq}
            countB={recordsB.length}
            checkpointB={checkpointB}
            phase={phase}
            onInspect={setInspected}
          />

          {/* Compact real-SDK status line */}
          <p
            role="status"
            className={cn(
              'text-xs leading-relaxed',
              error ? 'text-[var(--danger-foreground)]' : 'text-[var(--foreground-secondary)]',
            )}
          >
            {error ?? note}
          </p>

          {/* Contextual action bar */}
          {!ready ? (
            <div className="flex items-center">
              <Button
                size="sm"
                variant="primary"
                loading={busy === 'init'}
                loadingText="Initializing…"
                className="w-full sm:w-auto"
                onClick={() => void init()}
              >
                <Icon name="play" size={14} />
                Initialize replicas
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5">
              <Button
                size="sm"
                variant={onlineA ? 'secondary' : 'primary'}
                className="w-full sm:w-auto"
                onClick={toggleOfflineA}
              >
                <Icon name={onlineA ? 'networkOff' : 'network'} size={14} />
                {onlineA ? 'Go offline' : 'Reconnect'}
              </Button>
              <Button
                size="sm"
                variant={step === 2 ? 'primary' : 'secondary'}
                loading={busy === 'create'}
                loadingText="Creating…"
                disabled={!!busy}
                className="w-full sm:w-auto"
                onClick={() => void createOnA()}
              >
                Create record
              </Button>
              <Button
                size="sm"
                variant={step === 4 ? 'primary' : 'secondary'}
                loading={busy === 'push'}
                loadingText="Pushing…"
                disabled={!!busy}
                className="w-full sm:w-auto"
                onClick={() => void pushFromA(false)}
              >
                Push
              </Button>
              <Button
                size="sm"
                variant={step === 5 ? 'primary' : 'secondary'}
                loading={busy === 'pull'}
                loadingText="Pulling…"
                disabled={!!busy}
                className="w-full sm:w-auto"
                onClick={() => void pullIntoB()}
              >
                Pull changes
              </Button>
            </div>
          )}

          {snippet && (
            <CodeBlock
              language="ts"
              filename="sync.ts"
              code={snippet.code}
            />
          )}
        </div>
      </section>

      {/* Node inspection overlay: dialog on desktop, bottom drawer on mobile */}
      <SdkInspectorOverlay
        open={inspected !== null}
        onOpenChange={(open) => !open && setInspected(null)}
        title={
          inspected === 'device-a'
            ? 'Device A (device-a)'
            : inspected === 'device-b'
              ? 'Device B (device-b)'
              : 'Shared mock hub'
        }
        description="Isolated in-memory runtime state"
        dialogClassName="w-[min(40rem,calc(100%-2rem))] max-h-[85dvh]"
      >
        <div className="space-y-3">
          {inspected === 'device-a' && (
            <Tabs defaultValue="records">
              <TabsList variant="underline" aria-label="Device A state">
                <TabsTrigger value="records">Records ({recordsA.length})</TabsTrigger>
                <TabsTrigger value="outbox">Outbox ({outboxA.length})</TabsTrigger>
              </TabsList>
              <TabsContent value="records" className="pt-3">
                <CodeBlock
                  language="json"
                  compact
                  code={JSON.stringify(recordsA, null, 2)}
                />
              </TabsContent>
              <TabsContent value="outbox" className="pt-3">
                <CodeBlock
                  language="json"
                  compact
                  code={JSON.stringify(outboxA, null, 2)}
                />
              </TabsContent>
            </Tabs>
          )}
          {inspected === 'hub' && (
            <CodeBlock
              language="json"
              compact
              code={JSON.stringify(
                {
                  seq: hubRef.current.seq,
                  records: [...hubRef.current.records.values()],
                  receiptCount: hubRef.current.receipts.size,
                },
                null,
                2,
              )}
            />
          )}
          {inspected === 'device-b' && (
            <CodeBlock
              language="json"
              compact
              code={JSON.stringify(
                { checkpoint: checkpointB, records: recordsB },
                null,
                2,
              )}
            />
          )}
        </div>
      </SdkInspectorOverlay>

      {/* Documentation-first sections */}
      <DocsContent>
        <h2 id="local-writes">Local writes</h2>
        <p>
          Every mutation on a replica updates the local record and queues a pending operation with a
          stable <InlineCode>operationId</InlineCode>. On durable SQLite adapters, both writes
          commit inside a single atomic transaction so a crash can never leave saved data missing
          from the outbox.
        </p>

        <h2 id="push-sync">Push synchronization</h2>
        <p>
          Calling <InlineCode>client.push()</InlineCode> submits pending operations in batches. An
          operation leaves the queue only after the client receives and commits a matching server
          receipt.
        </p>

        <h2 id="pull-sync">Pull synchronization</h2>
        <p>
          Calling <InlineCode>client.pull()</InlineCode> fetches remote changes after the
          replica&apos;s last committed checkpoint cursor. Device B never reads Device A&apos;s
          storage directly — it applies changes strictly through the pull pipeline and advances its
          checkpoint atomically.
        </p>

        <h2 id="failure-recovery">Failure and recovery</h2>
        <p>
          Use <strong>Push with dropped response</strong> in the menu above to simulate a response
          lost after the hub commits. The operation stays queued locally; retrying with the same{' '}
          <InlineCode>operationId</InlineCode> recovers the existing receipt instead of creating a
          duplicate record. See <Link to="/sdk/recovery">Crash recovery</Link> and{' '}
          <Link to="/sdk/conflicts">Conflict resolution</Link>.
        </p>

        <h2 id="guarantees">Guarantees and limitations</h2>
      </DocsContent>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Operation</TableHead>
            <TableHead>Behavior</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="font-medium whitespace-nowrap">Offline write</TableCell>
            <TableCell className="whitespace-normal">
              Commits locally and queues a pending outbox entry immediately.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium whitespace-nowrap">Push &amp; retry</TableCell>
            <TableCell className="whitespace-normal">
              Stable <InlineCode>operationId</InlineCode> prevents duplicate effects under
              at-least-once delivery.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium whitespace-nowrap">Lost response</TableCell>
            <TableCell className="whitespace-normal">
              Remains pending (<InlineCode>outcome_unknown</InlineCode>) until receipt
              reconciliation.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium whitespace-nowrap">Pull checkpoint</TableCell>
            <TableCell className="whitespace-normal">
              Advances only after incoming records apply cleanly.
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
