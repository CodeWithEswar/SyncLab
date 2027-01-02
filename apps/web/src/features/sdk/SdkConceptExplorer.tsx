import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button,
  CodeBlock,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { CopyIconButton } from './SdkCommandBlock';

type LearningLevel = 'explanation' | 'example' | 'internals';

type ConceptCategory =
  | 'Foundations'
  | 'Synchronization'
  | 'Reliability'
  | 'Distributed systems';

type DiagramKind = 'outbox' | 'circuit' | 'merkle';

interface RelatedLink {
  readonly label: string;
  readonly to: string;
}

interface ConceptEntry {
  readonly id: string;
  readonly title: string;
  readonly category: ConceptCategory;
  readonly scopeTitle: string;
  readonly scopeNote: string;
  readonly explanation: string;
  readonly example: string;
  readonly code?: string;
  readonly codeKind?: 'executable' | 'conceptual';
  readonly internals: string;
  readonly caveat?: string;
  readonly diagram?: DiagramKind;
  readonly related: readonly RelatedLink[];
}

const CONCEPTS: readonly ConceptEntry[] = [
  {
    id: 'offline-first',
    title: 'Offline-first',
    category: 'Foundations',
    scopeTitle: 'SDK runtime',
    scopeNote:
      'Supported in @synclab/sdk. Durable adapters (Node SQLite and browser OPFS worker SQLite) never silently fall back to memory.',
    explanation:
      'An offline-first application reads and writes data locally without requiring an active network connection for every operation. Local storage absorbs user actions immediately while synchronization exchanges changes with the server when connectivity permits. The server remains authoritative for permissions, validation, and accepted state.',
    example:
      'In a task-management app, a technician opens a checklist on an unstable connection, marks three tasks complete, closes the tab, and reopens it later. With a durable adapter, all three updates stay available locally and wait to synchronize. With the temporary memory adapter, closing the runtime discards those updates.',
    code: `await client.collection('tasks').create({
  id: crypto.randomUUID(),
  title: 'Inspect valve',
  completed: false,
});`,
    codeKind: 'executable',
    internals:
      'Root @synclab/sdk decouples collection CRUD from transport availability. Durable entry points (@synclab/sdk/node and @synclab/sdk/sqlite) require explicit capabilities and throw STORAGE_CAPABILITY_MISSING rather than degrading to in-memory storage.',
    caveat:
      'Local SQLite database files are not encrypted at rest by default — keep replica directories private to the OS user.',
    related: [
      { label: 'SDK Playground', to: '/sdk/playground' },
      { label: 'Local Storage Studio', to: '/storage' },
    ],
  },
  {
    id: 'eventual-consistency',
    title: 'Eventual consistency',
    category: 'Foundations',
    scopeTitle: 'SDK runtime',
    scopeNote:
      'Flat SHA-256 collection manifests are supported in @synclab/sdk via client.consistency.createManifest().',
    explanation:
      'Because devices can edit data independently while disconnected, different replicas may temporarily show different states. Eventual consistency means that once messages are delivered, retries finish, and conflicts are resolved, replicas converge toward the same state. It is weaker than immediate transactional consistency across all devices.',
    example:
      'A laptop and a phone both edit a project checklist during a flight. While airborne they diverge. After landing and running sync(), both receive the committed changes — or surface any conflicting edit — until their task lists match.',
    code: `const manifest = await client.consistency.createManifest('tasks');
console.log(manifest.recordCount, manifest.digestHex);`,
    codeKind: 'executable',
    internals:
      'client.consistency.createManifest() computes a domain-separated SHA-256 digest over up to 10,000 local records (including tombstones). Incomplete synchronization or unresolved manual conflicts prevent convergence until handled.',
    caveat:
      'A local manifest inspects only this replica’s state; it cannot certify server equivalence by itself.',
    related: [{ label: 'Convergence Studio', to: '/convergence' }],
  },
  {
    id: 'outbox',
    title: 'Transactional outbox',
    category: 'Synchronization',
    scopeTitle: 'SDK runtime',
    scopeNote:
      'Enforced on durable SQLite adapters via atomic local transactions and bounded outbox limits.',
    explanation:
      'The transactional outbox stores pending synchronization operations right beside your local data. Both the record update and its pending sync entry commit inside a single indivisible transaction, so either both succeed or neither does.',
    example:
      'If a device crashes milliseconds after saving a task, updating the record separately from queueing its upload could leave a saved record that is never synchronized. With an atomic outbox transaction, recovery always sees either a consistent saved task with a queued operation, or neither.',
    code: `const status = await client.getStatus();
const pending = await client.getPendingOperations({ limit: 20 });`,
    codeKind: 'executable',
    internals:
      'openReplicaStores() maintains active outbox capacity via SQLite TEMP triggers synced to PRAGMA main.data_version with a cap of 10,000 active operations or 16 MiB. Rolled-back transactions revert trigger counters automatically.',
    diagram: 'outbox',
    related: [{ label: 'Operation Queue Studio', to: '/queues' }],
  },
  {
    id: 'idempotency',
    title: 'Idempotency',
    category: 'Synchronization',
    scopeTitle: 'SDK runtime',
    scopeNote:
      'SyncLab uses at-least-once delivery with durable operation IDs and server-side receipt deduplication — not exactly-once network delivery.',
    explanation:
      'Idempotency ensures that retrying the same operation does not duplicate its authoritative effect. Networks cannot guarantee exactly-once delivery, so applications rely on stable operation identifiers and durable server receipts to make retries safe.',
    example:
      'Your device sends a request to create a task. The server saves it, but the network drops before the response reaches your device. When SyncLab retries with the same operationId, the server recognizes the duplicate and returns the original receipt instead of creating a second task.',
    code: `const opId = crypto.randomUUID();
await client.collection('tasks').create(
  { id: taskId, title: 'Submit report', completed: false },
  { operationId: opId },
);`,
    codeKind: 'executable',
    internals:
      'Each mutation carries an immutable operationId and a canonical JSON SHA-256 fingerprint. Reusing an ID with a different payload fails with REVISION_CONFLICT. Lost push responses enter outcome_unknown for receipt reconciliation rather than blind replay.',
    related: [
      { label: 'Push Sync Studio', to: '/sync' },
      { label: 'Recovery Studio', to: '/recovery' },
    ],
  },
  {
    id: 'checkpoints',
    title: 'Checkpoints & cursors',
    category: 'Synchronization',
    scopeTitle: 'SDK runtime',
    scopeNote:
      'Incremental pulls advance checkpoints atomically with applied records. Snapshot recovery supports up to 10,000 rows per cycle.',
    explanation:
      'A checkpoint is a bookmark recording the last server change sequence your device has durably applied. On the next pull, the device requests only changes after that cursor instead of re-downloading the entire project.',
    example:
      'After being offline for a day, a device with checkpoint 142 asks the server for changes after sequence 142. If the response fails mid-page before committing locally, the cursor stays at 142 so the next pull safely resumes.',
    code: `const summary = await client.pull();
console.log(summary.pulledCount, summary.checkpoint);`,
    codeKind: 'executable',
    internals:
      'PostgreSQL orders change sequences numerically (preventing string sorting bugs like "10" < "9"). Durable SQLite adapters advance the checkpoint in the same transaction as incoming writes. Expired cursors trigger bounded snapshot recovery (up to 10,000 rows per cycle).',
    related: [{ label: 'Pull Sync Studio', to: '/sync' }],
  },
  {
    id: 'retry-circuit',
    title: 'Retries & circuit breakers',
    category: 'Reliability',
    scopeTitle: 'SDK runtime & @synclab/core',
    scopeNote:
      'createDispatcher() enforces bounded HTTP retries (0–3) and a per-client CircuitBreaker. Full retry policy helpers live in @synclab/algorithms.',
    explanation:
      'Temporary network glitches should recover automatically without flooding a struggling server. Exponential backoff with jitter spaces out retries, while a circuit breaker temporarily stops sending requests after repeated failures and periodically probes recovery.',
    example:
      'When the API returns HTTP 429 Too Many Requests, the SDK honors Retry-After headers. Permanent errors like HTTP 401 or 403 stop immediately instead of retrying. After 5 service failures inside 30 seconds, the circuit opens for 30 seconds before sending a single probe.',
    code: `// Configured on createNodeSyncClient / createSqliteClient
connection: { baseUrl, auth, maxRetries: 1 } // valid range: 0..3`,
    codeKind: 'conceptual',
    internals:
      'DEFAULT_RETRY_POLICY (@synclab/algorithms): baseDelayMs 1,000, multiplier 2, maxDelayMs 60,000, maxAttempts 8, maxElapsedMs 900,000, jitter "full". DEFAULT_CIRCUIT_POLICY (@synclab/core): failureThreshold 5, observationWindowMs 30,000, openDurationMs 30,000, halfOpenMaxConcurrent 1, successThreshold 2.',
    diagram: 'circuit',
    related: [{ label: 'Recovery Studio', to: '/recovery' }],
  },
  {
    id: 'conflicts',
    title: 'Conflict resolution',
    category: 'Reliability',
    scopeTitle: 'SDK runtime (manual)',
    scopeNote:
      'Persistent SQLite SDK clients enforce conflictPolicy: "manual". Automatic 3-way merge and LWW strategies live in @synclab/core for Studios and labs.',
    explanation:
      'A conflict happens when two devices modify the same record before seeing each other’s changes. Reliable systems separate detecting a conflict, classifying what changed, and resolving it — because not every business edit can be overwritten automatically.',
    example:
      'Device A renames a task to "Ship v1" while offline. Device B renames the same task to "Ship v2". Instead of silently dropping Device A’s edit, the conflict is stored explicitly until a user or application workflow resolves it.',
    code: `const open = await client.conflicts.list();
await client.conflicts.resolve({
  conflictId: open[0].conflictId,
  resolvedData: { title: 'Ship v1.1', completed: false },
});`,
    codeKind: 'executable',
    internals:
      'Both @synclab/sdk/sqlite and @synclab/sdk/node enforce conflictPolicy: "manual" on every collection. Resolving writes the authoritative state and records resolution metadata explicitly. Automatic strategies exist in @synclab/core but are not auto-applied on durable SDK sync.',
    related: [{ label: 'Conflict Studio', to: '/conflicts' }],
  },
  {
    id: 'crdt',
    title: 'CRDTs',
    category: 'Distributed systems',
    scopeTitle: '@synclab/sdk/crdt & @synclab/algorithms',
    scopeNote:
      'Six CRDT implementations are re-exported from @synclab/sdk/crdt. Durable SQLite/PostgreSQL CRDT synchronization is outside the current SDK client path.',
    explanation:
      'Conflict-free Replicated Data Types are data structures whose merge operation is mathematically associative, commutative, and idempotent. Independent replicas can update them offline and merge in any order without losing concurrent changes.',
    example:
      'Two devices increment a shared view counter while disconnected: +3 on Device A and +5 on Device B. Merging both G-Counter states produces 8 regardless of which update arrives first. CRDTs do not fit every domain — inventory reservations and financial balances still require transactional invariants.',
    code: `import { G_COUNTER_V1 } from '@synclab/sdk/crdt';
const merged = G_COUNTER_V1.merge(stateA, stateB);`,
    codeKind: 'executable',
    internals:
      'Verified exports in @synclab/sdk/crdt: G_COUNTER_V1, PN_COUNTER_V1, G_SET_V1, OR_SET_V1, LWW_REGISTER_V1, and CRDT_MAP_V1 (plus factories createGCounterType, createPNCounterType, createGSetType, createORSetType). All six originate in @synclab/algorithms.',
    caveat:
      'Durable SQLite and PostgreSQL sync in @synclab/sdk does not automatically synchronize CRDT states yet.',
    related: [{ label: 'CRDT Studio', to: '/crdt' }],
  },
  {
    id: 'logical-clocks',
    title: 'Logical clocks & causality',
    category: 'Distributed systems',
    scopeTitle: '@synclab/algorithms & Causality Studio',
    scopeNote:
      'Lamport, Vector, and Hybrid Logical Clocks live in @synclab/algorithms. @synclab/sdk client records track integer local revisions.',
    explanation:
      'Laptop and phone wall clocks can drift forward or backward, so physical timestamps alone cannot prove which event happened before another. Logical clocks capture causal "happened-before" relationships between distributed events.',
    example:
      'If Device A’s clock runs five minutes slow, a naive timestamp comparison can wrongly claim Edit A happened before Edit B when both were actually made concurrently. Vector clocks detect that concurrency explicitly; Lamport clocks alone cannot tell concurrent events apart.',
    code: `import {
  tickLamport,
  observeLamport,
  compareVectorClocks,
  tickHlc,
} from '@synclab/algorithms';`,
    codeKind: 'conceptual',
    internals:
      'Implemented in @synclab/algorithms: Lamport clocks (createLamportClock, tickLamport, observeLamport), sparse Vector Clocks (compareVectorClocks, mergeVectorClocks), and Hybrid Logical Clocks (tickHlc, observeHlc, compareHlcTimestamps). @synclab/sdk client records currently store integer revisions, not vector clocks.',
    related: [{ label: 'Causality Studio', to: '/causality' }],
  },
  {
    id: 'merkle',
    title: 'Merkle trees & convergence',
    category: 'Distributed systems',
    scopeTitle: '@synclab/algorithms & Convergence Studio',
    scopeNote:
      'Hierarchical Merkle trees live in @synclab/algorithms. @synclab/sdk exposes a flat SHA-256 collection manifest.',
    explanation:
      'A Merkle tree organizes record hashes into hierarchical branches under a single root hash. Two replicas compare roots first: if they match, their states are equivalent under that snapshot; if they differ, only the mismatched branches need inspection.',
    example:
      'Instead of transferring all 10,000 rows to find one edited task, two quiet replicas compare root hashes and descend only through the single divergent range partition.',
    code: `import { buildMerkleTree, compareMerkleTrees } from '@synclab/algorithms';`,
    codeKind: 'conceptual',
    internals:
      'Canonical JSON serialization and domain-separated SHA-256 hashing feed buildMerkleTree() and compareMerkleTrees() in @synclab/algorithms. Comparisons require compatible manifests and quiescent snapshot boundaries. Hash equivalence verifies matching stored state, not broader business correctness.',
    diagram: 'merkle',
    related: [{ label: 'Convergence Studio', to: '/convergence' }],
  },
];

const LEVELS: readonly { readonly id: LearningLevel; readonly label: string }[] = [
  { id: 'explanation', label: 'Explanation' },
  { id: 'example', label: 'Example' },
  { id: 'internals', label: 'Internals' },
];

function isValidLevel(v: string | null): v is LearningLevel {
  return v === 'explanation' || v === 'example' || v === 'internals';
}

function ConceptDiagram({ kind }: { readonly kind: DiagramKind }) {
  const uid = useId();

  if (kind === 'outbox') {
    return (
      <figure className="m-0 max-w-md pt-2">
        <svg
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
          viewBox="0 0 380 108"
          className="h-auto w-full"
        >
          <title id={`${uid}-t`}>Transactional outbox commit</title>
          <desc id={`${uid}-d`}>
            A single SQLite transaction atomically commits both the local record and its pending
            outbox operation, or rolls both back together.
          </desc>
          <rect
            x="6"
            y="8"
            width="368"
            height="92"
            rx="12"
            fill="var(--sidebar)"
            stroke="var(--border-strong)"
            strokeDasharray="4 3"
          />
          <text
            x="20"
            y="28"
            fontSize="11"
            fontFamily="var(--font-mono)"
            fill="var(--foreground-muted)"
          >
            Single SQLite transaction
          </text>
          <rect
            x="20"
            y="42"
            width="148"
            height="44"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <text
            x="94"
            y="62"
            textAnchor="middle"
            fontSize="12"
            fontWeight="600"
            fill="var(--foreground)"
          >
            Local record
          </text>
          <text
            x="94"
            y="77"
            textAnchor="middle"
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill="var(--foreground-muted)"
          >
            revision + 1
          </text>
          <text
            x="190"
            y="69"
            textAnchor="middle"
            fontSize="14"
            fontWeight="600"
            fill="var(--interactive-foreground)"
          >
            +
          </text>
          <rect
            x="212"
            y="42"
            width="148"
            height="44"
            rx="8"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <text
            x="286"
            y="62"
            textAnchor="middle"
            fontSize="12"
            fontWeight="600"
            fill="var(--foreground)"
          >
            Outbox entry
          </text>
          <text
            x="286"
            y="77"
            textAnchor="middle"
            fontSize="10"
            fontFamily="var(--font-mono)"
            fill="var(--foreground-muted)"
          >
            pending_sync
          </text>
        </svg>
      </figure>
    );
  }

  if (kind === 'circuit') {
    return (
      <figure className="m-0 max-w-md pt-2">
        <svg
          role="img"
          aria-labelledby={`${uid}-t ${uid}-d`}
          viewBox="0 0 380 100"
          className="h-auto w-full"
        >
          <title id={`${uid}-t`}>Circuit breaker state transitions</title>
          <desc id={`${uid}-d`}>
            Closed transitions to Open after 5 failures in 30 seconds; Open moves to Half-open after
            30 seconds to run 1 probe; 2 successes close the circuit.
          </desc>
          <defs>
            <marker
              id={`${uid}-arr`}
              viewBox="0 0 8 8"
              refX="6.5"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M1 1 6.5 4 1 7" fill="none" stroke="var(--foreground-muted)" strokeWidth="1.4" />
            </marker>
          </defs>
          <rect x="8" y="28" width="96" height="40" rx="20" fill="var(--card)" stroke="var(--success-border)" />
          <text x="56" y="52" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--foreground)">
            Closed
          </text>
          <rect x="142" y="28" width="96" height="40" rx="20" fill="var(--card)" stroke="var(--danger-border)" />
          <text x="190" y="52" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--foreground)">
            Open
          </text>
          <rect x="276" y="28" width="96" height="40" rx="20" fill="var(--card)" stroke="var(--warning-border)" />
          <text x="324" y="52" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--foreground)">
            Half-open
          </text>
          <line x1="104" y1="48" x2="140" y2="48" stroke="var(--foreground-muted)" strokeWidth="1.2" markerEnd={`url(#${uid}-arr)`} />
          <text x="122" y="21" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            5 fails / 30s
          </text>
          <line x1="238" y1="48" x2="274" y2="48" stroke="var(--foreground-muted)" strokeWidth="1.2" markerEnd={`url(#${uid}-arr)`} />
          <text x="256" y="21" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            30s wait
          </text>
          <path d="M324 68 C324 90 56 90 56 70" fill="none" stroke="var(--foreground-muted)" strokeWidth="1.2" markerEnd={`url(#${uid}-arr)`} />
          <text x="190" y="94" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            2 probe successes → Closed
          </text>
        </svg>
      </figure>
    );
  }

  return (
    <figure className="m-0 max-w-md pt-2">
      <svg
        role="img"
        aria-labelledby={`${uid}-t ${uid}-d`}
        viewBox="0 0 380 120"
        className="h-auto w-full"
      >
        <title id={`${uid}-t`}>Merkle hash branch comparison</title>
        <desc id={`${uid}-d`}>
          A mismatched root leads to checking two branches; the matching branch is skipped while the
          divergent branch identifies changed records.
        </desc>
        <line x1="190" y1="32" x2="96" y2="62" stroke="var(--border-strong)" strokeWidth="1.2" />
        <line x1="190" y1="32" x2="284" y2="62" stroke="var(--warning-border)" strokeWidth="1.4" />
        <rect x="138" y="8" width="104" height="28" rx="6" fill="var(--card)" stroke="var(--warning-border)" />
        <text x="190" y="26" textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="var(--foreground)">
          Root (diff)
        </text>
        <rect x="34" y="62" width="124" height="32" rx="6" fill="var(--card)" stroke="var(--success-border)" />
        <text x="96" y="82" textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="var(--success-foreground)">
          Branch A · match
        </text>
        <rect x="222" y="62" width="124" height="32" rx="6" fill="var(--card)" stroke="var(--warning-border)" />
        <text x="284" y="82" textAnchor="middle" fontSize="11" fontFamily="var(--font-mono)" fill="var(--warning-foreground)">
          Branch B · inspect
        </text>
        <text x="96" y="110" textAnchor="middle" fontSize="10" fill="var(--foreground-muted)">
          Skipped
        </text>
        <text x="284" y="110" textAnchor="middle" fontSize="10" fill="var(--foreground-muted)">
          Reconcile records
        </text>
      </svg>
    </figure>
  );
}

/**
 * Minimal, documentation-first Concept Explorer using one grouped Select,
 * underline learning-level Tabs, URL deep-linking, and zero nested cards.
 */
export function ProgressiveConcepts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const conceptParam = searchParams.get('concept');
  const levelParam = searchParams.get('level');

  const initialIdx = Math.max(
    0,
    CONCEPTS.findIndex((c) => c.id === conceptParam),
  );
  const selectedId = CONCEPTS[initialIdx]?.id ?? 'offline-first';
  const level: LearningLevel = isValidLevel(levelParam) ? levelParam : 'explanation';

  const [infoOpen, setInfoOpen] = useState(false);
  const pinnedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const cancelClose = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleClose = () => {
    if (pinnedRef.current) return;
    cancelClose();
    timerRef.current = window.setTimeout(() => {
      if (!pinnedRef.current) setInfoOpen(false);
    }, 140);
  };

  const handleInfoOpenChange = (next: boolean) => {
    cancelClose();
    setInfoOpen(next);
    pinnedRef.current = next;
  };

  const updateSelection = (nextConcept: string, nextLevel: LearningLevel) => {
    setInfoOpen(false);
    pinnedRef.current = false;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('concept', nextConcept);
        next.set('level', nextLevel);
        return next;
      },
      { replace: true },
    );
  };

  const concept = CONCEPTS[initialIdx];
  if (!concept) return null;

  const prevConcept = CONCEPTS[initialIdx - 1];
  const nextConcept = CONCEPTS[initialIdx + 1];

  return (
    <section
      id="progressive-concepts"
      className="min-w-0 space-y-5 border-t border-[var(--border)] pt-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="sdk-heading">Concept explorer</h2>
        <div className="w-full sm:w-64">
          <Select
            aria-label="Choose a concept"
            value={selectedId}
            onValueChange={(nextId) => updateSelection(nextId, level)}
            options={CONCEPTS.map((c) => ({
              value: c.id,
              label: c.title,
              group: c.category,
            }))}
          />
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-1.5">
          <h3 className="text-xl font-bold tracking-tight text-[var(--foreground)]">
            {concept.title}
          </h3>
          <Popover open={infoOpen} onOpenChange={handleInfoOpenChange} modal={false}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`${concept.title} implementation scope`}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'touch') return;
                  cancelClose();
                  setInfoOpen(true);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'touch') return;
                  scheduleClose();
                }}
                onFocus={(e) => {
                  try {
                    if (e.currentTarget.matches(':focus-visible')) {
                      cancelClose();
                      setInfoOpen(true);
                    }
                  } catch {
                    cancelClose();
                    setInfoOpen(true);
                  }
                }}
                onBlur={scheduleClose}
                onClick={(e) => {
                  if (infoOpen && !pinnedRef.current) {
                    e.preventDefault();
                    pinnedRef.current = true;
                    setInfoOpen(true);
                  }
                }}
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="info" size={14} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={6} className="w-64 p-3">
              <div
                className="space-y-1 text-xs leading-relaxed"
                onPointerEnter={(e) => {
                  if (e.pointerType === 'touch') return;
                  cancelClose();
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'touch') return;
                  scheduleClose();
                }}
              >
                <p className="font-semibold text-[var(--foreground)]">{concept.scopeTitle}</p>
                <p className="text-[var(--foreground-muted)]">{concept.scopeNote}</p>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <Tabs
          value={level}
          onValueChange={(next) => {
            if (isValidLevel(next)) updateSelection(selectedId, next);
          }}
        >
          <TabsList variant="underline" aria-label="Learning level" className="sdk-tabs-inline">
            {LEVELS.map((l) => (
              <TabsTrigger key={l.id} value={l.id}>
                {l.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="explanation" className="space-y-3 pt-4">
            <p className="max-w-[68ch] text-[15px] leading-relaxed text-[var(--foreground)]">
              {concept.explanation}
            </p>
            {concept.diagram && <ConceptDiagram kind={concept.diagram} />}
          </TabsContent>

          <TabsContent value="example" className="space-y-3 pt-4">
            <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--foreground-secondary)]">
              {concept.example}
            </p>
            {concept.code && (
              <div className="relative min-w-0">
                <CodeBlock
                  language="ts"
                  code={concept.code}
                  compact
                  allowCopy={false}
                  className="[&_pre]:pr-11"
                />
                <CopyIconButton
                  value={concept.code}
                  ariaLabel="Copy example code"
                  className="absolute top-2 right-2 z-10"
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="internals" className="space-y-3 pt-4">
            <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--foreground-secondary)]">
              {concept.internals}
            </p>
            {concept.caveat && (
              <p className="max-w-[68ch] text-xs leading-relaxed text-[var(--warning-foreground)]">
                {concept.caveat}
              </p>
            )}
            {concept.diagram && <ConceptDiagram kind={concept.diagram} />}
          </TabsContent>
        </Tabs>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs">
          {concept.related.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex items-center gap-1 font-medium text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)] hover:underline underline-offset-4"
            >
              {item.label}
              <Icon name="arrowRight" size={12} />
            </Link>
          ))}
        </div>
      </div>

      <nav
        aria-label="Concept navigation"
        className="flex flex-nowrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3"
      >
        <Button
          size="sm"
          variant="ghost"
          disabled={!prevConcept}
          onClick={() => prevConcept && updateSelection(prevConcept.id, level)}
        >
          <Icon name="arrowLeft" size={14} />
          Previous
        </Button>

        <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
          {initialIdx + 1} / {CONCEPTS.length}
        </span>

        <Button
          size="sm"
          variant="ghost"
          disabled={!nextConcept}
          onClick={() => nextConcept && updateSelection(nextConcept.id, level)}
        >
          Next
          <Icon name="arrowRight" size={14} />
        </Button>
      </nav>
    </section>
  );
}
