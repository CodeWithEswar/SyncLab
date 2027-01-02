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
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  cn,
} from '@synclab/ui';
import { z } from 'zod';
import { DocsContent } from '../docs/mdx/DocsContent';
import { SdkInspectorOverlay } from './SdkInspectorOverlay';

const recoveryOrders = defineCollection({
  name: 'orders',
  schema: z.object({ id: z.string(), title: z.string(), amount: z.number().nonnegative() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

type RecoveryScenario = 'lost-response' | 'network-before-commit' | 'duplicate-submit';
type Stage = 'idle' | 'persisted' | 'interrupted' | 'reconciled';
type InspectTarget = 'client' | 'server' | 'operation' | null;

interface HubState {
  seq: number;
  log: { seq: number; operationId: string; record: StoredRecordEnvelope }[];
  receipts: Map<string, { fingerprint: string; outcome: TransportPushOutcome }>;
  dropNextResponse: boolean;
  failNextBeforeCommit: boolean;
}

interface RecoveryEvent {
  readonly id: number;
  readonly timestamp: string;
  readonly source: 'client' | 'hub';
  readonly message: string;
}

const MAX_EVENTS = 80;

function createHub(): HubState {
  return {
    seq: 0,
    log: [],
    receipts: new Map(),
    dropNextResponse: false,
    failNextBeforeCommit: false,
  };
}

function useIsCompact(): boolean {
  const [compact, setCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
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

function makeRecoveryTransport(
  hub: HubState,
  onLog: (source: RecoveryEvent['source'], message: string) => void,
): SdkTransportAdapter {
  return {
    adapterId: 'recovery-lab-hub',
    protocolVersion: 'sync/v1',
    async push(ops) {
      if (hub.failNextBeforeCommit) {
        hub.failNextBeforeCommit = false;
        onLog('hub', 'Network failed before server transaction began (0 effects).');
        throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      }
      const outcomes: TransportPushOutcome[] = [];
      for (const op of ops) {
        const existing = hub.receipts.get(op.operationId);
        if (existing) {
          if (existing.fingerprint !== op.fingerprint) {
            onLog('hub', `Rejected ${op.operationId.slice(0, 8)}…: payload fingerprint mismatch.`);
            outcomes.push({
              operationId: op.operationId,
              status: 'rejected',
              reason: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            });
            continue;
          }
          onLog('hub', `Duplicate ${op.operationId.slice(0, 8)}… recognized; returning existing receipt.`);
          outcomes.push(existing.outcome);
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
        hub.log.push({ seq: hub.seq, operationId: op.operationId, record: stored });
        const ack: TransportPushOutcome = {
          operationId: op.operationId,
          status: 'acknowledged',
          authoritativeRevision: op.nextRevision,
        };
        hub.receipts.set(op.operationId, { fingerprint: op.fingerprint, outcome: ack });
        onLog('hub', `Committed ${op.recordId} v${op.nextRevision} + receipt (seq ${hub.seq}).`);
        outcomes.push(ack);
      }

      if (hub.dropNextResponse) {
        hub.dropNextResponse = false;
        onLog('hub', 'HTTP response dropped after authoritative commit.');
        throw new Error('Simulated lost HTTP response after server commit.');
      }

      return outcomes;
    },
    async pull(cursor) {
      const since = cursor ? Number(cursor) : 0;
      return {
        changes: hub.log.filter((e) => e.seq > since).map((e) => e.record),
        nextCursor: String(hub.seq),
        hasMore: false,
      };
    },
    async lookupReceipt(operationId) {
      const entry = hub.receipts.get(operationId);
      if (!entry) {
        onLog('hub', `Receipt lookup miss for ${operationId.slice(0, 8)}… — safe to retry.`);
        return null;
      }
      onLog('hub', `Receipt lookup hit for ${operationId.slice(0, 8)}… (0 duplicate effects).`);
      return entry.outcome;
    },
  };
}

const STEP_SNIPPETS: Record<Stage, string> = {
  idle: `const client = createSyncClient({
  workspaceId: 'ws-recovery',
  projectId: 'proj-recovery',
  replicaId: 'device-a',
  collections: [orders],
  storage,
  transport,
});
await client.initialize();
await client.start();`,
  persisted: `// Record + outbox operation commit atomically with a stable operationId
await client.collection('orders').create({
  id: 'order-1',
  title: 'Purchase Order #101',
  amount: 240,
});
const [op] = await client.getPendingOperations();`,
  interrupted: `// Push failed after dispatch — client retains the original operationId
// Status is now "outcome_unknown"; do NOT create a new mutation!
const [op] = await client.getPendingOperations();`,
  reconciled: `// Re-running push() checks transport.lookupReceipt(op.operationId) first
const summary = await client.push();
// summary.acknowledgedCount === 1 · serverEffects === 1`,
};

const COMPLETE_EXAMPLE = `import { createSyncClient, defineCollection, toSdkError } from '@synclab/sdk';
import { createInMemoryStorageAdapter } from '@synclab/sdk/testing';
import { z } from 'zod';

const orders = defineCollection({
  name: 'orders',
  schema: z.object({ id: z.string(), title: z.string(), amount: z.number().nonnegative() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

const client = createSyncClient({
  workspaceId: 'ws-demo',
  projectId: 'proj-demo',
  replicaId: 'device-a',
  collections: [orders],
  storage: createInMemoryStorageAdapter(), // Replace with createSqliteClient for durable storage
  transport, // Implements push(), pull(), and optional lookupReceipt()
});

await client.initialize();
await client.start();

try {
  await client.collection('orders').create({ id: 'order-1', title: 'Order #101', amount: 240 });

  try {
    await client.push();
  } catch (err) {
    const sdkErr = toSdkError(err);
    // Keep the original outbox entry intact (status: outcome_unknown).
    console.log('Interrupted:', sdkErr.code);
  }

  // Later retry reuses the original operationId and checks lookupReceipt() first.
  const recovered = await client.push();
  console.log('Acknowledged:', recovered.acknowledgedCount);
} finally {
  await client.dispose();
}`;

function RecoveryTopologySvg({
  stage,
  serverEffects,
  receiptCount,
  opStatus,
  scenario,
  onInspect,
}: {
  readonly stage: Stage;
  readonly serverEffects: number;
  readonly receiptCount: number;
  readonly opStatus: string;
  readonly scenario: RecoveryScenario;
  readonly onInspect: (target: InspectTarget) => void;
}) {
  const uid = useId();
  const compact = useIsCompact();

  const onKey = (target: InspectTarget) => (e: React.KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onInspect(target);
    }
  };

  const isFaulted = stage === 'interrupted';
  const isOk = stage === 'reconciled';
  const linkColor = isFaulted
    ? 'var(--warning-border)'
    : isOk
      ? 'var(--success-foreground)'
      : 'var(--border-strong)';
  const serverStroke = isOk
    ? 'var(--success-foreground)'
    : serverEffects > 0 && isFaulted
      ? 'var(--warning-border)'
      : 'var(--border-strong)';
  const networkLabel = isFaulted
    ? scenario === 'network-before-commit'
      ? 'failed before commit'
      : 'response lost'
    : isOk
      ? 'receipt acked'
      : stage === 'persisted'
        ? 'ready to push'
        : 'idle';

  if (compact) {
    return (
      <figure className="m-0">
        <svg
          role="group"
          aria-labelledby={`${uid}-t ${uid}-d`}
          viewBox="0 0 280 264"
          className="mx-auto h-auto w-full max-w-[280px] select-none"
        >
          <title id={`${uid}-t`}>Crash recovery client to server topology</title>
          <desc id={`${uid}-d`}>
            Client outbox ({opStatus}) communicates over the network ({networkLabel}) with the
            authoritative server ({serverEffects} effect(s), {receiptCount} receipt(s)).
          </desc>

          <line
            x1="140"
            y1="78"
            x2="140"
            y2="148"
            stroke={linkColor}
            strokeWidth={isFaulted || isOk ? 2 : 1.4}
            strokeDasharray={isFaulted ? '5 4' : undefined}
          />
          <rect x="64" y="102" width="152" height="22" rx="11" fill="var(--card)" stroke={linkColor} strokeWidth="1" />
          <text
            x="140"
            y="117"
            textAnchor="middle"
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill={isFaulted ? 'var(--warning-foreground)' : isOk ? 'var(--success-foreground)' : 'var(--foreground-muted)'}
          >
            {networkLabel}
          </text>

          {/* Client + Outbox */}
          <g role="button" tabIndex={0} aria-label="Inspect client outbox" onClick={() => onInspect('client')} onKeyDown={onKey('client')} className="cursor-pointer focus:outline-none">
            <rect x="30" y="12" width="220" height="66" rx="14" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
            <text x="140" y="36" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--foreground)">
              Client &amp; outbox
            </text>
            <text x="140" y="56" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill={isFaulted ? 'var(--warning-foreground)' : isOk ? 'var(--success-foreground)' : 'var(--foreground-secondary)'}>
              {opStatus}
            </text>
          </g>

          {/* Server + Receipts */}
          <g role="button" tabIndex={0} aria-label="Inspect authoritative server" onClick={() => onInspect('server')} onKeyDown={onKey('server')} className="cursor-pointer focus:outline-none">
            <rect x="30" y="148" width="220" height="78" rx="16" fill="var(--card)" stroke={serverStroke} strokeWidth="1.3" />
            <text x="140" y="172" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--foreground)">
              Authoritative server
            </text>
            <text x="140" y="196" textAnchor="middle" fontSize="16" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--foreground)">
              {serverEffects} {serverEffects === 1 ? 'effect' : 'effects'}
            </text>
            <text x="140" y="213" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
              {receiptCount} {receiptCount === 1 ? 'receipt' : 'receipts'} stored
            </text>
          </g>

          <text x="140" y="248" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            select client or server to inspect
          </text>
        </svg>
      </figure>
    );
  }

  return (
    <figure className="m-0">
      <svg
        role="group"
        aria-labelledby={`${uid}-t ${uid}-d`}
        viewBox="0 0 680 176"
        className="h-auto w-full select-none"
      >
        <title id={`${uid}-t`}>Crash recovery client to server topology</title>
        <desc id={`${uid}-d`}>
          Client outbox ({opStatus}) communicates over the network ({networkLabel}) with the
          authoritative server ({serverEffects} effect(s), {receiptCount} receipt(s)).
        </desc>

        {/* Connection lines */}
        <line
          x1="196"
          y1="88"
          x2="472"
          y2="88"
          stroke={linkColor}
          strokeWidth={isFaulted || isOk ? 2.2 : 1.5}
          strokeDasharray={isFaulted ? '6 5' : undefined}
        />

        {/* Animated pulse when ready or reconciled */}
        {isOk && (
          <circle r="4" fill="var(--success-foreground)">
            <animateMotion dur="1.1s" repeatCount="1" path="M472,88 L196,88" />
          </circle>
        )}

        {/* Network status pill */}
        <rect x="262" y="75" width="146" height="26" rx="13" fill="var(--card)" stroke={linkColor} strokeWidth="1" />
        <text
          x="335"
          y="92"
          textAnchor="middle"
          fontSize="10.5"
          fontFamily="var(--font-mono)"
          fill={isFaulted ? 'var(--warning-foreground)' : isOk ? 'var(--success-foreground)' : 'var(--foreground-muted)'}
        >
          {networkLabel}
        </text>

        {/* Client isometric box + outbox */}
        <g role="button" tabIndex={0} aria-label="Inspect client outbox" onClick={() => onInspect('client')} onKeyDown={onKey('client')} className="cursor-pointer focus:outline-none">
          <polygon points="108,24 194,52 108,80 22,52" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <polygon points="22,52 108,80 108,142 22,114" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <polygon points="108,80 194,52 194,114 108,142" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.2" />
          <text x="108" y="56" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Client + outbox
          </text>
          <text x="108" y="106" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill={isFaulted ? 'var(--warning-foreground)' : isOk ? 'var(--success-foreground)' : 'var(--foreground-secondary)'}>
            {opStatus}
          </text>
          <text x="108" y="122" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            stable op ID
          </text>
        </g>

        {/* Authoritative server + receipt cylinder */}
        <g role="button" tabIndex={0} aria-label="Inspect authoritative server" onClick={() => onInspect('server')} onKeyDown={onKey('server')} className="cursor-pointer focus:outline-none">
          <ellipse cx="554" cy="52" rx="82" ry="20" fill="var(--sidebar)" stroke={serverStroke} strokeWidth="1.3" />
          <path d="M472,52 v76 a82,20 0 0 0 164,0 v-76" fill="var(--card)" stroke={serverStroke} strokeWidth="1.3" />
          <ellipse cx="554" cy="52" rx="82" ry="20" fill="var(--sidebar)" stroke={serverStroke} strokeWidth="1.3" />
          <text x="554" y="56" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Authoritative server
          </text>
          <text x="554" y="102" textAnchor="middle" fontSize="18" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--foreground)">
            {serverEffects} {serverEffects === 1 ? 'effect' : 'effects'}
          </text>
          <text x="554" y="122" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            {receiptCount} {receiptCount === 1 ? 'receipt' : 'receipts'} stored
          </text>
        </g>
      </svg>
    </figure>
  );
}

/**
 * Interactive Crash Recovery documentation & playground powered by `@synclab/sdk`
 * stable `operationId`, `outcome_unknown` retention, and `transport.lookupReceipt()`.
 */
export function CrashRecoveryLab() {
  const hubRef = useRef<HubState>(createHub());
  const clientRef = useRef<SyncClient<readonly [typeof recoveryOrders]> | null>(null);
  const eventSeqRef = useRef(0);
  const infoTimerRef = useRef<number | null>(null);
  const infoPinnedRef = useRef(false);
  const unsubsRef = useRef<(() => void)[]>([]);

  const [scenario, setScenario] = useState<RecoveryScenario>('lost-response');
  const [stage, setStage] = useState<Stage>('idle');
  const [op, setOp] = useState<PendingOperationRecord | null>(null);
  const [serverEffects, setServerEffects] = useState(0);
  const [receiptCount, setReceiptCount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState(
    'Create a local order with a stable operationId to start the recovery sequence.',
  );
  const [error, setError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [inspected, setInspected] = useState<InspectTarget>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [events, setEvents] = useState<readonly RecoveryEvent[]>([]);

  const pushLog = (source: RecoveryEvent['source'], msg: string) => {
    eventSeqRef.current += 1;
    setEvents((prev) => [
      ...prev.slice(-(MAX_EVENTS - 1)),
      {
        id: eventSeqRef.current,
        timestamp: new Date().toISOString().slice(11, 23),
        source,
        message: msg,
      },
    ]);
  };

  const cleanup = async () => {
    for (const off of unsubsRef.current) off();
    unsubsRef.current = [];
    const prev = clientRef.current;
    clientRef.current = null;
    await prev?.dispose().catch(() => undefined);
  };

  useEffect(() => {
    return () => {
      if (infoTimerRef.current !== null) window.clearTimeout(infoTimerRef.current);
      void cleanup();
    };
  }, []);

  const refreshState = async (client: SyncClient<readonly [typeof recoveryOrders]>) => {
    const ops = await client.getPendingOperations();
    setOp(ops[0] ?? null);
    setServerEffects(hubRef.current.log.length);
    setReceiptCount(hubRef.current.receipts.size);
  };

  const createAndArm = async (nextScenario: RecoveryScenario = scenario) => {
    setBusy('create');
    setError(null);
    setEvents([]);
    setScenario(nextScenario);
    try {
      await cleanup();
      hubRef.current = createHub();
      if (nextScenario === 'lost-response') hubRef.current.dropNextResponse = true;
      if (nextScenario === 'network-before-commit') hubRef.current.failNextBeforeCommit = true;

      const c = createSyncClient({
        workspaceId: 'ws-recovery',
        projectId: 'proj-recovery',
        replicaId: 'device-a',
        collections: [recoveryOrders],
        storage: createInMemoryStorageAdapter(),
        transport: makeRecoveryTransport(hubRef.current, pushLog),
      });

      unsubsRef.current.push(
        c.subscribe('operation', (ev) =>
          pushLog('client', `${ev.operationId.slice(0, 8)}… -> ${ev.status}`),
        ),
        c.subscribe('error', (ev) => pushLog('client', `${ev.code}: ${ev.message}`)),
      );

      await c.initialize();
      await c.start();
      await c.collection('orders').create({
        id: 'order-1',
        title: 'Purchase Order #101',
        amount: 240,
      });
      clientRef.current = c;
      await refreshState(c);
      setStage('persisted');
      setMessage(
        nextScenario === 'lost-response'
          ? 'Operation saved locally. Next push will commit on the server and drop the response.'
          : nextScenario === 'network-before-commit'
            ? 'Operation saved locally. Next push will fail before the server commits anything.'
            : 'Operation saved locally. Pushing twice with the same operationId proves idempotency.',
      );
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const executeInitialPush = async () => {
    const c = clientRef.current;
    if (!c) return;
    setBusy('push');
    setError(null);
    try {
      const summary = await c.push();
      await refreshState(c);
      if (scenario === 'duplicate-submit') {
        // Immediately replay the identical envelope to the authoritative hub directly
        const ops = await c.getPendingOperations();
        const original = ops[0];
        if (original) {
          const transport = makeRecoveryTransport(hubRef.current, pushLog);
          await transport.push([original], {
            scope: {
              workspaceId: 'ws-recovery',
              projectId: 'proj-recovery',
              replicaId: 'device-a',
              accountId: null,
            },
            accessToken: null,
          });
          setServerEffects(hubRef.current.log.length);
          setReceiptCount(hubRef.current.receipts.size);
        }
        setStage('reconciled');
        setMessage(
          `Acknowledged (${summary.acknowledgedCount}). Replaying the same operationId returned the existing receipt with 1 authoritative effect.`,
        );
      } else {
        setStage('reconciled');
        setMessage(`Acknowledged (${summary.acknowledgedCount}). Server has ${hubRef.current.log.length} effect(s).`);
      }
    } catch (err) {
      await refreshState(c);
      setStage('interrupted');
      const code = toSdkError(err).code;
      setMessage(
        scenario === 'lost-response'
          ? `${code} — Response lost! Server already applied 1 authoritative write while the client kept the op as outcome_unknown without changing its ID.`
          : `${code} — Failed before server commit (0 effects). Retry reuses the original operationId safely.`,
      );
    } finally {
      setBusy(null);
    }
  };

  const recover = async () => {
    const c = clientRef.current;
    if (!c) return;
    setBusy('recover');
    setError(null);
    try {
      const summary = await c.push();
      await refreshState(c);
      setStage('reconciled');
      setMessage(
        `Recovered! acknowledgedCount = ${summary.acknowledgedCount}. Authoritative server still has exactly ${hubRef.current.log.length} effect (0 duplicates).`,
      );
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const timelineSteps = [
    { label: 'Local operation persisted', done: stage !== 'idle', active: stage === 'persisted' },
    {
      label:
        scenario === 'network-before-commit'
          ? 'Push failed before commit'
          : 'Server committed · receipt stored',
      done:
        stage === 'reconciled' ||
        (stage === 'interrupted' && scenario === 'lost-response'),
      active: stage === 'interrupted',
    },
    {
      label:
        scenario === 'lost-response'
          ? 'Original op recovered via receipt lookup'
          : 'Original operation retried safely',
      done: stage === 'reconciled',
      active: false,
    },
    { label: 'Local ACK committed', done: stage === 'reconciled', active: false },
  ];

  const stepIndex = stage === 'idle' ? 0 : stage === 'persisted' ? 1 : stage === 'interrupted' ? 2 : 3;
  const progressPct = Math.round((stepIndex / 3) * 100);

  return (
    <div className="space-y-8">
      <DocsContent>
        <p>
          An operation may succeed on the server even when the client never receives its response.
          SyncLab uses stable operation identities, persisted outbox state, and idempotent receipt
          lookup to recover safely without applying the same authoritative mutation twice.
        </p>
      </DocsContent>

      {/* Interactive Recovery Playground */}
      <section
        id="recovery-lab"
        className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]"
      >
        {/* Single compact header row */}
        <div className="flex h-11 flex-nowrap items-center justify-between gap-2 px-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
              <span className="sm:hidden">Recovery</span>
              <span className="hidden sm:inline">Recovering a lost response</span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
              Step {stepIndex + 1} of 4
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
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={15} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" sideOffset={6} className="w-64 p-3">
                <div className="space-y-1 text-xs leading-relaxed">
                  <p className="font-semibold text-[var(--foreground)]">Memory sandbox</p>
                  <p className="text-[var(--foreground-muted)]">
                    Runs a real <InlineCode>createSyncClient</InlineCode> with non-durable memory
                    storage and an isolated mock hub to demonstrate idempotent receipt lookup.
                  </p>
                </div>
              </PopoverContent>
            </Popover>

            {stage !== 'idle' && (
              <>
                <Tooltip content="Reset sandbox">
                  <button
                    type="button"
                    aria-label="Reset sandbox"
                    onClick={() => void createAndArm(scenario)}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="refresh" size={14} />
                  </button>
                </Tooltip>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="More recovery actions"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      <Icon name="more" size={15} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[13rem]">
                    <DropdownMenuItem onSelect={() => setInspected('operation')}>
                      <span>Inspect operation</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('client')}>
                      <span>Inspect client outbox</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('server')}>
                      <span>Inspect server receipts</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Recovery progress"
          aria-valuemin={0}
          aria-valuemax={3}
          aria-valuenow={stepIndex}
          className="h-0.5 w-full overflow-hidden bg-[var(--border)]"
        >
          <div
            className="h-full origin-left bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-200"
            style={{ transform: `scaleX(${Math.max(0, progressPct / 100)})` }}
          />
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-full sm:w-64">
              <Select
                aria-label="Recovery scenario"
                value={scenario}
                onValueChange={(v) => {
                  const next: RecoveryScenario =
                    v === 'network-before-commit' || v === 'duplicate-submit'
                      ? v
                      : 'lost-response';
                  if (stage === 'idle') setScenario(next);
                  else void createAndArm(next);
                }}
                className="h-8 text-xs"
                options={[
                  { value: 'lost-response', label: 'Lost response after commit' },
                  { value: 'network-before-commit', label: 'Failure before server commit' },
                  { value: 'duplicate-submit', label: 'Duplicate operation submission' },
                ]}
              />
            </div>
            {op && (
              <button
                type="button"
                onClick={() => setInspected('operation')}
                className="cursor-pointer font-mono text-[11px] text-[var(--foreground-muted)] underline-offset-4 hover:text-[var(--foreground)] hover:underline"
              >
                op: {op.operationId.slice(0, 8)}…
              </button>
            )}
          </div>

          <RecoveryTopologySvg
            stage={stage}
            serverEffects={serverEffects}
            receiptCount={receiptCount}
            opStatus={op?.status ?? 'idle'}
            scenario={scenario}
            onInspect={setInspected}
          />

          <dl className="sdk-metrics">
            <div>
              <dt>Client op status</dt>
              <dd className="!text-sm sm:!text-base">{op?.status ?? 'idle'}</dd>
            </div>
            <div>
              <dt>Server effects</dt>
              <dd>{serverEffects}</dd>
            </div>
            <div>
              <dt>Attempts</dt>
              <dd>{op?.attempts ?? 0}</dd>
            </div>
          </dl>

          {/* Compact execution timeline */}
          <ol className="space-y-1.5 border-t border-[var(--border)] pt-3 text-xs">
            {timelineSteps.map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    item.done
                      ? 'bg-[var(--success-foreground)]'
                      : item.active
                        ? 'bg-[var(--warning-foreground)]'
                        : 'bg-[var(--border-strong)]',
                  )}
                />
                <span
                  className={cn(
                    item.done
                      ? 'text-[var(--foreground)]'
                      : item.active
                        ? 'font-medium text-[var(--warning-foreground)]'
                        : 'text-[var(--foreground-muted)]',
                  )}
                >
                  {item.label}
                </span>
              </li>
            ))}
          </ol>

          <p
            role="status"
            className={cn(
              'text-xs leading-relaxed',
              error
                ? 'text-[var(--danger-foreground)]'
                : stage === 'reconciled'
                  ? 'text-[var(--success-foreground)]'
                  : 'text-[var(--foreground-secondary)]',
            )}
          >
            {error ?? message}
          </p>

          {/* Single contextual primary action */}
          <div className="flex flex-wrap items-center gap-2">
            {stage === 'idle' && (
              <Button
                size="sm"
                variant="primary"
                className="w-full sm:w-auto"
                loading={busy === 'create'}
                loadingText="Creating…"
                onClick={() => void createAndArm(scenario)}
              >
                Create order &amp; arm fault
              </Button>
            )}
            {stage === 'persisted' && (
              <Button
                size="sm"
                variant="primary"
                className="w-full sm:w-auto"
                loading={busy === 'push'}
                loadingText="Pushing…"
                onClick={() => void executeInitialPush()}
              >
                {scenario === 'lost-response'
                  ? 'Push & drop response'
                  : scenario === 'network-before-commit'
                    ? 'Push & fail before commit'
                    : 'Push twice with same ID'}
              </Button>
            )}
            {stage === 'interrupted' && (
              <Button
                size="sm"
                variant="primary"
                className="w-full sm:w-auto"
                loading={busy === 'recover'}
                loadingText="Reconciling…"
                onClick={() => void recover()}
              >
                {scenario === 'lost-response'
                  ? 'Recover via receipt lookup'
                  : 'Retry original operation'}
              </Button>
            )}
            {stage === 'reconciled' && (
              <span className="font-mono text-xs font-semibold text-[var(--success-foreground)]">
                1 authoritative effect · 0 duplicates
              </span>
            )}
          </div>

          <CodeBlock
            language="ts"
            filename="recovery.ts"
            code={STEP_SNIPPETS[stage]}
          />
        </div>
      </section>

      {/* Collapsible execution console */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={consoleOpen}
            onClick={() => setConsoleOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]"
          >
            <Icon name={consoleOpen ? 'chevronDown' : 'arrowRight'} size={14} />
            Execution console ({events.length})
          </button>
          {consoleOpen && (
            <Tooltip content="Clear events">
              <Button
                size="sm"
                variant="ghost"
                aria-label="Clear events"
                disabled={!events.length}
                onClick={() => setEvents([])}
              >
                <Icon name="refresh" size={14} />
              </Button>
            </Tooltip>
          )}
        </div>
        {consoleOpen && (
          <div role="log" aria-label="Recovery execution events" className="sdk-output scrollbar-premium">
            {events.length
              ? events.map((ev) => (
                  <div key={ev.id} className="whitespace-pre-wrap break-words">
                    <span className="text-[var(--code-line-number)]">{ev.timestamp}</span>{' '}
                    <span className="font-semibold">[{ev.source}]</span> {ev.message}
                  </div>
                ))
              : 'No events recorded yet.'}
          </div>
        )}
      </section>

      {/* Responsive node inspector */}
      <SdkInspectorOverlay
        open={inspected !== null}
        onOpenChange={(open) => !open && setInspected(null)}
        title={
          inspected === 'operation'
            ? 'Operation envelope'
            : inspected === 'server'
              ? 'Authoritative server receipts'
              : 'Client outbox state'
        }
        description="Runtime state captured from the isolated sandbox"
        dialogClassName="w-[min(40rem,calc(100%-2rem))] max-h-[85dvh]"
      >
        <CodeBlock
          language="json"
          code={JSON.stringify(
            inspected === 'operation'
              ? op ?? { status: 'not created yet' }
              : inspected === 'server'
                ? {
                    seq: hubRef.current.seq,
                    effectCount: hubRef.current.log.length,
                    receipts: [...hubRef.current.receipts.entries()].map(([id, v]) => ({
                      operationId: id,
                      status: v.outcome.status,
                      authoritativeRevision: v.outcome.authoritativeRevision,
                    })),
                  }
                : { status: op?.status ?? 'idle', attempts: op?.attempts ?? 0, operationId: op?.operationId ?? null },
            null,
            2,
          )}
        />
      </SdkInspectorOverlay>

      {/* Documentation-first guide sections */}
      <DocsContent>
        <h2 id="why-identity">Why operation identity matters</h2>
        <p>
          SyncLab generates a stable <InlineCode>operationId</InlineCode> and payload{' '}
          <InlineCode>fingerprint</InlineCode> once when the local mutation commits to the outbox.
          Ordinary retries never mint a new identifier. If a duplicate arrives carrying a different
          payload fingerprint under the same ID, the server rejects it instead of silently
          overwriting data.
        </p>

        <h2 id="lifecycle">Recovery execution lifecycle</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Failure scenario</TableHead>
              <TableHead>Client state</TableHead>
              <TableHead>Expected recovery behavior</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Crash before local commit</TableCell>
              <TableCell>No entry</TableCell>
              <TableCell>Atomic transaction rolls back cleanly.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Network fails before server commit</TableCell>
              <TableCell><InlineCode>outcome_unknown</InlineCode></TableCell>
              <TableCell>Receipt lookup misses; original <InlineCode>operationId</InlineCode> is pushed again.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Server commits, response lost</TableCell>
              <TableCell><InlineCode>outcome_unknown</InlineCode></TableCell>
              <TableCell>Receipt lookup returns existing ACK with zero duplicate effects.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Duplicate submission</TableCell>
              <TableCell><InlineCode>acknowledged</InlineCode></TableCell>
              <TableCell>Same ID returns stored receipt; different payload is rejected.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Physical device loss</TableCell>
              <TableCell>Lost locally</TableCell>
              <TableCell>Unsynchronized local writes may be unrecoverable.</TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <h2 id="durable-sqlite">Durable recovery with SQLite</h2>
        <p>
          This page uses an isolated in-memory adapter for safe interactive experimentation. For
          durable persistence across reloads or restarts, use <InlineCode>createSqliteClient</InlineCode>{' '}
          with a supported SQLite adapter (Node.js <InlineCode>node:sqlite</InlineCode> or Chromium
          OPFS worker). On initialization, <InlineCode>PersistentQueueEngine.recoverStaleClaims()</InlineCode>{' '}
          recovers interrupted in-flight entries and transitions <InlineCode>outcome_unknown</InlineCode>{' '}
          operations safely on the next push.
        </p>

        <h2 id="example">TypeScript implementation</h2>
        <CodeBlock language="ts" filename="recovery-example.ts" code={COMPLETE_EXAMPLE} />

        <h2 id="guarantees">Guarantees and limitations</h2>
        <p>
          <strong>At-least-once delivery with idempotency:</strong> SyncLab does not claim
          exactly-once network delivery. Requests may traverse the network more than once while
          server-side receipts prevent duplicate authoritative effects within the verified
          idempotency and receipt-retention contract.
        </p>
        <p>
          <strong>Limits:</strong> Memory sandboxes lose state on page reload. Browser OPFS storage
          is subject to quota and eviction policies. Closed tabs cannot execute JavaScript
          continuously. See <Link to="/sdk/playground">Client lifecycle</Link>,{' '}
          <Link to="/sdk/offline-sync">Offline synchronization</Link>,{' '}
          <Link to="/sdk/conflicts">Conflict resolution</Link>, and{' '}
          <Link to="/sdk/errors">Error handling</Link>.
        </p>
      </DocsContent>
    </div>
  );
}
