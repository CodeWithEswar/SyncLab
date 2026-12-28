import type { SyncLabIconName } from '@synclab/ui';

export interface LandingMetric {
  readonly value: string;
  readonly label: string;
  readonly detail: string;
}

export interface PipelineStage {
  readonly index: string;
  readonly title: string;
  readonly detail: string;
  readonly status: 'local' | 'transit' | 'authoritative';
}

export interface BentoCard {
  readonly id: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly href: string;
  readonly icon: SyncLabIconName;
  readonly span: 'wide' | 'normal';
  readonly metric: string;
}

export interface ArchitectureLayer {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly summary: string;
  readonly responsibilities: readonly string[];
  readonly boundaries: readonly string[];
  readonly packages: readonly string[];
}

export interface SolutionCard {
  readonly id: string;
  readonly title: string;
  readonly tagline: string;
  readonly challenge: string;
  readonly guarantee: string;
  readonly route: string;
  readonly icon: SyncLabIconName;
}

export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

/**
 * Verified repository engineering facts only (LANDING-004).
 * Zero fabricated stars, downloads, customer counts, testimonials, or uptime SLAs.
 */
export const VERIFIED_METRICS: readonly LandingMetric[] = [
  {
    value: '16',
    label: 'Workspace projects',
    detail: 'Strict package boundaries verified via check:boundaries',
  },
  {
    value: '57 / 57',
    label: 'Live PostgreSQL RLS tables',
    detail: 'Verified on Supabase across all 16 applied migrations',
  },
  {
    value: '3.27×',
    label: 'SQLite insert speedup',
    detail: '2,000 raw node:sqlite inserts: 14.35ms → 4.39ms (Phase 37)',
  },
  {
    value: '99.86%',
    label: 'Statement cache hit rate',
    detail: 'NodeSqliteAdapter median 64.41ms (2,198 hits / 3 misses)',
  },
];

export const FAILURE_MODES: readonly {
  readonly id: string;
  readonly title: string;
  readonly problem: string;
  readonly response: string;
  readonly tone: 'warning' | 'danger' | 'info' | 'neutral';
}[] = [
  {
    id: 'offline-writes',
    title: 'Disconnected local writes',
    problem:
      'Traditional request-first forms drop unsaved user edits whenever connectivity vanishes.',
    response:
      'Records, revision history, and immutable outbox operations share one atomic SQLite transaction.',
    tone: 'warning',
  },
  {
    id: 'lost-responses',
    title: 'Commit succeeded, ACK lost',
    problem:
      'The server commits stock 80 → 70, then the HTTP connection drops before the client hears back.',
    response:
      'Operations enter outcome_unknown and retry with the exact same ID to hit cached receipts.',
    tone: 'danger',
  },
  {
    id: 'duplicate-retries',
    title: 'At-least-once duplication',
    problem:
      'Automatic retries without server-side fingerprinting deduct balances or inventory twice.',
    response:
      'RFC 8785 canonical serialization + SHA-256 fingerprints reject mismatched replays cleanly.',
    tone: 'info',
  },
  {
    id: 'concurrent-edits',
    title: 'Silent last-write overwrites',
    problem:
      'Device A and Device B modify the same record offline; naive wall clocks hide real conflicts.',
    response:
      'Vector clocks & HLC detect concurrency, powering 3-way diffs and CRDT semilattice merges.',
    tone: 'neutral',
  },
];

export const SYNC_PIPELINE_STAGES: readonly PipelineStage[] = [
  {
    index: '01',
    title: 'Local Mutation',
    detail: 'Validated command updates SQLite row',
    status: 'local',
  },
  {
    index: '02',
    title: 'Atomic Outbox',
    detail: 'Operation queued in same commit',
    status: 'local',
  },
  { index: '03', title: 'Fenced Lease', detail: 'Worker claims batch with token', status: 'local' },
  {
    index: '04',
    title: 'Fault Transport',
    detail: 'Optional loss/latency/dup gate',
    status: 'transit',
  },
  { index: '05', title: 'Auth & Schema', detail: 'Fastify JWT, RBAC & Zod v4', status: 'transit' },
  {
    index: '06',
    title: 'Receipt Gate',
    detail: 'Fingerprint & idempotency check',
    status: 'authoritative',
  },
  {
    index: '07',
    title: 'PG Transaction',
    detail: 'RLS-scoped authoritative write',
    status: 'authoritative',
  },
  {
    index: '08',
    title: 'Change Log',
    detail: 'Commit-ordered pull cursor',
    status: 'authoritative',
  },
  {
    index: '09',
    title: 'Pull & Converge',
    detail: 'Checkpointed replica catch-up',
    status: 'local',
  },
];

export const BENTO_ECOSYSTEM: readonly BentoCard[] = [
  {
    id: 'playground',
    eyebrow: 'TOPOLOGY',
    title: 'Interactive Network Playground',
    description:
      'Drag virtual replicas across a React Flow canvas, sever links, trigger push/pull sync, and inspect live traffic frames.',
    href: '/playground',
    icon: 'topology',
    span: 'wide',
    metric: 'Lazy @xyflow/react chunk',
  },
  {
    id: 'devices',
    eyebrow: 'REPLICAS',
    title: 'Virtual Device Engine',
    description:
      'Isolated replica identity, lifecycle state machine, clone snapshots, and independent transport gates.',
    href: '/devices',
    icon: 'device',
    span: 'normal',
    metric: 'Independent SQLite DBs',
  },
  {
    id: 'datasets',
    eyebrow: 'DOMAINS',
    title: 'Dataset & Transaction Studio',
    description:
      'Dynamic schemas, inventory guards, double-entry ledgers, synthetic generators, and safe CSV export.',
    href: '/datasets',
    icon: 'database',
    span: 'normal',
    metric: '4 domain templates',
  },
  {
    id: 'operations',
    eyebrow: 'DEBUGGING',
    title: 'Operation & Queue Intelligence',
    description:
      'Trace op lifecycle transitions, inspect sanitized requests, manage dead-letter queues, and verify receipts.',
    href: '/operations',
    icon: 'queue',
    span: 'normal',
    metric: 'Allowlist redaction',
  },
  {
    id: 'observability',
    eyebrow: 'TELEMETRY',
    title: 'Observability & Benchmarks',
    description:
      'Bounded metric registries, W3C tracing hooks, SLO error budgets, Algorithm Arena, and regression gates.',
    href: '/benchmarks',
    icon: 'speed',
    span: 'wide',
    metric: 'Seeded microbenchmarks',
  },
];

export const ARCHITECTURE_LAYERS: readonly ArchitectureLayer[] = [
  {
    id: 'client',
    label: 'Client & Local DB',
    title: 'Offline-first runtime with zero network dependency',
    summary:
      'Each replica owns its local SQLite store, atomic mutation engine, durable outbox/inbox queues, and logical clocks.',
    responsibilities: [
      'Atomic record + version + outbox SQLite transactions',
      'Prepared statement cache (LRU max 64 entries)',
      'Lamport, Vector, and Hybrid Logical Clock maintenance',
      'Cross-tab coordination & crash recovery journaling',
    ],
    boundaries: [
      'Core engine never imports React, Fastify, or Supabase',
      'Browser persistence degrades transparently via capability checks',
    ],
    packages: ['@synclab/core', '@synclab/sqlite-adapter', '@synclab/react'],
  },
  {
    id: 'protocol',
    label: 'Protocol & Faults',
    title: 'Versioned operation envelopes with deterministic fingerprints',
    summary:
      'Changes move as validated, canonicalized operations through an interceptable transport boundary for chaos experiments.',
    responsibilities: [
      'Zod v4 runtime validation & bounded UTF-8 batching',
      'RFC 8785 JCS canonicalization & SHA-256 operation fingerprints',
      'Seeded fault injection: blackout, latency, jitter, loss, duplicates',
      'Exponential backoff, jitter, retry budgets & circuit breakers',
    ],
    boundaries: [
      'Fault engine cannot bypass server authorization or DB transactions',
      'Never mints new operation IDs when retrying uncertain deliveries',
    ],
    packages: ['@synclab/protocol', '@synclab/algorithms', '@synclab/sdk'],
  },
  {
    id: 'server',
    label: 'API & Authority',
    title: 'Defense-in-depth Fastify API and Supabase PostgreSQL',
    summary:
      'Authoritative writes validate identity, workspace membership, and idempotency receipts inside single PostgreSQL transactions.',
    responsibilities: [
      'Supabase Google OAuth PKCE & JWT verification middleware',
      'Four-role RBAC (Owner, Admin, Editor, Viewer) + deny-by-default',
      'Commit-safe change_log sequencing for incremental pulls',
      'PostgreSQL Row Level Security across all 57 public tables',
    ],
    boundaries: [
      'Service-role keys remain strictly server-side',
      'Composite tenant foreign keys prevent cross-workspace links',
    ],
    packages: ['@synclab/api', '@synclab/permissions', '@synclab/supabase'],
  },
  {
    id: 'tooling',
    label: 'DX & Verification',
    title: 'Composable SDK, CLI, documentation, and CI gates',
    summary:
      'The exact same synchronization contracts power the web studios, developer SDK, React hooks, and terminal automation.',
    responsibilities: [
      'Framework-independent @synclab/sdk with adapter & plugin host',
      'Headless @synclab/react hooks via useSyncExternalStore',
      'Typed @synclab/cli commands with JSON stdout & CI exit codes',
      'Property-based testing (fast-check) & 3-device WAL restart tests',
    ],
    boundaries: [
      'Packages remain prerelease (0.1.0-alpha.1, not published to npm)',
      'Every CI gate reports PASS, FAIL, BLOCKED, or NOT APPLICABLE honestly',
    ],
    packages: ['@synclab/cli', '@synclab/ui', 'apps/web'],
  },
];

export const REAL_WORLD_SOLUTIONS: readonly SolutionCard[] = [
  {
    id: 'inventory',
    title: 'Inventory & Warehouse',
    tagline: 'Concurrent sales without silent overselling',
    challenge: 'Two terminals sell offline from the same SKU stock while an ACK drops mid-flight.',
    guarantee:
      'Non-negative stock invariant checks + immutable op IDs prevent duplicate deductions.',
    route: '/examples',
    icon: 'package',
  },
  {
    id: 'tasks',
    title: 'Collaborative Tasks',
    tagline: 'Reactive offline collections via @synclab/react',
    challenge:
      'Teammates edit title, priority, and status independently across flaky mobile links.',
    guarantee:
      'Field-level merge combines non-overlapping edits while flagging genuine collisions.',
    route: '/react',
    icon: 'apps',
  },
  {
    id: 'ledger',
    title: 'Financial Ledger',
    tagline: 'Double-entry journals in exact minor units',
    challenge:
      'Retries after network timeouts risk posting duplicate transfers or unbalanced books.',
    guarantee:
      'Balanced debit/credit invariant + cached authoritative receipts guarantee single effect.',
    route: '/datasets',
    icon: 'shield',
  },
  {
    id: 'notes',
    title: 'Offline Notes',
    tagline: 'Version history and 3-way conflict inspection',
    challenge:
      'One device edits a note offline while another updates or tombstones the same record.',
    guarantee: 'Tombstone-aware detection preserves both versions for explicit human review.',
    route: '/conflicts',
    icon: 'edit',
  },
];

export const SDK_SNIPPET = `import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

const client = createSyncClient({
  workspaceId: 'ws_demo',
  projectId: 'proj_alpha',
  replicaId: 'device-a',
  storage: localSqliteAdapter,
  transport: httpTransportAdapter,
  collections: [tasks],
});

await client.initialize();
await client.start();
await client.collection('tasks').create({
  id: crypto.randomUUID(),
  title: 'Audit WAL recovery',
  completed: false,
});
await client.sync(); // push → receipts → incremental pull`;

export const DIFF_ORIGINAL_CONFIG = `const retryPolicy = {
  maxAttempts: 3,
  delay: 1000,
  strategy: 'fixed',
};`;

export const DIFF_MODIFIED_CONFIG = `const retryPolicy = {
  maxAttempts: 8,
  baseDelayMs: 500,
  strategy: 'exponential',
  jitter: 'full',
};`;

export const REACT_SNIPPET = `import { SyncProvider, useCollection, useSyncStatus } from '@synclab/react';

function TaskBoard() {
  const status = useSyncStatus();
  const { records, create } = useCollection<{ id: string; title: string }>('tasks');

  return (
    <section>
      <p>Pending operations: {status.pendingOperations}</p>
      <button onClick={() => create({ id: 't_102', title: 'Verify Merkle root' })}>
        Add offline task
      </button>
      <ul>{records.map((r) => <li key={r.id}>{r.title}</li>)}</ul>
    </section>
  );
}`;

export const CLI_SNIPPET = `# Check local runtime, config, SQLite, API reachability, and protocol compatibility
$ synclab doctor

# Inspect virtual replicas and pending outbox queues
$ synclab device list --json

# Run deterministic convergence verification after a chaos scenario
$ synclab verify convergence --strict`;

export const TECH_STACK: readonly {
  readonly category: string;
  readonly items: readonly string[];
}[] = [
  {
    category: 'Frontend',
    items: ['React 19', 'Vite 6', 'Tailwind CSS v4', '@xyflow/react', 'Radix UI'],
  },
  {
    category: 'Backend & DB',
    items: [
      'Fastify 5',
      'Supabase PostgreSQL',
      'Row Level Security',
      'node:sqlite WAL',
      'SQLite WASM',
    ],
  },
  {
    category: 'Correctness',
    items: ['TypeScript strict', 'Zod v4', 'RFC 8785 JCS', 'fast-check PBT', 'Vitest 4'],
  },
  {
    category: 'Ecosystem',
    items: ['pnpm monorepo', 'Turborepo', '@synclab/sdk', '@synclab/react', '@synclab/cli'],
  },
];

export const ENGINEERING_PRINCIPLES: readonly {
  readonly code: string;
  readonly title: string;
  readonly body: string;
}[] = [
  {
    code: '01',
    title: 'At-least-once + idempotency',
    body: 'Networks drop ACKs and duplicate packets. Correctness comes from immutable IDs, fingerprints, and transactional receipts — never mythical exactly-once transport.',
  },
  {
    code: '02',
    title: 'Explicit trust boundaries',
    body: 'Client guards improve UX. Real isolation lives in Fastify JWT/RBAC middleware, composite tenant foreign keys, and 57/57 RLS-enforced PostgreSQL tables.',
  },
  {
    code: '03',
    title: 'Honest verification gates',
    body: 'Uninstalled browsers or unconfigured cloud environments are marked BLOCKED — never hidden behind green checkmarks or fabricated metrics.',
  },
];

export const LANDING_FAQ: readonly FaqItem[] = [
  {
    id: 'prerelease',
    question: 'Is SyncLab v1.0 or production-deployed right now?',
    answer:
      'No. SyncLab is currently an evidence-driven 0.1.0-alpha.1 prerelease. The monorepo, interactive studios, and live Supabase schema (57/57 tables with RLS) are built and verified locally, while public cloud deployment, npm publishing, and real-browser Playwright CI remain scheduled and honestly marked as not yet deployed.',
  },
  {
    id: 'exactly-once',
    question: 'Does SyncLab guarantee exactly-once network delivery?',
    answer:
      'No — distributed networks over HTTP cannot guarantee exactly-once delivery. SyncLab assumes at-least-once delivery and enforces single authoritative database effects via immutable operation IDs, canonical SHA-256 fingerprints, and transactional receipts.',
  },
  {
    id: 'local-vs-cloud',
    question: 'What works offline or as a guest without configuring Supabase?',
    answer:
      'The landing page, Recruiter Tour, Documentation, Algorithm Academy, Network Playground, Conflict & CRDT studios, and local SQLite simulations run locally with zero cloud credentials. Cloud workspaces, team invitations, and member management remain protected behind Supabase Google OAuth and PostgreSQL RLS.',
  },
  {
    id: 'crdt-limits',
    question: 'Are CRDTs used for financial balances or inventory stock?',
    answer:
      'No. Standard PN-Counters can drop below zero under concurrent offline decrements without coordination. SyncLab explicitly reserves G/PN-Counters, OR-Sets, and LWW-Registers for safe commutative workloads, while enforcing transactional invariants for inventory and double-entry ledgers.',
  },
  {
    id: 'existing-projects',
    question: 'Can other TypeScript or React apps reuse the sync engine?',
    answer:
      'Yes — the synchronization core stays decoupled from React, Fastify, and Supabase. @synclab/sdk provides adapter interfaces and a plugin host, @synclab/react adds selective useSyncExternalStore hooks, and @synclab/cli automates diagnostics. All three packages are packed and tested locally ahead of npm release.',
  },
];
