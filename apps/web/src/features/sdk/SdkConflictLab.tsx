import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { computeThreeWayDiff } from '@synclab/algorithms';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type SdkConflictRecord,
  type SdkTransportAdapter,
  type StoredRecordEnvelope,
  type SyncClient,
  type TransportPushOutcome,
} from '@synclab/sdk';
import { createInMemoryStorageAdapter } from '@synclab/sdk/testing';
import {
  Button,
  Checkbox,
  CodeBlock,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  InlineCode,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  RadioGroupItem,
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
  Textarea,
  Tooltip,
  cn,
} from '@synclab/ui';
import { z } from 'zod';
import { DocsContent } from '../docs/mdx/DocsContent';
import { SdkInspectorOverlay } from './SdkInspectorOverlay';

const conflictTaskSchema = z.object({
  id: z.string(),
  title: z.string().trim().min(1, 'Title is required.').max(120, 'Title must be 120 chars or fewer.'),
  description: z.string().max(400, 'Description must be 400 chars or fewer.'),
  completed: z.boolean(),
});

const conflictTasks = defineCollection({
  name: 'tasks',
  schema: conflictTaskSchema,
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

interface TaskFields {
  title: string;
  description: string;
  completed: boolean;
}

interface HubState {
  seq: number;
  records: Map<string, StoredRecordEnvelope>;
  log: { seq: number; record: StoredRecordEnvelope }[];
  receipts: Map<string, TransportPushOutcome>;
  dropNextResponse: boolean;
}

interface LogEvent {
  readonly id: number;
  readonly timestamp: string;
  readonly replica: 'device-a' | 'device-b' | 'hub';
  readonly category: 'operation' | 'conflict' | 'change' | 'error' | 'status';
  readonly message: string;
}

type InspectTarget = 'base' | 'device-a' | 'device-b' | 'hub' | 'conflict' | null;
type Strategy = 'local' | 'remote' | 'manual';
type Scenario = 'same-field' | 'independent-fields';

const MAX_EVENTS = 80;
const RECORD_ID = 'task-1';

const BASE_FIELDS: TaskFields = {
  title: 'Ship offline mode',
  description: 'Finalize storage adapter checks before release.',
  completed: false,
};

function createHub(): HubState {
  return {
    seq: 0,
    records: new Map(),
    log: [],
    receipts: new Map(),
    dropNextResponse: false,
  };
}

function formatFieldValue(value: unknown, present: boolean): string {
  if (!present) return '(missing)';
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return value === '' ? '"" (empty)' : value;
  return JSON.stringify(value);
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

function makeCasTransport(
  hub: HubState,
  onlineRef: { current: boolean },
  onHubLog: (message: string, category?: LogEvent['category']) => void,
): SdkTransportAdapter {
  return {
    adapterId: 'conflict-lab-cas-hub',
    protocolVersion: 'sync/v1',
    async push(ops) {
      if (!onlineRef.current) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      const outcomes: TransportPushOutcome[] = [];

      for (const op of ops) {
        const existingReceipt = hub.receipts.get(op.operationId);
        if (existingReceipt) {
          onHubLog(`Idempotent receipt returned for ${op.operationId}.`, 'operation');
          outcomes.push(existingReceipt);
          continue;
        }

        const current = hub.records.get(op.recordId);
        const currentRev = current?.revision ?? 0;

        if (op.baseRevision !== currentRev && current) {
          const conflict: SdkConflictRecord = {
            conflictId: `cf_${op.operationId}`,
            collection: op.collection,
            recordId: op.recordId,
            localRevision: op.nextRevision,
            remoteRevision: currentRev,
            localPayload: op.payload,
            remotePayload: current.data,
            status: 'open',
            detectedAt: new Date().toISOString(),
          };
          const outcome: TransportPushOutcome = {
            operationId: op.operationId,
            status: 'conflicted',
            authoritativeRevision: currentRev,
            conflict,
          };
          hub.receipts.set(op.operationId, outcome);
          onHubLog(
            `CAS conflict on ${op.recordId}: base v${op.baseRevision} < server v${currentRev}.`,
            'conflict',
          );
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
          authoritativeRevision: stored.revision,
        };
        hub.receipts.set(op.operationId, ack);
        onHubLog(`Committed ${op.recordId} v${stored.revision} (seq ${hub.seq}).`, 'operation');
        outcomes.push(ack);
      }

      if (hub.dropNextResponse) {
        hub.dropNextResponse = false;
        onHubLog('Simulated dropped HTTP response after server commit.', 'error');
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
      const found = hub.receipts.get(operationId) ?? null;
      if (found) onHubLog(`Receipt lookup hit for ${operationId}.`, 'operation');
      return found;
    },
  };
}

const STEP_CODE: Record<number, string> = {
  0: `const deviceA = createSyncClient({ replicaId: 'device-a', collections: [tasks], storage, transport });
const deviceB = createSyncClient({ replicaId: 'device-b', collections: [tasks], storage, transport });
await Promise.all([deviceA.initialize(), deviceB.initialize()]);
await Promise.all([deviceA.start(), deviceB.start()]);`,
  1: `await deviceA.collection('tasks').create({ id: 'task-1', ...baseFields });
await deviceA.push();
await deviceB.pull();`,
  2: `// Both replicas mutate from base revision 1 before pulling each other's edit
await deviceA.collection('tasks').update('task-1', editA);
await deviceB.collection('tasks').update('task-1', editB);`,
  3: `// Device B commits v2 first; Device A's stale baseRevision (1) triggers a real conflict
await deviceB.push();
const summary = await deviceA.push();
// summary.conflictedCount === 1`,
  4: `const [conflict] = await deviceA.conflicts.list();
const resolved = await deviceA.conflicts.resolve({
  conflictId: conflict.conflictId,
  resolvedData,
});`,
  5: `// Resolution was queued in the outbox — push it to the authoritative hub
const pushed = await deviceA.push();
// pushed.acknowledgedCount === 1`,
  6: `// Propagate the accepted revision to Device B
const pulled = await deviceB.pull();
// pulled.pulledCount === 1`,
  7: `const [mA, mB] = await Promise.all([
  deviceA.consistency.createManifest('tasks'),
  deviceB.consistency.createManifest('tasks'),
]);
// mA.digestHex === mB.digestHex`,
};

const COMPLETE_EXAMPLE = `import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter } from '@synclab/sdk/testing';
import { z } from 'zod';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({
    id: z.string(),
    title: z.string().min(1),
    description: z.string(),
    completed: z.boolean(),
  }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

const client = createSyncClient({
  workspaceId: 'ws-demo',
  projectId: 'proj-demo',
  replicaId: 'device-a',
  collections: [tasks],
  storage: createInMemoryStorageAdapter(),
  transport, // Your server-authoritative SdkTransportAdapter
});

const offConflict = client.subscribe('conflict', (conflict) => {
  console.log('Conflict detected:', conflict.conflictId, conflict.recordId);
});

await client.initialize();
await client.start();

try {
  const summary = await client.sync();
  if (summary.conflictedCount > 0) {
    const open = (await client.conflicts.list()).filter((c) => c.status === 'open');
    for (const conflict of open) {
      const merged = {
        title: String(conflict.localPayload?.['title'] ?? ''),
        description: String(conflict.remotePayload?.['description'] ?? ''),
        completed: Boolean(conflict.remotePayload?.['completed'] ?? false),
      };
      await client.conflicts.resolve({
        conflictId: conflict.conflictId,
        resolvedData: merged,
      });
    }
    await client.push();
  }
} finally {
  offConflict();
  await client.dispose();
}`;

function ConflictBranchSvg({
  step,
  baseRev,
  revA,
  revB,
  hubRev,
  hasConflict,
  converged,
  onInspect,
}: {
  readonly step: number;
  readonly baseRev: number | null;
  readonly revA: number | null;
  readonly revB: number | null;
  readonly hubRev: number | null;
  readonly hasConflict: boolean;
  readonly converged: boolean;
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

  const branched = step >= 3;
  const conflictActive = hasConflict && step >= 4 && !converged;
  const resolved = step >= 5;
  const synced = converged && step >= 7;

  const branchStrokeA = conflictActive
    ? 'var(--warning-border)'
    : branched
      ? 'var(--interactive-outline)'
      : 'var(--border-strong)';
  const branchStrokeB = branched ? 'var(--interactive-outline)' : 'var(--border-strong)';
  const hubStroke = conflictActive
    ? 'var(--warning-border)'
    : synced
      ? 'var(--success-foreground)'
      : 'var(--border-strong)';

  if (compact) {
    return (
      <figure className="m-0">
        <svg
          role="group"
          aria-labelledby={`${uid}-t ${uid}-d`}
          viewBox="0 0 280 286"
          className="mx-auto h-auto w-full max-w-[280px] select-none"
        >
          <title id={`${uid}-t`}>Conflict branching and merge lifecycle diagram</title>
          <desc id={`${uid}-d`}>
            Common ancestor {baseRev ? `v${baseRev}` : 'pending'} branches into Device A (
            {revA ? `v${revA}` : 'idle'}) and Device B ({revB ? `v${revB}` : 'idle'}), merges at the
            authoritative hub ({hubRev ? `v${hubRev}` : 'empty'})
            {conflictActive ? ' with an open conflict' : synced ? ' and converges' : ''}.
          </desc>

          {/* Branch paths */}
          <path d="M140,54 C140,74 72,68 72,92" fill="none" stroke={branchStrokeA} strokeWidth="1.6" />
          <path d="M140,54 C140,74 208,68 208,92" fill="none" stroke={branchStrokeB} strokeWidth="1.6" />
          <path d="M72,146 C72,168 140,162 140,186" fill="none" stroke={branchStrokeA} strokeWidth="1.6" strokeDasharray={conflictActive ? '4 3' : undefined} />
          <path d="M208,146 C208,168 140,162 140,186" fill="none" stroke={branchStrokeB} strokeWidth="1.6" />
          <line x1="140" y1="238" x2="140" y2="254" stroke={synced ? 'var(--success-foreground)' : 'var(--border-strong)'} strokeWidth="1.5" />

          {/* Base */}
          <g role="button" tabIndex={0} aria-label="Inspect common ancestor" onClick={() => onInspect('base')} onKeyDown={onKey('base')} className="cursor-pointer focus:outline-none">
            <rect x="64" y="10" width="152" height="44" rx="12" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" />
            <text x="140" y="29" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Common ancestor</text>
            <text x="140" y="45" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">{baseRev ? `v${baseRev}` : '—'}</text>
          </g>

          {/* Device A */}
          <g role="button" tabIndex={0} aria-label="Inspect Device A" onClick={() => onInspect('device-a')} onKeyDown={onKey('device-a')} className="cursor-pointer focus:outline-none">
            <rect x="14" y="92" width="116" height="54" rx="12" fill="var(--card)" stroke={branchStrokeA} strokeWidth="1.2" />
            <text x="72" y="114" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Device A</text>
            <text x="72" y="132" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">{revA ? `local v${revA}` : 'idle'}</text>
          </g>

          {/* Device B */}
          <g role="button" tabIndex={0} aria-label="Inspect Device B" onClick={() => onInspect('device-b')} onKeyDown={onKey('device-b')} className="cursor-pointer focus:outline-none">
            <rect x="150" y="92" width="116" height="54" rx="12" fill="var(--card)" stroke={branchStrokeB} strokeWidth="1.2" />
            <text x="208" y="114" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Device B</text>
            <text x="208" y="132" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">{revB ? `remote v${revB}` : 'idle'}</text>
          </g>

          {/* Conflict / Hub */}
          <g
            role="button"
            tabIndex={0}
            aria-label={conflictActive ? 'Inspect open conflict' : 'Inspect authoritative hub'}
            onClick={() => onInspect(conflictActive ? 'conflict' : 'hub')}
            onKeyDown={onKey(conflictActive ? 'conflict' : 'hub')}
            className="cursor-pointer focus:outline-none"
          >
            <rect x="52" y="186" width="176" height="52" rx="14" fill={conflictActive ? 'var(--warning-bg)' : 'var(--sidebar)'} stroke={hubStroke} strokeWidth="1.4" />
            <text x="140" y="207" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={conflictActive ? 'var(--warning-foreground)' : 'var(--foreground)'}>
              {conflictActive ? 'Conflict detected' : synced ? 'Converged hub' : 'Authoritative hub'}
            </text>
            <text x="140" y="224" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">
              {hubRev ? `server v${hubRev}` : 'empty'}
            </text>
          </g>

          <text x="140" y="272" textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fill={synced ? 'var(--success-foreground)' : 'var(--foreground-muted)'}>
            {synced ? 'SHA-256 digests match' : resolved ? 'resolution queued / pushed' : 'select any node to inspect'}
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
        viewBox="0 0 680 184"
        className="h-auto w-full select-none"
      >
        <title id={`${uid}-t`}>Conflict branching and merge lifecycle diagram</title>
        <desc id={`${uid}-d`}>
          Common ancestor {baseRev ? `v${baseRev}` : 'pending'} branches into Device A (
          {revA ? `v${revA}` : 'idle'}) and Device B ({revB ? `v${revB}` : 'idle'}), submits to the
          authoritative hub ({hubRev ? `v${hubRev}` : 'empty'})
          {conflictActive ? ' with an open conflict' : synced ? ' and converges' : ''}.
        </desc>

        {/* Isometric subtle grid lines */}
        <line x1="0" y1="92" x2="680" y2="92" stroke="var(--border)" strokeWidth="0.6" strokeDasharray="3 5" opacity="0.55" />

        {/* Edges: Base -> Device A / Device B */}
        <path d="M142,92 C182,92 182,44 220,44" fill="none" stroke={branchStrokeA} strokeWidth="1.6" />
        <path d="M142,92 C182,92 182,140 220,140" fill="none" stroke={branchStrokeB} strokeWidth="1.6" />

        {/* Edges: Device A / Device B -> Hub */}
        <path
          d="M366,44 C408,44 408,92 444,92"
          fill="none"
          stroke={branchStrokeA}
          strokeWidth={conflictActive ? 2 : 1.6}
          strokeDasharray={conflictActive ? '5 4' : undefined}
        />
        <path d="M366,140 C408,140 408,92 444,92" fill="none" stroke={branchStrokeB} strokeWidth="1.6" />

        {/* Edge: Hub -> Outcome */}
        <line
          x1="576"
          y1="92"
          x2="604"
          y2="92"
          stroke={synced ? 'var(--success-foreground)' : 'var(--border-strong)'}
          strokeWidth="1.6"
        />

        {/* Animated signal dot along active resolution */}
        {resolved && !synced && (
          <circle r="3.5" fill="var(--interactive-outline)">
            <animateMotion dur="0.9s" repeatCount="indefinite" path="M366,44 C408,44 408,92 444,92" />
          </circle>
        )}

        {/* Base ancestor isometric block */}
        <g role="button" tabIndex={0} aria-label="Inspect common ancestor" onClick={() => onInspect('base')} onKeyDown={onKey('base')} className="cursor-pointer focus:outline-none">
          <polygon points="78,52 140,70 78,88 16,70" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.1" />
          <polygon points="16,70 78,88 78,128 16,110" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.1" />
          <polygon points="78,88 140,70 140,110 78,128" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.1" />
          <text x="78" y="74" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--foreground)">Base</text>
          <text x="78" y="106" textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">{baseRev ? `v${baseRev}` : '—'}</text>
        </g>

        {/* Device A branch */}
        <g role="button" tabIndex={0} aria-label="Inspect Device A" onClick={() => onInspect('device-a')} onKeyDown={onKey('device-a')} className="cursor-pointer focus:outline-none">
          <rect x="220" y="16" width="146" height="56" rx="12" fill="var(--card)" stroke={branchStrokeA} strokeWidth="1.3" />
          <circle cx="350" cy="32" r="3.5" fill={conflictActive ? 'var(--warning-foreground)' : 'var(--interactive-outline)'} />
          <text x="236" y="38" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Device A</text>
          <text x="236" y="56" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">
            {revA ? `local v${revA}` : 'idle'}
          </text>
        </g>

        {/* Device B branch */}
        <g role="button" tabIndex={0} aria-label="Inspect Device B" onClick={() => onInspect('device-b')} onKeyDown={onKey('device-b')} className="cursor-pointer focus:outline-none">
          <rect x="220" y="112" width="146" height="56" rx="12" fill="var(--card)" stroke={branchStrokeB} strokeWidth="1.3" />
          <circle cx="350" cy="128" r="3.5" fill={synced ? 'var(--success-foreground)' : 'var(--interactive-outline)'} />
          <text x="236" y="134" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Device B</text>
          <text x="236" y="152" fontSize="10.5" fontFamily="var(--font-mono)" fill="var(--foreground-secondary)">
            {revB ? `remote v${revB}` : 'idle'}
          </text>
        </g>

        {/* Authoritative hub cylinder */}
        <g
          role="button"
          tabIndex={0}
          aria-label={conflictActive ? 'Inspect open conflict' : 'Inspect authoritative hub'}
          onClick={() => onInspect(conflictActive ? 'conflict' : 'hub')}
          onKeyDown={onKey(conflictActive ? 'conflict' : 'hub')}
          className="cursor-pointer focus:outline-none"
        >
          <ellipse cx="510" cy="60" rx="66" ry="18" fill={conflictActive ? 'var(--warning-bg)' : 'var(--sidebar)'} stroke={hubStroke} strokeWidth="1.3" />
          <path d="M444,60 v64 a66,18 0 0 0 132,0 v-64" fill={conflictActive ? 'var(--warning-bg)' : 'var(--card)'} stroke={hubStroke} strokeWidth="1.3" />
          <ellipse cx="510" cy="60" rx="66" ry="18" fill={conflictActive ? 'var(--warning-bg)' : 'var(--sidebar)'} stroke={hubStroke} strokeWidth="1.3" />
          <text x="510" y="64" textAnchor="middle" fontSize="11" fontWeight="700" fill={conflictActive ? 'var(--warning-foreground)' : 'var(--foreground)'}>
            {conflictActive ? 'Conflict!' : 'Mock hub'}
          </text>
          <text x="510" y="102" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--foreground)">
            {hubRev ? `v${hubRev}` : '—'}
          </text>
          <text x="510" y="120" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            {conflictActive ? 'open' : synced ? 'synced' : 'CAS log'}
          </text>
        </g>

        {/* Final status marker */}
        <g>
          <circle cx="634" cy="92" r="24" fill={synced ? 'var(--success-bg)' : 'var(--sidebar)'} stroke={synced ? 'var(--success-foreground)' : 'var(--border-strong)'} strokeWidth="1.2" />
          <text x="634" y="96" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)" fill={synced ? 'var(--success-foreground)' : 'var(--foreground-muted)'}>
            {synced ? 'OK' : conflictActive ? '!' : '…'}
          </text>
        </g>
      </svg>
    </figure>
  );
}

/**
 * Interactive Conflict Resolution playground & documentation backed by two real
 * `@synclab/sdk` clients, a CAS mock hub, and `@synclab/algorithms` `computeThreeWayDiff`.
 */
export function ConflictResolutionLab() {
  const hubRef = useRef<HubState>(createHub());
  const onlineARef = useRef(true);
  const onlineBRef = useRef(true);
  const clientARef = useRef<SyncClient<readonly [typeof conflictTasks]> | null>(null);
  const clientBRef = useRef<SyncClient<readonly [typeof conflictTasks]> | null>(null);
  const eventSeqRef = useRef(0);
  const infoTimerRef = useRef<number | null>(null);
  const infoPinnedRef = useRef(false);
  const unsubsRef = useRef<(() => void)[]>([]);

  const [step, setStep] = useState(0);
  const [scenario, setScenario] = useState<Scenario>('same-field');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('Initialize two independent SDK replicas to begin.');
  const [error, setError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [inspected, setInspected] = useState<InspectTarget>(null);
  const [compareTab, setCompareTab] = useState<'fields' | 'json'>('fields');
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [replicaFilter, setReplicaFilter] = useState('all');
  const [events, setEvents] = useState<readonly LogEvent[]>([]);

  // Runtime state mirrors (always populated from real SDK queries)
  const [baseRecord, setBaseRecord] = useState<StoredRecordEnvelope | null>(null);
  const [recA, setRecA] = useState<StoredRecordEnvelope | null>(null);
  const [recB, setRecB] = useState<StoredRecordEnvelope | null>(null);
  const [hubRecord, setHubRecord] = useState<StoredRecordEnvelope | null>(null);
  const [conflict, setConflict] = useState<SdkConflictRecord | null>(null);
  const [pendingA, setPendingA] = useState(0);
  const [pendingB, setPendingB] = useState(0);
  const [digestA, setDigestA] = useState<string | null>(null);
  const [digestB, setDigestB] = useState<string | null>(null);

  // Editable concurrent values for Step 3
  const [editA, setEditA] = useState<TaskFields>({
    title: 'Ship offline mode v1',
    description: BASE_FIELDS.description,
    completed: false,
  });
  const [editB, setEditB] = useState<TaskFields>({
    title: 'Ship offline mode (revised)',
    description: BASE_FIELDS.description,
    completed: true,
  });

  // Resolution state for Step 5
  const [strategy, setStrategy] = useState<Strategy>('manual');
  const [manualMerge, setManualMerge] = useState<TaskFields>({ ...BASE_FIELDS });

  const pushLog = (
    replica: LogEvent['replica'],
    category: LogEvent['category'],
    message: string,
  ) => {
    eventSeqRef.current += 1;
    const entry: LogEvent = {
      id: eventSeqRef.current,
      timestamp: new Date().toISOString().slice(11, 23),
      replica,
      category,
      message,
    };
    setEvents((prev) => [...prev.slice(-(MAX_EVENTS - 1)), entry]);
  };

  const cleanupClients = async () => {
    for (const off of unsubsRef.current) off();
    unsubsRef.current = [];
    const a = clientARef.current;
    const b = clientBRef.current;
    clientARef.current = null;
    clientBRef.current = null;
    await Promise.allSettled([a?.dispose(), b?.dispose()]);
  };

  useEffect(() => {
    return () => {
      if (infoTimerRef.current !== null) window.clearTimeout(infoTimerRef.current);
      void cleanupClients();
    };
  }, []);

  const syncMirrors = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    const [rA, rB, stA, stB, listCf] = await Promise.all([
      a.collection('tasks').get(RECORD_ID),
      b.collection('tasks').get(RECORD_ID),
      a.getStatus(),
      b.getStatus(),
      a.conflicts.list(),
    ]);
    setRecA(rA);
    setRecB(rB);
    setPendingA(stA.pendingCount);
    setPendingB(stB.pendingCount);
    setHubRecord(hubRef.current.records.get(RECORD_ID) ?? null);
    setConflict(listCf.find((c) => c.status === 'open') ?? listCf[0] ?? null);
  };

  const applyScenarioDefaults = (next: Scenario) => {
    setScenario(next);
    if (next === 'same-field') {
      setEditA({
        title: 'Ship offline mode v1',
        description: BASE_FIELDS.description,
        completed: false,
      });
      setEditB({
        title: 'Ship offline mode (revised)',
        description: BASE_FIELDS.description,
        completed: true,
      });
    } else {
      setEditA({
        title: 'Ship offline mode (renamed)',
        description: BASE_FIELDS.description,
        completed: false,
      });
      setEditB({
        title: BASE_FIELDS.title,
        description: 'Added OPFS quota and lock checks.',
        completed: false,
      });
    }
  };

  const resetAll = async () => {
    setBusy('init');
    setError(null);
    setDigestA(null);
    setDigestB(null);
    setBaseRecord(null);
    setRecA(null);
    setRecB(null);
    setHubRecord(null);
    setConflict(null);
    setPendingA(0);
    setPendingB(0);
    setEvents([]);
    setStep(0);
    try {
      await cleanupClients();
      hubRef.current = createHub();
      onlineARef.current = true;
      onlineBRef.current = true;
      const a = createSyncClient({
        workspaceId: 'ws-conflict-lab',
        projectId: 'proj-conflict-lab',
        replicaId: 'device-a',
        collections: [conflictTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeCasTransport(hubRef.current, onlineARef, (msg, cat = 'operation') =>
          pushLog('hub', cat, msg),
        ),
      });
      const b = createSyncClient({
        workspaceId: 'ws-conflict-lab',
        projectId: 'proj-conflict-lab',
        replicaId: 'device-b',
        collections: [conflictTasks],
        storage: createInMemoryStorageAdapter(),
        transport: makeCasTransport(hubRef.current, onlineBRef, (msg, cat = 'operation') =>
          pushLog('hub', cat, msg),
        ),
      });

      const wire = (
        c: SyncClient<readonly [typeof conflictTasks]>,
        replica: 'device-a' | 'device-b',
      ) => {
        unsubsRef.current.push(
          c.subscribe('operation', (op) =>
            pushLog(replica, 'operation', `${op.recordId} op ${op.status}.`),
          ),
          c.subscribe('conflict', (cf) =>
            pushLog(replica, 'conflict', `Conflict ${cf.conflictId} open (v${cf.localRevision} vs v${cf.remoteRevision}).`),
          ),
          c.subscribe('change', (ch) =>
            pushLog(replica, 'change', `Updated local ${ch.collection}/${ch.recordId}.`),
          ),
          c.subscribe('error', (err) =>
            pushLog(replica, 'error', `${err.code}: ${err.message}`),
          ),
        );
      };

      wire(a, 'device-a');
      wire(b, 'device-b');

      await Promise.all([a.initialize(), b.initialize()]);
      await Promise.all([a.start(), b.start()]);
      clientARef.current = a;
      clientBRef.current = b;
      pushLog('device-a', 'status', 'Initialized and running (manual policy).');
      pushLog('device-b', 'status', 'Initialized and running (manual policy).');
      setStep(1);
      setNote('Both replicas initialized. Sync a shared base record to both devices.');
      await syncMirrors();
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const syncBaseRecord = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    setBusy('base');
    setError(null);
    try {
      await a.collection('tasks').create({ id: RECORD_ID, ...BASE_FIELDS });
      await a.push();
      await b.pull();
      const loaded = await a.collection('tasks').get(RECORD_ID);
      setBaseRecord(loaded);
      await syncMirrors();
      setStep(2);
      setNote('Base record task-1 synced at v1 on both replicas. Edit both sides independently.');
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const commitConcurrentEdits = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    const parsedA = conflictTaskSchema.safeParse({ id: RECORD_ID, ...editA });
    const parsedB = conflictTaskSchema.safeParse({ id: RECORD_ID, ...editB });
    if (!parsedA.success) {
      setError(`Device A: ${parsedA.error.issues[0]?.message ?? 'Invalid values.'}`);
      return;
    }
    if (!parsedB.success) {
      setError(`Device B: ${parsedB.error.issues[0]?.message ?? 'Invalid values.'}`);
      return;
    }
    setBusy('edit');
    setError(null);
    try {
      await Promise.all([
        a.collection('tasks').update(RECORD_ID, {
          title: parsedA.data.title,
          description: parsedA.data.description,
          completed: parsedA.data.completed,
        }),
        b.collection('tasks').update(RECORD_ID, {
          title: parsedB.data.title,
          description: parsedB.data.description,
          completed: parsedB.data.completed,
        }),
      ]);
      await syncMirrors();
      setStep(3);
      setNote('Both replicas committed local edits from base v1. Submit competing pushes now.');
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const submitCompeting = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    setBusy('push-compete');
    setError(null);
    try {
      await b.push();
      const resA = await a.push();
      await syncMirrors();
      const openList = await a.conflicts.list();
      const open = openList.find((c) => c.status === 'open');
      if (open) {
        setManualMerge({
          title: String(open.localPayload?.['title'] ?? BASE_FIELDS.title),
          description: String(open.remotePayload?.['description'] ?? BASE_FIELDS.description),
          completed: Boolean(open.remotePayload?.['completed'] ?? false),
        });
        setStrategy('manual');
        setStep(4);
        setNote(
          `Conflict detected (${resA.conflictedCount} open). Compare versions and choose an explicit resolution.`,
        );
      } else {
        setNote('No conflict returned by hub.');
      }
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const candidatePayload = useMemo<TaskFields>(() => {
    if (!conflict) return manualMerge;
    if (strategy === 'local') {
      return {
        title: String(conflict.localPayload?.['title'] ?? ''),
        description: String(conflict.localPayload?.['description'] ?? ''),
        completed: Boolean(conflict.localPayload?.['completed'] ?? false),
      };
    }
    if (strategy === 'remote') {
      return {
        title: String(conflict.remotePayload?.['title'] ?? ''),
        description: String(conflict.remotePayload?.['description'] ?? ''),
        completed: Boolean(conflict.remotePayload?.['completed'] ?? false),
      };
    }
    return manualMerge;
  }, [conflict, strategy, manualMerge]);

  const previewValidation = useMemo(
    () => conflictTaskSchema.safeParse({ id: RECORD_ID, ...candidatePayload }),
    [candidatePayload],
  );

  const threeWayDiff = useMemo(() => {
    if (!conflict) return null;
    return computeThreeWayDiff(
      baseRecord?.data ?? null,
      conflict.localPayload ?? {},
      conflict.remotePayload ?? {},
    );
  }, [baseRecord, conflict]);

  const applyResolution = async () => {
    const a = clientARef.current;
    if (!a || !conflict) return;
    if (!previewValidation.success) {
      setError(previewValidation.error.issues[0]?.message ?? 'Resolved record failed validation.');
      return;
    }
    setBusy('resolve');
    setError(null);
    try {
      const updated = await a.conflicts.resolve({
        conflictId: conflict.conflictId,
        resolvedData: {
          title: previewValidation.data.title,
          description: previewValidation.data.description,
          completed: previewValidation.data.completed,
        },
      });
      await syncMirrors();
      setStep(5);
      setNote(
        `Resolved locally as v${updated.revision}. Push the resolution operation to the authoritative hub.`,
      );
    } catch (err) {
      const e = toSdkError(err);
      setError(`${e.code} · ${e.recommendedAction}`);
    } finally {
      setBusy(null);
    }
  };

  const pushResolution = async (simulateDrop = false) => {
    const a = clientARef.current;
    if (!a) return;
    setBusy('push-res');
    setError(null);
    if (simulateDrop) hubRef.current.dropNextResponse = true;
    try {
      const res = await a.push();
      await syncMirrors();
      if (res.acknowledgedCount > 0) {
        setStep(6);
        setNote('Authoritative hub acknowledged the resolution. Pull the accepted revision on Device B.');
      } else if (res.unknownCount > 0) {
        setNote('Outcome unknown — retry Push resolution to reconcile the existing receipt.');
      } else {
        setNote(`Push completed: ${res.acknowledgedCount} acknowledged, ${res.conflictedCount} conflicted.`);
      }
    } catch (err) {
      const e = toSdkError(err);
      await syncMirrors();
      setError(`${e.code} · Resolution stayed queued as outcome_unknown. Retry to reconcile receipt.`);
    } finally {
      setBusy(null);
    }
  };

  const pullDeviceB = async () => {
    const b = clientBRef.current;
    if (!b) return;
    setBusy('pull-b');
    setError(null);
    try {
      const res = await b.pull();
      await syncMirrors();
      setStep(7);
      setNote(
        `Device B pulled ${res.pulledCount} change(s) (checkpoint ${res.checkpoint ?? 'none'}). Verify convergence digests.`,
      );
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const verifyConvergence = async () => {
    const a = clientARef.current;
    const b = clientBRef.current;
    if (!a || !b) return;
    setBusy('verify');
    setError(null);
    try {
      const [mA, mB] = await Promise.all([
        a.consistency.createManifest('tasks'),
        b.consistency.createManifest('tasks'),
      ]);
      setDigestA(mA.digestHex);
      setDigestB(mB.digestHex);
      setStep(8);
      if (mA.digestHex === mB.digestHex) {
        pushLog('hub', 'status', `Convergence verified: ${mA.digestHex.slice(0, 12)}…`);
        setNote('Converged — both replicas produce identical SHA-256 collection manifests.');
      } else {
        setNote('Digests differ — inspect pending operations or open conflicts.');
      }
    } catch (err) {
      setError(toSdkError(err).code);
    } finally {
      setBusy(null);
    }
  };

  const converged = digestA !== null && digestA === digestB;
  const progressPct = Math.round((Math.min(step, 8) / 8) * 100);
  const displayEvents =
    replicaFilter === 'all' ? events : events.filter((e) => e.replica === replicaFilter);
  const stepSnippet = STEP_CODE[Math.min(step, 7)] ?? STEP_CODE[0] ?? '';

  const primaryAction = () => {
    switch (step) {
      case 0:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'init'} loadingText="Initializing…" onClick={() => void resetAll()}>
            Initialize replicas
          </Button>
        );
      case 1:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'base'} loadingText="Syncing…" onClick={() => void syncBaseRecord()}>
            Sync base record
          </Button>
        );
      case 2:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'edit'} loadingText="Committing…" onClick={() => void commitConcurrentEdits()}>
            Commit local edits
          </Button>
        );
      case 3:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'push-compete'} loadingText="Submitting…" onClick={() => void submitCompeting()}>
            Submit competing pushes
          </Button>
        );
      case 4:
        return (
          <Button
            size="sm"
            variant="primary"
            className="w-full sm:w-auto"
            disabled={!previewValidation.success}
            loading={busy === 'resolve'}
            loadingText="Applying…"
            onClick={() => void applyResolution()}
          >
            Apply resolution
          </Button>
        );
      case 5:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'push-res'} loadingText="Pushing…" onClick={() => void pushResolution(false)}>
            Push resolution
          </Button>
        );
      case 6:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'pull-b'} loadingText="Pulling…" onClick={() => void pullDeviceB()}>
            Pull on Device B
          </Button>
        );
      case 7:
        return (
          <Button size="sm" variant="primary" className="w-full sm:w-auto" loading={busy === 'verify'} loadingText="Verifying…" onClick={() => void verifyConvergence()}>
            Verify convergence
          </Button>
        );
      default:
        return (
          <Button size="sm" variant="secondary" className="w-full sm:w-auto" loading={busy === 'init'} loadingText="Resetting…" onClick={() => void resetAll()}>
            Run again
          </Button>
        );
    }
  };

  const fields = ['title', 'description', 'completed'] as const;

  return (
    <div className="space-y-8">
      <DocsContent>
        <p>
          A conflict occurs when independent replicas make incompatible changes to the same record
          before receiving each other&apos;s updates. SyncLab detects these competing writes using
          authoritative revision checks and lets your application resolve them explicitly rather
          than silently discarding user edits.
        </p>
        <p>
          Resolving a conflict locally records a new mutation in the outbox — it does not mean the
          accepted value has synchronized yet. The server remains authoritative until the resolution
          operation is pushed, acknowledged, and pulled by other replicas.
        </p>
      </DocsContent>

      {/* Interactive Conflict Resolution Playground */}
      <section
        id="conflict-lab"
        className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]"
      >
        {/* Single compact header row */}
        <div className="flex h-11 flex-nowrap items-center justify-between gap-2 px-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
              <span className="sm:hidden">Conflicts</span>
              <span className="hidden sm:inline">Conflict resolution playground</span>
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
              Step {Math.min(step + 1, 8)} of 8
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
                  <p className="font-semibold text-[var(--foreground)]">Isolated memory sandbox</p>
                  <p className="text-[var(--foreground-muted)]">
                    Two real <InlineCode>createSyncClient</InlineCode> instances share an in-memory
                    CAS mock hub. No data is persisted or sent to Supabase.
                  </p>
                </div>
              </PopoverContent>
            </Popover>

            {step > 0 && (
              <>
                <Tooltip content="Reset sandbox">
                  <button
                    type="button"
                    aria-label="Reset sandbox"
                    onClick={() => void resetAll()}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="refresh" size={14} />
                  </button>
                </Tooltip>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="More conflict actions"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      <Icon name="more" size={15} />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[14rem]">
                    {step <= 2 && (
                      <>
                        <DropdownMenuItem onSelect={() => applyScenarioDefaults('same-field')}>
                          <span>Scenario: Same-field conflict</span>
                          {scenario === 'same-field' ? <Icon name="check" size={14} className="ml-auto" /> : null}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => applyScenarioDefaults('independent-fields')}>
                          <span>Scenario: Independent fields</span>
                          {scenario === 'independent-fields' ? <Icon name="check" size={14} className="ml-auto" /> : null}
                        </DropdownMenuItem>
                      </>
                    )}
                    {step === 5 && (
                      <DropdownMenuItem onSelect={() => void pushResolution(true)}>
                        <Icon name="warning" size={14} className="text-[var(--warning-foreground)]" />
                        <span>Push with dropped response</span>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setInspected('device-a')}>
                      <span>Inspect Device A</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('device-b')}>
                      <span>Inspect Device B</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setInspected('hub')}>
                      <span>Inspect mock hub</span>
                    </DropdownMenuItem>
                    {conflict && (
                      <DropdownMenuItem onSelect={() => setInspected('conflict')}>
                        <span>Inspect conflict record</span>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </div>

        {/* Thin progress bar */}
        <div
          role="progressbar"
          aria-label="Conflict resolution progress"
          aria-valuemin={0}
          aria-valuemax={8}
          aria-valuenow={Math.min(step, 8)}
          className="h-0.5 w-full overflow-hidden bg-[var(--border)]"
        >
          <div
            className="h-full origin-left bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-200"
            style={{ transform: `scaleX(${Math.max(0, progressPct / 100)})` }}
          />
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <ConflictBranchSvg
            step={step}
            baseRev={baseRecord?.revision ?? null}
            revA={recA?.revision ?? null}
            revB={recB?.revision ?? null}
            hubRev={hubRecord?.revision ?? null}
            hasConflict={conflict?.status === 'open'}
            converged={converged}
            onInspect={setInspected}
          />

          <p
            role="status"
            className={cn(
              'text-xs leading-relaxed',
              error
                ? 'text-[var(--danger-foreground)]'
                : converged
                  ? 'text-[var(--success-foreground)]'
                  : 'text-[var(--foreground-secondary)]',
            )}
          >
            {error ?? note}
          </p>

          {/* Step 2: Editable concurrent writes */}
          {step === 2 && (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-3.5">
                <p className="text-xs font-semibold text-[var(--foreground)]">Device A edit (from v1)</p>
                <Input
                  aria-label="Device A title"
                  value={editA.title}
                  onChange={(e) => setEditA((p) => ({ ...p, title: e.target.value }))}
                />
                <Textarea
                  aria-label="Device A description"
                  rows={2}
                  className="resize-none"
                  value={editA.description}
                  onChange={(e) => setEditA((p) => ({ ...p, description: e.target.value }))}
                />
                <label
                  htmlFor="edit-a-completed"
                  className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]"
                >
                  <Checkbox
                    id="edit-a-completed"
                    checked={editA.completed}
                    onCheckedChange={(checked) =>
                      setEditA((p) => ({ ...p, completed: checked === true }))
                    }
                  />
                  <span>Completed</span>
                </label>
              </div>
              <div className="min-w-0 space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-3.5">
                <p className="text-xs font-semibold text-[var(--foreground)]">Device B edit (from v1)</p>
                <Input
                  aria-label="Device B title"
                  value={editB.title}
                  onChange={(e) => setEditB((p) => ({ ...p, title: e.target.value }))}
                />
                <Textarea
                  aria-label="Device B description"
                  rows={2}
                  className="resize-none"
                  value={editB.description}
                  onChange={(e) => setEditB((p) => ({ ...p, description: e.target.value }))}
                />
                <label
                  htmlFor="edit-b-completed"
                  className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]"
                >
                  <Checkbox
                    id="edit-b-completed"
                    checked={editB.completed}
                    onCheckedChange={(checked) =>
                      setEditB((p) => ({ ...p, completed: checked === true }))
                    }
                  />
                  <span>Completed</span>
                </label>
              </div>
            </div>
          )}

          {/* Step 4: Three-way version comparison + explicit resolution */}
          {step === 4 && conflict && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-[var(--foreground-muted)]">
                  {conflict.conflictId} · {threeWayDiff?.conflictingPaths.length ?? 0} overlapping
                  path(s)
                </span>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant={compareTab === 'fields' ? 'secondary' : 'ghost'}
                    onClick={() => setCompareTab('fields')}
                  >
                    Fields
                  </Button>
                  <Button
                    size="sm"
                    variant={compareTab === 'json' ? 'secondary' : 'ghost'}
                    onClick={() => setCompareTab('json')}
                  >
                    JSON
                  </Button>
                </div>
              </div>

              {compareTab === 'fields' ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Field</TableHead>
                      <TableHead>Base (v{baseRecord?.revision ?? 1})</TableHead>
                      <TableHead>Device A (v{conflict.localRevision})</TableHead>
                      <TableHead>Device B (v{conflict.remoteRevision})</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fields.map((field) => {
                      const overlapping = threeWayDiff?.conflictingPaths.includes(field) ?? false;
                      const baseVal = baseRecord?.data ?? {};
                      const localVal = conflict.localPayload ?? {};
                      const remoteVal = conflict.remotePayload ?? {};
                      return (
                        <TableRow key={field}>
                          <TableCell className="font-mono text-xs font-semibold">
                            {field}
                            {overlapping ? (
                              <span className="ml-1.5 text-[10px] font-medium text-[var(--warning-foreground)]">
                                conflict
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-xs text-[var(--foreground-muted)]">
                            {formatFieldValue(baseVal[field], field in baseVal)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-xs',
                              overlapping && 'font-medium text-[var(--warning-foreground)]',
                            )}
                          >
                            {formatFieldValue(localVal[field], field in localVal)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-xs',
                              overlapping && 'font-medium text-[var(--interactive-foreground)]',
                            )}
                          >
                            {formatFieldValue(remoteVal[field], field in remoteVal)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <CodeBlock
                  language="json"
                  compact
                  showLineNumbers={false}
                  code={JSON.stringify(
                    {
                      base: baseRecord?.data ?? null,
                      local: conflict.localPayload,
                      remote: conflict.remotePayload,
                    },
                    null,
                    2,
                  )}
                />
              )}

              <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
                <p className="text-xs font-semibold text-[var(--foreground)]">Resolution strategy</p>
                <RadioGroup
                  aria-label="Resolution strategy"
                  value={strategy}
                  onValueChange={(v) =>
                    setStrategy(v === 'local' || v === 'remote' ? v : 'manual')
                  }
                  className="grid gap-2 sm:grid-cols-3"
                >
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]">
                    <RadioGroupItem value="local" id="res-local" />
                    <span>Keep local (Device A)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]">
                    <RadioGroupItem value="remote" id="res-remote" />
                    <span>Keep remote (Device B)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]">
                    <RadioGroupItem value="manual" id="res-manual" />
                    <span>Manual merge</span>
                  </label>
                </RadioGroup>

                {strategy === 'manual' && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    <Input
                      aria-label="Merged title"
                      value={manualMerge.title}
                      onChange={(e) => setManualMerge((p) => ({ ...p, title: e.target.value }))}
                    />
                    <Input
                      aria-label="Merged description"
                      value={manualMerge.description}
                      onChange={(e) =>
                        setManualMerge((p) => ({ ...p, description: e.target.value }))
                      }
                    />
                    <label
                      htmlFor="manual-merge-completed"
                      className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--foreground-secondary)]"
                    >
                      <Checkbox
                        id="manual-merge-completed"
                        checked={manualMerge.completed}
                        onCheckedChange={(checked) =>
                          setManualMerge((p) => ({ ...p, completed: checked === true }))
                        }
                      />
                      <span>Completed</span>
                    </label>
                  </div>
                )}

                <CodeBlock
                  language="json"
                  compact
                  showLineNumbers={false}
                  code={JSON.stringify(
                    {
                      previewRevision:
                        Math.max(conflict.localRevision, conflict.remoteRevision) + 1,
                      ...candidatePayload,
                    },
                    null,
                    2,
                  )}
                />
              </div>
            </div>
          )}

          {/* Step 8: Manifest digest comparison */}
          {step === 8 && digestA && digestB && (
            <div className="grid gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-3 font-mono text-[11px] sm:grid-cols-2">
              <div className="min-w-0">
                <span className="text-[var(--foreground-muted)]">device-a manifest: </span>
                <span className="break-all text-[var(--foreground)]">{digestA}</span>
              </div>
              <div className="min-w-0">
                <span className="text-[var(--foreground-muted)]">device-b manifest: </span>
                <span className="break-all text-[var(--foreground)]">{digestB}</span>
              </div>
            </div>
          )}

          {/* Single primary action button */}
          <div className="flex items-center">{primaryAction()}</div>

          <CodeBlock
            language="ts"
            filename="conflicts.ts"
            code={stepSnippet}
          />
        </div>
      </section>

      {/* Collapsible Execution Console */}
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
            <div className="flex items-center gap-1">
              <div className="w-28">
                <Select
                  aria-label="Filter replica"
                  value={replicaFilter}
                  onValueChange={setReplicaFilter}
                  className="h-7 text-[11px]"
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'device-a', label: 'device-a' },
                    { value: 'device-b', label: 'device-b' },
                    { value: 'hub', label: 'hub' },
                  ]}
                />
              </div>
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
            </div>
          )}
        </div>
        {consoleOpen && (
          <div
            role="log"
            aria-label="Conflict execution events"
            className="sdk-output scrollbar-premium"
          >
            {displayEvents.length ? (
              displayEvents.map((e) => (
                <div key={e.id} className="whitespace-pre-wrap break-words">
                  <span className="text-[var(--code-line-number)]">{e.timestamp}</span>{' '}
                  <span className="font-semibold">[{e.replica}]</span> {e.message}
                </div>
              ))
            ) : (
              'No events recorded yet.'
            )}
          </div>
        )}
      </section>

      {/* Responsive node inspector (Dialog on desktop, Sheet on mobile) */}
      <SdkInspectorOverlay
        open={inspected !== null}
        onOpenChange={(open) => !open && setInspected(null)}
        title={
          inspected === 'base'
            ? 'Common ancestor'
            : inspected === 'device-a'
              ? 'Device A (device-a)'
              : inspected === 'device-b'
                ? 'Device B (device-b)'
                : inspected === 'conflict'
                  ? `Conflict ${conflict?.conflictId ?? ''}`
                  : 'Authoritative mock hub'
        }
        description="Runtime state captured from the isolated sandbox"
        dialogClassName="w-[min(40rem,calc(100%-2rem))] max-h-[85dvh]"
      >
        <div className="space-y-3">
          {inspected === 'base' && (
            <CodeBlock
              language="json"
              compact
              showLineNumbers={false}
              code={JSON.stringify(baseRecord ?? { status: 'not synced yet' }, null, 2)}
            />
          )}
          {inspected === 'device-a' && (
            <Tabs defaultValue="record">
              <TabsList variant="underline">
                <TabsTrigger value="record">Record</TabsTrigger>
                <TabsTrigger value="meta">Queue ({pendingA})</TabsTrigger>
              </TabsList>
              <TabsContent value="record" className="pt-3">
                <CodeBlock
                  language="json"
                  compact
                  showLineNumbers={false}
                  code={JSON.stringify(recA, null, 2)}
                />
              </TabsContent>
              <TabsContent value="meta" className="pt-3">
                <CodeBlock
                  language="json"
                  compact
                  showLineNumbers={false}
                  code={JSON.stringify({ replicaId: 'device-a', pendingCount: pendingA }, null, 2)}
                />
              </TabsContent>
            </Tabs>
          )}
          {inspected === 'device-b' && (
            <CodeBlock
              language="json"
              compact
              showLineNumbers={false}
              code={JSON.stringify({ replicaId: 'device-b', pendingCount: pendingB, record: recB }, null, 2)}
            />
          )}
          {inspected === 'hub' && (
            <CodeBlock
              language="json"
              compact
              showLineNumbers={false}
              code={JSON.stringify(
                {
                  seq: hubRef.current.seq,
                  receiptCount: hubRef.current.receipts.size,
                  record: hubRecord,
                },
                null,
                2,
              )}
            />
          )}
          {inspected === 'conflict' && (
            <CodeBlock
              language="json"
              compact
              showLineNumbers={false}
              code={JSON.stringify(
                {
                  conflict,
                  threeWayDiff: threeWayDiff
                    ? {
                        conflictingPaths: threeWayDiff.conflictingPaths,
                        nonOverlappingLocalPaths: threeWayDiff.nonOverlappingLocalPaths,
                        nonOverlappingRemotePaths: threeWayDiff.nonOverlappingRemotePaths,
                      }
                    : null,
                },
                null,
                2,
              )}
            />
          )}
        </div>
      </SdkInspectorOverlay>

      {/* Documentation-first guide sections */}
      <DocsContent>
        <h2 id="how-it-works">How conflicts happen</h2>
        <p>
          Two replicas fetch the same record at revision 1. Each edits it locally before receiving
          the other&apos;s change. When the first push arrives, the authoritative server advances
          the record to revision 2. When the second push arrives carrying{' '}
          <InlineCode>baseRevision: 1</InlineCode>, the revision check rejects the overwrite and
          returns structured conflict evidence instead of silently losing work.
        </p>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Condition</TableHead>
              <TableHead>Is it a conflict?</TableHead>
              <TableHead>Expected handling</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Concurrent edits</TableCell>
              <TableCell>Yes</TableCell>
              <TableCell>Persist evidence and resolve explicitly via <InlineCode>conflicts.resolve()</InlineCode>.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Sequential edits</TableCell>
              <TableCell>No</TableCell>
              <TableCell>Second edit sees the updated revision and applies cleanly.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Duplicate operation</TableCell>
              <TableCell>No</TableCell>
              <TableCell>Same <InlineCode>operationId</InlineCode> returns the existing receipt.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Schema / business failure</TableCell>
              <TableCell>No</TableCell>
              <TableCell>Rejected with <InlineCode>VALIDATION_FAILED</InlineCode> without opening a conflict.</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Lost push response</TableCell>
              <TableCell>No</TableCell>
              <TableCell>Recorded as <InlineCode>outcome_unknown</InlineCode> for receipt reconciliation.</TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <h2 id="comparing-versions">Comparing versions</h2>
        <p>
          Structural comparison uses <InlineCode>computeThreeWayDiff</InlineCode> from{' '}
          <InlineCode>@synclab/algorithms</InlineCode> across the observed common ancestor, the
          local edit, and the remote authoritative record. Overlapping paths with different values
          are flagged explicitly; the diff helper never mutates inputs or auto-merges data.
        </p>

        <h2 id="resolving">Resolving conflicts</h2>
        <p>
          Every persistent SQLite collection requires <InlineCode>conflictPolicy: &apos;manual&apos;</InlineCode>.
          Use <InlineCode>client.conflicts.list()</InlineCode>,{' '}
          <InlineCode>client.conflicts.get(conflictId)</InlineCode>, and{' '}
          <InlineCode>client.conflicts.resolve(&#123; conflictId, resolvedData &#125;)</InlineCode>{' '}
          to apply a schema-validated resolution. Re-resolving an already closed conflict throws{' '}
          <InlineCode>VALIDATION_FAILED</InlineCode>.
        </p>

        <h2 id="synchronizing">Synchronizing resolution</h2>
        <p>
          Both <InlineCode>createSqliteClient</InlineCode> and the in-memory testing adapter
          enqueue a new <InlineCode>update</InlineCode> outbox operation when a conflict is
          resolved. Call <InlineCode>client.push()</InlineCode> to submit the accepted value,{' '}
          <InlineCode>client.pull()</InlineCode> on other replicas to apply it, and{' '}
          <InlineCode>client.consistency.createManifest()</InlineCode> to verify matching SHA-256
          digests.
        </p>

        <h2 id="example">Complete TypeScript example</h2>
        <CodeBlock language="ts" filename="conflicts-example.ts" code={COMPLETE_EXAMPLE} />

        <h2 id="guarantees">Guarantees and limitations</h2>
        <p>
          <strong>Verified locally:</strong> Manual conflict detection via CAS revision checks,
          schema-validated explicit resolution, idempotent receipt lookup on retry, outbox
          synchronization of accepted resolutions, and flat SHA-256 manifest convergence checks.
        </p>
        <p>
          <strong>Current limitations:</strong> <InlineCode>SdkConflictRecord</InlineCode> stores{' '}
          <InlineCode>localPayload</InlineCode> and <InlineCode>remotePayload</InlineCode> without a
          persisted base ancestor field (the playground captures the synced v1 record separately).
          Automatic three-way merging and last-write-wins are disabled on persistent SQLite clients.
          This interactive playground runs in isolated browser memory, not against hosted Supabase.
        </p>
        <p>
          Explore related modules: <Link to="/sdk/playground">Client lifecycle</Link>,{' '}
          <Link to="/sdk/offline-sync">Offline synchronization</Link>,{' '}
          <Link to="/sdk/recovery">Crash recovery</Link>,{' '}
          <Link to="/sdk/errors">Error handling</Link>, and{' '}
          <Link to="/sdk/api">Client API</Link>.
        </p>
      </DocsContent>
    </div>
  );
}
