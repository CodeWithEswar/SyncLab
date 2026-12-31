import type { SyncLabIconName } from '@synclab/ui';
import { REACT_HOOK_REGISTRY } from '@synclab/react';
import { SDK_ERROR_CODES, SDK_ERROR_METADATA, SDK_METHOD_REGISTRY } from '@synclab/sdk';
import {
  DOCS_CLI_COMMANDS,
  DOCS_GLOSSARY,
  DOCS_GUARANTEES,
  DOCS_HOME_HEADINGS,
  PUBLISHED_ARTICLES_BY_ID,
} from './docs-published';
import type {
  DocsCoverageSummary,
  DocsExternalNavItem,
  DocsGroup,
  DocsInternalNavItem,
  DocsPageStatus,
  DocsRouteAlias,
  DocsSearchEntry,
  DocsSectionId,
  FeatureStatus,
} from './docs-types';
import {
  DOCS_VISIBILITY,
  isPageVisibleInPagination,
  isPageVisibleInSearch,
  type DocsVisibilityConfig,
} from './docs-visibility';

export * from './docs-types';
export { DOCS_CLI_COMMANDS, DOCS_GLOSSARY, DOCS_GUARANTEES, DOCS_HOME_HEADINGS };
export { DOCS_VISIBILITY };

export const DOCS_GITHUB_REPO = 'https://github.com/CodeWithEswar/SyncLab';
export const DOCS_ISSUES_URL = `${DOCS_GITHUB_REPO}/issues`;
export const DOCS_CONTRIBUTING_URL = `${DOCS_GITHUB_REPO}/blob/main/CONTRIBUTING.md`;
export const DOCS_CHANGELOG_URL = `${DOCS_GITHUB_REPO}/blob/main/CHANGELOG.md`;

export interface DocsSectionMeta {
  readonly id: DocsSectionId;
  readonly label: string;
  readonly icon: SyncLabIconName;
  readonly to: string;
}

export const DOCS_SECTIONS: readonly DocsSectionMeta[] = [
  { id: 'home', label: 'Start', icon: 'book', to: '/docs' },
  { id: 'guides', label: 'Concepts', icon: 'syncArrows', to: '/docs/concepts/synchronization' },
  { id: 'sdk', label: 'SDK', icon: 'package', to: '/docs/sdk/typescript-sdk' },
  { id: 'academy', label: 'Academy', icon: 'workflow', to: '/docs/algorithms/lamport-clocks' },
  {
    id: 'security',
    label: 'Security',
    icon: 'shield',
    to: '/docs/reliability/guarantees-and-limits',
  },
  { id: 'resources', label: 'Glossary', icon: 'layers', to: '/docs/resources/glossary' },
];

function page(cfg: {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  readonly description: string;
  readonly categoryId: string;
  readonly category: string;
  readonly section: DocsSectionId;
  readonly icon: SyncLabIconName;
  readonly phase: string;
  readonly status?: DocsPageStatus;
  readonly featureStatus?: FeatureStatus;
  readonly keywords?: readonly string[];
  readonly aliases?: readonly string[];
  readonly relatedIds?: readonly string[];
}): DocsInternalNavItem {
  const publishedData = PUBLISHED_ARTICLES_BY_ID[cfg.id];
  const isPublished = cfg.status === 'published' || Boolean(publishedData);
  const slug = cfg.path === '/docs' ? 'docs-home' : cfg.path.replace(/^\/docs\//, '');
  return {
    kind: 'page',
    id: cfg.id,
    title: cfg.title,
    path: cfg.path,
    slug,
    description: cfg.description,
    categoryId: cfg.categoryId,
    category: cfg.category,
    section: cfg.section,
    icon: cfg.icon,
    status: isPublished ? 'published' : (cfg.status ?? 'planned'),
    featureStatus: cfg.featureStatus ?? (isPublished ? 'implemented' : 'unverified'),
    phase: cfg.phase,
    badges: publishedData?.badges ?? [],
    keywords: cfg.keywords ?? [],
    ...(cfg.aliases ? { aliases: cfg.aliases } : {}),
    ...(cfg.relatedIds ? { relatedIds: cfg.relatedIds } : {}),
    headings: publishedData?.headings ?? [],
    content: publishedData?.content ?? [],
    ...(publishedData?.sourceFile ? { sourceFile: publishedData.sourceFile } : {}),
  };
}

function ext(cfg: Omit<DocsExternalNavItem, 'kind'>): DocsExternalNavItem {
  return { kind: 'external', ...cfg };
}

/**
 * Authoritative SyncLab Documentation Master Registry (Phase 00).
 * 12 categories · 109 destinations (106 internal routes + 3 verified external links).
 */
export const DOCS_GROUPS: readonly DocsGroup[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    phase: 'Phase 01',
    section: 'home',
    defaultExpanded: true,
    items: [
      page({
        id: 'introduction',
        title: 'Introduction',
        path: '/docs',
        description:
          'Build, test, and understand resilient offline-first applications with SyncLab.',
        categoryId: 'getting-started',
        category: 'Getting started',
        section: 'home',
        icon: 'book',
        phase: '01.01',
        featureStatus: 'implemented',
        keywords: ['synclab', 'overview', 'offline-first', 'distributed systems'],
      }),
      page({
        id: 'quickstart',
        title: 'Quickstart',
        path: '/docs/getting-started/quickstart',
        description:
          'Run your first synchronization workflow and learn how SyncLab handles offline changes, pending operations, and network recovery.',
        categoryId: 'getting-started',
        category: 'Getting started',
        section: 'home',
        icon: 'rocket',
        phase: '01.02',
        featureStatus: 'implemented',
        aliases: ['/docs/getting-started/quick-start'],
        keywords: [
          'quickstart',
          'getting started',
          'first synchronization',
          'workspace',
          'devices',
          'offline mode',
          'isolate',
          'pending operations',
          'outbox',
          'reconnection',
          'recovery',
          'replica state',
        ],
      }),
      page({
        id: 'installation',
        title: 'Installation',
        path: '/docs/getting-started/installation',
        description:
          'Set up your local development environment, configure the required services, and run SyncLab from source.',
        categoryId: 'getting-started',
        category: 'Getting started',
        section: 'home',
        icon: 'package',
        phase: '01.03',
        featureStatus: 'implemented',
        keywords: [
          'installation',
          'local development',
          'node.js',
          'pnpm',
          'git',
          'dependencies',
          'environment variables',
          'supabase',
          'postgresql',
          'database migrations',
          'local persistence',
          'sqlite',
          'build',
          'troubleshooting',
        ],
      }),
      page({
        id: 'project-structure',
        title: 'Project structure',
        path: '/docs/getting-started/project-structure',
        description:
          'Explore the SyncLab repository, understand its application and package boundaries, and learn where to make changes.',
        categoryId: 'getting-started',
        category: 'Getting started',
        section: 'home',
        icon: 'folder',
        phase: '01.04',
        featureStatus: 'implemented',
        keywords: [
          'project structure',
          'repository',
          'monorepo',
          'workspace',
          'packages',
          'core',
          'protocol',
          'sdk',
          'react',
          'supabase',
          'testing',
          'boundaries',
        ],
        relatedIds: ['introduction', 'installation'],
      }),
      page({
        id: 'first-simulation',
        title: 'Your first simulation',
        path: '/docs/getting-started/first-simulation',
        description:
          'Run a realistic synchronization experiment involving offline changes, lost responses, concurrent updates, conflict resolution, and recovery.',
        categoryId: 'getting-started',
        category: 'Getting started',
        section: 'home',
        icon: 'play',
        phase: '01.05',
        featureStatus: 'implemented',
        keywords: [
          'simulation',
          'first simulation',
          'offline synchronization',
          'network failure',
          'lost response',
          'duplicate',
          'idempotency',
          'concurrent updates',
          'conflict resolution',
          'merkle',
          'convergence',
          'recovery',
        ],
        relatedIds: ['quickstart', 'offline-synchronization'],
      }),
    ],
  },
  {
    id: 'core-concepts',
    title: 'Core concepts',
    phase: 'Phase 02',
    section: 'guides',
    defaultExpanded: false,
    items: [
      page({
        id: 'offline-first',
        title: 'Offline-first architecture',
        path: '/docs/concepts/offline-first',
        description:
          'Understand the architectural principles behind offline-first applications, local state, synchronization, and distributed data reconciliation.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'layers',
        phase: '02.01',
        featureStatus: 'implemented',
        keywords: [
          'offline-first',
          'architecture',
          'local state',
          'remote state',
          'persistence',
          'operation queue',
          'network independence',
          'synchronization',
          'reconciliation',
          'conflict resolution',
          'replica divergence',
          'consistency',
          'convergence',
          'failure recovery',
        ],
        relatedIds: ['offline-synchronization', 'local-persistence'],
      }),
      page({
        id: 'offline-synchronization',
        title: 'Offline synchronization',
        path: '/docs/concepts/synchronization',
        description:
          'Atomic local SQLite transactions, durable outbox retries, and pull checkpoints.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'syncArrows',
        phase: '02.02',
        featureStatus: 'implemented',
        aliases: ['/docs/concepts/offline-synchronization'],
        keywords: [
          'sync',
          'synchronization',
          'replica',
          'transport',
          'push',
          'pull',
          'acknowledgement',
          'reconciliation',
          'retry',
          'duplicate delivery',
          'outbox',
          'inbox',
          'checkpoint',
          'at-least-once',
        ],
      }),
      page({
        id: 'local-persistence',
        title: 'Local persistence',
        path: '/docs/concepts/local-persistence',
        description:
          'Understand how SyncLab stores local application state, pending operations, and synchronization metadata.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'database',
        phase: '02.03',
        featureStatus: 'implemented',
        keywords: [
          'storage',
          'persistence',
          'durability',
          'sqlite',
          'opfs',
          'adapter',
          'hydration',
          'transaction',
          'recovery',
          'migration',
          'local state',
        ],
      }),
      page({
        id: 'operation-lifecycle',
        title: 'Operation lifecycle',
        path: '/docs/concepts/operation-lifecycle',
        description:
          'Understand how synchronization operations are created, processed, retried, acknowledged, and reconciled in SyncLab.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'workflow',
        phase: '02.04',
        featureStatus: 'implemented',
        keywords: [
          'operation',
          'operation identity',
          'state transition',
          'validation',
          'queue',
          'processing',
          'acknowledgement',
          'retry',
          'finalization',
          'dead_letter',
          'outcome_unknown',
        ],
        relatedIds: ['offline-synchronization', 'idempotency'],
      }),
      page({
        id: 'operation-queues',
        title: 'Operation queues',
        path: '/docs/concepts/operation-queues',
        description:
          'Understand how SyncLab retains, orders, leases, schedules, retries, and bounds pending synchronization operations.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'queue',
        phase: '02.05',
        featureStatus: 'implemented',
        keywords: [
          'queue',
          'pending operation',
          'fifo',
          'ordering',
          'scheduling',
          'retry',
          'backpressure',
          'batch processing',
          'fencing token',
          'queue persistence',
        ],
      }),
      page({
        id: 'push-pull-sync',
        title: 'Push and pull synchronization',
        path: '/docs/concepts/push-pull-synchronization',
        description:
          'Understand how SyncLab exchanges outgoing operation batches and pulls incremental remote changes using scoped decimal sequence cursors.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'syncArrows',
        phase: '02.06',
        featureStatus: 'implemented',
        keywords: [
          'push',
          'pull',
          'synchronization protocol',
          'cursor',
          'checkpoint',
          'pagination',
          'acknowledgement',
          'incremental synchronization',
          'transport',
        ],
      }),
      page({
        id: 'conflict-resolution',
        title: 'Conflict resolution',
        path: '/docs/concepts/conflict-resolution',
        description:
          'Understand how SyncLab detects and reconciles independent changes across distributed replicas.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'conflict',
        phase: '02.07',
        featureStatus: 'implemented',
        keywords: [
          'conflict',
          'concurrent updates',
          'causality',
          'logical clocks',
          'last-write-wins',
          'crdt',
          'merge',
          'tie-breaking',
          'reconciliation',
          'convergence',
        ],
      }),
      page({
        id: 'idempotency',
        title: 'Idempotency',
        path: '/docs/algorithms/idempotency',
        description:
          'Understand how SyncLab handles repeated operation delivery, canonical SHA-256 fingerprinting, receipt deduplication, and safe synchronization retries.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'check',
        phase: '02.08',
        featureStatus: 'implemented',
        aliases: ['/docs/concepts/idempotency'],
        keywords: [
          'idempotency',
          'duplicate operation',
          'deduplication',
          'operation identity',
          'idempotency key',
          'safe retry',
          'lost acknowledgement',
          'exactly-once processing',
          'atomic processing',
          'fingerprint',
          'sha-256',
          'duplicate',
        ],
      }),
      page({
        id: 'replica-convergence',
        title: 'Replica convergence',
        path: '/docs/algorithms/convergence',
        description:
          'Understand how SyncLab reconciles distributed replica state and verifies convergence under defined quiescence assumptions.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'convergence',
        phase: '02.09',
        featureStatus: 'implemented',
        aliases: ['/docs/concepts/replica-convergence'],
        keywords: [
          'replica',
          'convergence',
          'divergence',
          'state equivalence',
          'crdt',
          'merge',
          'reconciliation',
          'quiescence',
          'state comparison',
          'strong eventual consistency',
          'merkle',
          'anti-entropy',
          'digest',
        ],
      }),
      page({
        id: 'consistency-models',
        title: 'Consistency models',
        path: '/docs/concepts/consistency-models',
        description:
          'Understand distributed consistency models, session guarantees, CAP trade-offs, and the exact consistency boundaries of SyncLab.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'hierarchy',
        phase: '02.10',
        featureStatus: 'educational',
        keywords: [
          'consistency',
          'linearizability',
          'sequential consistency',
          'causal consistency',
          'eventual consistency',
          'strong eventual consistency',
          'session guarantees',
          'read-your-writes',
          'cap theorem',
          'network partition',
        ],
      }),
      page({
        id: 'network-failures',
        title: 'Network failures',
        path: '/docs/concepts/network-failures',
        description:
          'Understand how SyncLab handles network interruptions, delayed communication, failed requests, retries, and synchronization recovery.',
        categoryId: 'core-concepts',
        category: 'Core concepts',
        section: 'guides',
        icon: 'networkOff',
        phase: '02.11',
        featureStatus: 'implemented',
        keywords: [
          'network failure',
          'offline',
          'disconnection',
          'network partition',
          'latency',
          'jitter',
          'packet loss',
          'timeout',
          'lost acknowledgement',
          'retry',
          'backoff',
          'duplicate delivery',
          'reconnection',
          'recovery',
          'failure injection',
          'chaos engineering',
          'dropped ack',
        ],
      }),
    ],
  },
  {
    id: 'architecture',
    title: 'Architecture',
    phase: 'Phase 03',
    section: 'guides',
    defaultExpanded: false,
    items: [
      page({
        id: 'system-overview',
        title: 'System overview',
        path: '/docs/architecture/system-overview',
        description: 'High-level monorepo boundaries across protocol, core, API, and web.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'layers',
        phase: '03.01',
        featureStatus: 'implemented',
        relatedIds: ['introduction', 'project-structure'],
      }),
      page({
        id: 'architecture-diagram',
        title: 'Architecture diagram',
        path: '/docs/architecture/architecture-diagram',
        description: 'Interactive system topology and trust-boundary diagrams.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'topology',
        phase: '03.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'sync-engine',
        title: 'Synchronization engine',
        path: '/docs/architecture/sync-engine',
        description: 'Framework-independent synchronization coordinator inside @synclab/core.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'workflow',
        phase: '03.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'client-architecture',
        title: 'Client architecture',
        path: '/docs/architecture/client-architecture',
        description: 'Browser Web Worker, SQLite adapter, and SDK state flow.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'device',
        phase: '03.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'server-architecture',
        title: 'Server architecture',
        path: '/docs/architecture/server-architecture',
        description: 'Fastify API boundaries, auth verification, and authoritative processing.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'storage',
        phase: '03.05',
        featureStatus: 'implemented',
      }),
      page({
        id: 'database-architecture',
        title: 'Database architecture',
        path: '/docs/architecture/database-architecture',
        description: 'PostgreSQL schema, composite tenant keys, receipts, and change log.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'database',
        phase: '03.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'sync-protocol',
        title: 'Synchronization protocol',
        path: '/docs/architecture/sync-protocol',
        description: 'Wire envelopes, version negotiation, and payload limits.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'code',
        phase: '03.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'data-flow',
        title: 'Data flow',
        path: '/docs/architecture/data-flow',
        description: 'End-to-end mutation, push, receipt, pull, and reconciliation flow.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'syncArrows',
        phase: '03.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'transaction-boundaries',
        title: 'Transaction boundaries',
        path: '/docs/architecture/transaction-boundaries',
        description: 'Atomic local SQLite commits and authoritative server transaction scopes.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'commit',
        phase: '03.09',
        featureStatus: 'implemented',
      }),
      page({
        id: 'design-decisions',
        title: 'Design decisions',
        path: '/docs/architecture/design-decisions',
        description: 'Architecture Decision Records (ADRs) and key trade-offs.',
        categoryId: 'architecture',
        category: 'Architecture',
        section: 'guides',
        icon: 'book',
        phase: '03.10',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'studios',
    title: 'Simulation & engineering studios',
    phase: 'Phase 04',
    section: 'guides',
    defaultExpanded: false,
    items: [
      page({
        id: 'simulation-overview',
        title: 'Simulation overview',
        path: '/docs/studios/overview',
        description: 'Overview of SyncLab interactive simulation and inspection studios.',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'apps',
        phase: '04.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-network-playground',
        title: 'Network Playground',
        path: '/docs/studios/network-playground',
        description: 'Interactive replica topology and fault injection playground (/playground).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'topology',
        phase: '04.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-devices',
        title: 'Device Studio',
        path: '/docs/studios/device-studio',
        description: 'Virtual replica lifecycle and isolation studio (/devices).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'device',
        phase: '04.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-datasets',
        title: 'Dataset Studio',
        path: '/docs/studios/dataset-studio',
        description: 'Structured schemas, synthetic workloads, and domain invariants (/datasets).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'database',
        phase: '04.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-sync',
        title: 'Sync Studio',
        path: '/docs/studios/sync-studio',
        description: 'Push/pull batch execution and acknowledgement inspection (/sync).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'syncArrows',
        phase: '04.05',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-chaos',
        title: 'Chaos Studio',
        path: '/docs/studios/chaos-studio',
        description: 'Declarative network and failure experiment scenarios (/chaos).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'chaos',
        phase: '04.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-conflicts',
        title: 'Conflict Studio',
        path: '/docs/studios/conflict-studio',
        description: 'Visual three-way diffing and resolution studio (/conflicts).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'conflict',
        phase: '04.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-recovery',
        title: 'Recovery Studio',
        path: '/docs/studios/recovery-studio',
        description: 'Crash journaling, retry recovery, and reconciliation (/recovery).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'recovery',
        phase: '04.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-crdt',
        title: 'CRDT Studio',
        path: '/docs/studios/crdt-studio',
        description: 'Interactive semilattice CRDT merge inspection (/crdt).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'layers',
        phase: '04.09',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-convergence',
        title: 'Convergence Studio',
        path: '/docs/studios/convergence-studio',
        description: 'Merkle manifest comparison and divergence studio (/convergence).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'convergence',
        phase: '04.10',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-time-machine',
        title: 'Time Machine',
        path: '/docs/studios/time-machine',
        description: 'Deterministic replay, snapshots, and timeline forks (/time-machine).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'replay',
        phase: '04.11',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-observability',
        title: 'Observability',
        path: '/docs/studios/observability',
        description: 'Metrics, tracing context, health status, and SLO views (/observability).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'activity',
        phase: '04.12',
        featureStatus: 'implemented',
      }),
      page({
        id: 'studio-benchmarks',
        title: 'Benchmark Studio',
        path: '/docs/studios/benchmark-studio',
        description: 'Seeded local microbenchmarks and latency distributions (/benchmarks).',
        categoryId: 'studios',
        category: 'Simulation & engineering studios',
        section: 'guides',
        icon: 'speed',
        phase: '04.13',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'developer-reference',
    title: 'Developer reference',
    phase: 'Phase 05',
    section: 'sdk',
    defaultExpanded: false,
    items: [
      page({
        id: 'sdk-overview',
        title: 'SDK overview',
        path: '/docs/reference/sdk',
        description: 'Package relationships and adapter architecture for SyncLab SDKs.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'book',
        phase: '05.01',
        featureStatus: 'experimental',
      }),
      page({
        id: 'typescript-sdk',
        title: 'TypeScript SDK',
        path: '/docs/sdk/typescript-sdk',
        description: 'Framework-independent client SDK methods derived from @synclab/sdk.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'package',
        phase: '05.02',
        featureStatus: 'experimental',
        aliases: ['/docs/sdk'],
      }),
      page({
        id: 'react-integration',
        title: 'React integration',
        path: '/docs/reference/react',
        description: 'Integrating SyncProvider and reactive stores safely in React 19.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'code',
        phase: '05.03',
        featureStatus: 'experimental',
      }),
      page({
        id: 'react-hooks',
        title: 'React hooks',
        path: '/docs/sdk/react-hooks',
        description: 'StrictMode-safe hooks powered by useSyncExternalStore.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'code',
        phase: '05.04',
        featureStatus: 'experimental',
        aliases: ['/docs/reference/react-hooks'],
      }),
      page({
        id: 'cli-reference',
        title: 'CLI reference',
        path: '/docs/cli/reference',
        description: 'Command registry, diagnostics, scaffolding, and local quality gates.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'terminal',
        phase: '05.05',
        featureStatus: 'implemented',
        aliases: ['/docs/reference/cli'],
      }),
      page({
        id: 'configuration',
        title: 'Configuration',
        path: '/docs/reference/configuration',
        description: 'Runtime, storage, transport, and CLI configuration schemas.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'settings',
        phase: '05.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'public-types',
        title: 'Public types',
        path: '/docs/reference/public-types',
        description: 'Shared TypeScript interfaces across @synclab/sdk and @synclab/protocol.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'code',
        phase: '05.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'events-subscriptions',
        title: 'Events and subscriptions',
        path: '/docs/reference/events',
        description: 'Typed client events, status listeners, and subscription lifecycle.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'activity',
        phase: '05.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'error-codes',
        title: 'Error codes',
        path: '/docs/reference/error-codes',
        description: 'Typed SDK error taxonomy and recovery actions from @synclab/sdk.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'warning',
        phase: '05.09',
        featureStatus: 'implemented',
      }),
      page({
        id: 'api-reference',
        title: 'API reference',
        path: '/docs/reference/api',
        description: 'HTTP synchronization endpoints, validation, and response envelopes.',
        categoryId: 'developer-reference',
        category: 'Developer reference',
        section: 'sdk',
        icon: 'globe',
        phase: '05.10',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'algorithm-academy',
    title: 'Algorithm Academy',
    phase: 'Phase 06',
    section: 'academy',
    defaultExpanded: false,
    items: [
      page({
        id: 'distributed-systems-intro',
        title: 'Introduction to distributed systems',
        path: '/docs/algorithms/introduction',
        description: 'Core concepts of partial failure, logical time, and eventual convergence.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'book',
        phase: '06.01',
        featureStatus: 'educational',
      }),
      page({
        id: 'lamport-clocks',
        title: 'Lamport logical clocks',
        path: '/docs/algorithms/lamport-clocks',
        description: 'Scalar causal timestamps with live @synclab/algorithms playground.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'clock',
        phase: '06.02',
        featureStatus: 'implemented',
        aliases: ['/docs/algorithms'],
      }),
      page({
        id: 'vector-clocks',
        title: 'Vector clocks',
        path: '/docs/algorithms/vector-clocks',
        description: 'Detect happens-before vs concurrency using sparse BigInt vector maps.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'hierarchy',
        phase: '06.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'hlc',
        title: 'Hybrid logical clocks',
        path: '/docs/algorithms/hybrid-logical-clocks',
        description: 'Combining physical wall time with logical tie-breakers safely.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'clock',
        phase: '06.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'version-vectors',
        title: 'Version vectors',
        path: '/docs/algorithms/version-vectors',
        description: 'Tracking replica update versions to detect divergent state.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'gitBranch' in {} ? 'conflict' : 'conflict',
        phase: '06.05',
        featureStatus: 'educational',
      }),
      page({
        id: 'crdt-fundamentals',
        title: 'CRDT fundamentals',
        path: '/docs/algorithms/crdts',
        description: 'State-based semilattice CRDTs and interactive PN-Counter playground.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'layers',
        phase: '06.06',
        featureStatus: 'implemented',
        aliases: ['/docs/algorithms/crdt-fundamentals'],
      }),
      page({
        id: 'g-counter',
        title: 'G-Counter',
        path: '/docs/algorithms/g-counter',
        description: 'Grow-only distributed counter using element-wise maximum merge.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'analytics',
        phase: '06.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'pn-counter',
        title: 'PN-Counter',
        path: '/docs/algorithms/pn-counter',
        description: 'Positive-negative counter composed from two G-Counters.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'analytics',
        phase: '06.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'g-set',
        title: 'G-Set',
        path: '/docs/algorithms/g-set',
        description: 'Grow-only set with union-based semilattice merge.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'layers',
        phase: '06.09',
        featureStatus: 'implemented',
      }),
      page({
        id: 'or-set',
        title: 'OR-Set',
        path: '/docs/algorithms/or-set',
        description: 'Observed-remove set handling concurrent adds and deletes via dot contexts.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'layers',
        phase: '06.10',
        featureStatus: 'implemented',
      }),
      page({
        id: 'lww-register',
        title: 'LWW register',
        path: '/docs/algorithms/lww-register',
        description: 'Last-write-wins register trade-offs and timestamp tie-breaking.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'commit',
        phase: '06.11',
        featureStatus: 'implemented',
      }),
      page({
        id: 'conflict-algorithms',
        title: 'Conflict resolution algorithms',
        path: '/docs/algorithms/conflict-resolution',
        description: 'Myers line diffing, structural JSON diff, and operation merging.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'merge',
        phase: '06.12',
        featureStatus: 'implemented',
      }),
      page({
        id: 'causal-ordering',
        title: 'Causal ordering',
        path: '/docs/algorithms/causal-ordering',
        description: 'Causal graphs, happens-before edges, and topological evaluation.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'workflow',
        phase: '06.13',
        featureStatus: 'implemented',
      }),
      page({
        id: 'convergence-algorithms',
        title: 'Convergence algorithms',
        path: '/docs/algorithms/convergence-algorithms',
        description: 'Merkle tree partitioning and set reconciliation algorithms.',
        categoryId: 'algorithm-academy',
        category: 'Algorithm Academy',
        section: 'academy',
        icon: 'convergence',
        phase: '06.14',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'guides',
    title: 'Guides',
    phase: 'Phase 07',
    section: 'guides',
    defaultExpanded: false,
    items: [
      page({
        id: 'guide-offline-app',
        title: 'Build an offline-first application',
        path: '/docs/guides/offline-first-application',
        description: 'Step-by-step guide to wiring local persistence and sync queues.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'rocket',
        phase: '07.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-multi-device',
        title: 'Synchronize multiple devices',
        path: '/docs/guides/synchronize-multiple-devices',
        description: 'Model independent replicas exchanging batched mutations.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'device',
        phase: '07.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-duplicates',
        title: 'Handle duplicate operations',
        path: '/docs/guides/handle-duplicate-operations',
        description: 'Test idempotency receipts and payload fingerprint checks.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'check',
        phase: '07.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-network-failures',
        title: 'Handle network failures',
        path: '/docs/guides/handle-network-failures',
        description: 'Simulate dropped ACKs, latency spikes, and partitions safely.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'networkOff',
        phase: '07.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-conflicts',
        title: 'Resolve concurrent changes',
        path: '/docs/guides/resolve-concurrent-changes',
        description: 'Configure merge policies and inspect overlapping field diffs.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'conflict',
        phase: '07.05',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-recovery',
        title: 'Recover interrupted synchronization',
        path: '/docs/guides/recover-interrupted-sync',
        description: 'Reconcile unknown outcomes and stale worker leases.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'recovery',
        phase: '07.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-history',
        title: 'Inspect synchronization history',
        path: '/docs/guides/inspect-sync-history',
        description: 'Trace operations, checkpoints, and timeline forks.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'replay',
        phase: '07.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-convergence',
        title: 'Test replica convergence',
        path: '/docs/guides/test-replica-convergence',
        description: 'Verify state equality using canonical fingerprints and Merkle trees.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'convergence',
        phase: '07.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'guide-chaos',
        title: 'Run chaos experiments',
        path: '/docs/guides/run-chaos-experiments',
        description: 'Author reproducible fault-injection scenarios with assertions.',
        categoryId: 'guides',
        category: 'Guides',
        section: 'guides',
        icon: 'chaos',
        phase: '07.09',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'reliability',
    title: 'Reliability',
    phase: 'Phase 08',
    section: 'security',
    defaultExpanded: false,
    items: [
      page({
        id: 'guarantees-and-limits',
        title: 'Guarantees & limits',
        path: '/docs/reliability/guarantees-and-limits',
        description: 'Honest matrix of verified guarantees and explicit non-claims.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'shield',
        phase: '08.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'delivery-semantics',
        title: 'Delivery semantics',
        path: '/docs/reliability/delivery-semantics',
        description: 'At-least-once delivery vs idempotent processing vs exactly-once myths.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'syncArrows',
        phase: '08.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'retry-strategies',
        title: 'Retry strategies',
        path: '/docs/reliability/retry-strategies',
        description: 'Exponential backoff, jitter strategies, and retry budgets.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'refresh',
        phase: '08.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'failure-models',
        title: 'Failure models',
        path: '/docs/reliability/failure-models',
        description: 'Client crashes, dropped ACKs, partitions, and clock skew.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'warning',
        phase: '08.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'recovery-mechanisms',
        title: 'Recovery mechanisms',
        path: '/docs/reliability/recovery-mechanisms',
        description: 'Execution journals, startup reconciliation, and generation fencing.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'recovery',
        phase: '08.05',
        featureStatus: 'implemented',
      }),
      page({
        id: 'data-consistency',
        title: 'Data consistency',
        path: '/docs/reliability/data-consistency',
        description: 'Invariants, divergence detection, and reconciliation policies.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'convergence',
        phase: '08.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'durability',
        title: 'Durability',
        path: '/docs/reliability/durability',
        description: 'Local SQLite persistence limits, quotas, and corruption recovery.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'storage',
        phase: '08.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'performance-scalability',
        title: 'Performance & scalability',
        path: '/docs/reliability/performance-and-scalability',
        description: 'Bounded caches, adaptive batching, and benchmark methodology.',
        categoryId: 'reliability',
        category: 'Reliability',
        section: 'security',
        icon: 'speed',
        phase: '08.08',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'security-isolation',
    title: 'Security & isolation',
    phase: 'Phase 09',
    section: 'security',
    defaultExpanded: false,
    items: [
      page({
        id: 'security-overview',
        title: 'Security overview',
        path: '/docs/security/guarantees',
        description: 'Public docs isolation, tenant boundaries, and safe error handling.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'shield',
        phase: '09.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'authentication',
        title: 'Authentication',
        path: '/docs/security/authentication',
        description: 'Supabase OAuth PKCE flow, session lifecycle, and callback validation.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'lock',
        phase: '09.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'authorization',
        title: 'Authorization',
        path: '/docs/security/authorization',
        description: 'Deny-by-default server authorization and BOLA/BFLA defenses.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'shield',
        phase: '09.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'roles-permissions',
        title: 'Roles & permissions',
        path: '/docs/security/roles-and-permissions',
        description: 'Shared RBAC permission contracts via @synclab/permissions.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'user',
        phase: '09.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'workspace-isolation',
        title: 'Workspace isolation',
        path: '/docs/security/workspace-isolation',
        description: 'Multi-tenant isolation across caches, queues, and guest sessions.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'layers',
        phase: '09.05',
        featureStatus: 'implemented',
      }),
      page({
        id: 'database-security',
        title: 'Database security',
        path: '/docs/security/database-security',
        description: 'Composite foreign keys, grants, and service-role boundaries.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'database',
        phase: '09.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'row-level-security',
        title: 'Row-level security',
        path: '/docs/security/row-level-security',
        description: 'PostgreSQL RLS policy enforcement across workspace-owned tables.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'lock',
        phase: '09.07',
        featureStatus: 'implemented',
      }),
      page({
        id: 'input-validation',
        title: 'Input validation',
        path: '/docs/security/input-validation',
        description: 'Strict Zod validation, JSON Pointer guards, and redaction rules.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'check',
        phase: '09.08',
        featureStatus: 'implemented',
      }),
      page({
        id: 'threat-model',
        title: 'Threat model',
        path: '/docs/security/threat-model',
        description: 'Documented trust boundaries, threats, mitigations, and non-goals.',
        categoryId: 'security-isolation',
        category: 'Security & isolation',
        section: 'security',
        icon: 'alert',
        phase: '09.09',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'testing-quality',
    title: 'Testing & quality',
    phase: 'Phase 10',
    section: 'security',
    defaultExpanded: false,
    items: [
      page({
        id: 'testing-overview',
        title: 'Testing overview',
        path: '/docs/testing/overview',
        description: 'Quality gates, verification philosophy, and honest test reporting.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'testTube',
        phase: '10.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'unit-testing',
        title: 'Unit testing',
        path: '/docs/testing/unit-testing',
        description: 'Running Vitest unit and algorithm correctness suites.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'testTube',
        phase: '10.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'integration-testing',
        title: 'Integration testing',
        path: '/docs/testing/integration-testing',
        description: 'Testing adapters, transactions, and cross-package contracts.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'workflow',
        phase: '10.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'e2e-testing',
        title: 'End-to-end testing',
        path: '/docs/testing/end-to-end-testing',
        description: 'Browser workflows, auth guards, and accessibility checks.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'globe',
        phase: '10.04',
        featureStatus: 'unverified',
      }),
      page({
        id: 'property-based-testing',
        title: 'Property-based testing',
        path: '/docs/testing/property-based-testing',
        description: 'Verifying CRDT commutativity, associativity, and idempotency laws.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'analytics',
        phase: '10.05',
        featureStatus: 'educational',
      }),
      page({
        id: 'fault-injection-testing',
        title: 'Fault injection testing',
        path: '/docs/testing/fault-injection-testing',
        description: 'Deterministic packet drop, duplication, and reorder testing.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'chaos',
        phase: '10.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'performance-benchmarks',
        title: 'Performance benchmarks',
        path: '/docs/testing/performance-benchmarks',
        description: 'Reproducible local benchmark execution and regression checks.',
        categoryId: 'testing-quality',
        category: 'Testing & quality',
        section: 'security',
        icon: 'speed',
        phase: '10.07',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'deployment-operations',
    title: 'Deployment & operations',
    phase: 'Phase 11',
    section: 'resources',
    defaultExpanded: false,
    items: [
      page({
        id: 'environment-config',
        title: 'Environment configuration',
        path: '/docs/deployment/environment-configuration',
        description: 'Safe client/server env schemas via @synclab/config.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'settings',
        phase: '11.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'local-development',
        title: 'Local development',
        path: '/docs/deployment/local-development',
        description: 'Running web, API, CLI, and quality gates locally.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'terminal',
        phase: '11.02',
        featureStatus: 'implemented',
      }),
      page({
        id: 'supabase-config',
        title: 'Supabase configuration',
        path: '/docs/deployment/supabase-configuration',
        description: 'OAuth redirect allowlists, RLS setup, and key separation.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'database',
        phase: '11.03',
        featureStatus: 'unverified',
      }),
      page({
        id: 'database-migrations',
        title: 'Database migrations',
        path: '/docs/deployment/database-migrations',
        description: 'Ordered PostgreSQL migration strategy and rollback safety.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'commit',
        phase: '11.04',
        featureStatus: 'implemented',
      }),
      page({
        id: 'deployment',
        title: 'Deployment',
        path: '/docs/deployment/deployment',
        description: 'Production build and deployment checklist (not yet publicly published).',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'rocket',
        phase: '11.05',
        featureStatus: 'planned',
      }),
      page({
        id: 'monitoring',
        title: 'Monitoring',
        path: '/docs/deployment/monitoring',
        description: 'Health endpoints, cardinality-safe metrics, and alerting.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'activity',
        phase: '11.06',
        featureStatus: 'implemented',
      }),
      page({
        id: 'troubleshooting',
        title: 'Troubleshooting',
        path: '/docs/deployment/troubleshooting',
        description: 'Diagnosing common local setup, sync, and build issues.',
        categoryId: 'deployment-operations',
        category: 'Deployment & operations',
        section: 'resources',
        icon: 'info',
        phase: '11.07',
        featureStatus: 'implemented',
      }),
    ],
  },
  {
    id: 'resources',
    title: 'Resources',
    phase: 'Phase 12',
    section: 'resources',
    defaultExpanded: false,
    items: [
      page({
        id: 'glossary',
        title: 'Glossary',
        path: '/docs/resources/glossary',
        description: 'Definitions for distributed systems and SyncLab terminology.',
        categoryId: 'resources',
        category: 'Resources',
        section: 'resources',
        icon: 'layers',
        phase: '12.01',
        featureStatus: 'implemented',
      }),
      page({
        id: 'faq',
        title: 'Frequently asked questions',
        path: '/docs/resources/faq',
        description: 'Common questions about offline-first architecture and SyncLab scope.',
        categoryId: 'resources',
        category: 'Resources',
        section: 'resources',
        icon: 'info',
        phase: '12.02',
        featureStatus: 'educational',
      }),
      page({
        id: 'changelog',
        title: 'Changelog',
        path: '/docs/resources/changelog',
        description: 'Current prerelease status and repository release notes.',
        categoryId: 'resources',
        category: 'Resources',
        section: 'resources',
        icon: 'clock',
        phase: '12.03',
        featureStatus: 'implemented',
      }),
      page({
        id: 'roadmap',
        title: 'Roadmap',
        path: '/docs/resources/roadmap',
        description: 'Documentation and platform milestones across upcoming phases.',
        categoryId: 'resources',
        category: 'Resources',
        section: 'resources',
        icon: 'analytics',
        phase: '12.04',
        featureStatus: 'planned',
      }),
      ext({
        id: 'contributing',
        title: 'Contributing',
        href: DOCS_CONTRIBUTING_URL,
        description: 'Repository contribution guidelines on GitHub.',
        categoryId: 'resources',
        category: 'Resources',
        icon: 'edit',
        keywords: ['contributing', 'pr', 'github'],
      }),
      ext({
        id: 'github',
        title: 'GitHub',
        href: DOCS_GITHUB_REPO,
        description: 'SyncLab source repository on GitHub.',
        categoryId: 'resources',
        category: 'Resources',
        icon: 'github',
        keywords: ['github', 'repo', 'source'],
      }),
      ext({
        id: 'report-issue',
        title: 'Report an issue',
        href: DOCS_ISSUES_URL,
        description: 'File a bug report or documentation issue on GitHub.',
        categoryId: 'resources',
        category: 'Resources',
        icon: 'alert',
        keywords: ['issue', 'bug', 'feedback'],
      }),
    ],
  },
];

/** Flat list of all internal documentation pages in approved reading order. */
export const DOCS_PAGES: readonly DocsInternalNavItem[] = DOCS_GROUPS.flatMap((group) =>
  group.items.filter((item): item is DocsInternalNavItem => item.kind === 'page'),
);

/** Backward-compatible alias for components importing DOCS_ARTICLES / DOCS_NAV_GROUPS. */
export type DocsArticle = DocsInternalNavItem;
export const DOCS_ARTICLES = DOCS_PAGES;
export const DOCS_NAV_GROUPS = DOCS_GROUPS;

/** Centralized route aliases derived straight from page metadata. */
export const DOCS_ROUTE_ALIASES: readonly DocsRouteAlias[] = DOCS_PAGES.flatMap((p) =>
  (p.aliases ?? []).map((from) => ({ from, to: p.path })),
);

function normalizeDocsPath(pathname: string): string {
  const cleaned = pathname.split('#')[0]?.split('?')[0]?.replace(/\/+$/, '') || '/docs';
  return cleaned;
}

/** Strict lookup returning null for unknown `/docs/*` routes so DocsNotFound renders honestly. */
export function findDocsPageByPath(pathname: string): DocsInternalNavItem | null {
  const normalized = normalizeDocsPath(pathname);
  return DOCS_PAGES.find((p) => p.path === normalized) ?? null;
}

/** Resolves route alias target if pathname matches a registered alias. */
export function resolveDocsAlias(pathname: string): string | null {
  const normalized = normalizeDocsPath(pathname);
  return DOCS_ROUTE_ALIASES.find((a) => a.from === normalized)?.to ?? null;
}

/** Backward-compatible lookup used by layout chrome (falls back to Introduction safely). */
export function findDocsArticle(pathname: string): DocsInternalNavItem {
  return (
    findDocsPageByPath(pathname) ??
    DOCS_PAGES[0] ?? {
      kind: 'page',
      id: 'introduction',
      title: 'Introduction',
      path: '/docs',
      slug: 'docs-home',
      description: 'Documentation home.',
      categoryId: 'getting-started',
      category: 'Getting started',
      section: 'home',
      icon: 'book',
      status: 'published',
      featureStatus: 'implemented',
      phase: '01.01',
      badges: [],
      keywords: [],
      headings: DOCS_HOME_HEADINGS,
      content: [],
    }
  );
}

export function getRelatedPublishedPages(
  pageItem: DocsInternalNavItem,
  limit = 4,
): readonly DocsInternalNavItem[] {
  const byId = new Map(DOCS_PAGES.map((p) => [p.id, p]));
  const explicit = (pageItem.relatedIds ?? [])
    .map((id) => byId.get(id))
    .filter((p): p is DocsInternalNavItem => Boolean(p && p.status === 'published'));
  if (explicit.length >= limit) return explicit.slice(0, limit);

  const sameCategory = DOCS_PAGES.filter(
    (p) =>
      p.id !== pageItem.id &&
      p.status === 'published' &&
      p.categoryId === pageItem.categoryId &&
      !explicit.some((e) => e.id === p.id),
  );
  const fallback = DOCS_PAGES.filter(
    (p) =>
      p.id !== pageItem.id &&
      p.status === 'published' &&
      !explicit.some((e) => e.id === p.id) &&
      !sameCategory.some((s) => s.id === p.id),
  );
  return [...explicit, ...sameCategory, ...fallback].slice(0, limit);
}

export function getDocsNeighbors(
  pathname: string,
  visibility: DocsVisibilityConfig = DOCS_VISIBILITY,
): {
  readonly prev: DocsInternalNavItem | null;
  readonly next: DocsInternalNavItem | null;
} {
  const current = findDocsPageByPath(pathname);
  if (!current) return { prev: null, next: null };
  const eligible = DOCS_PAGES.filter(
    (p) => p.id === current.id || isPageVisibleInPagination(p.status, visibility),
  );
  const idx = eligible.findIndex((p) => p.id === current.id);
  return {
    prev: idx > 0 ? (eligible[idx - 1] ?? null) : null,
    next: idx >= 0 && idx < eligible.length - 1 ? (eligible[idx + 1] ?? null) : null,
  };
}

export function getDocsCoverageSummary(): DocsCoverageSummary {
  const internalPages = DOCS_PAGES.length;
  const allItems = DOCS_GROUPS.flatMap((g) => g.items);
  return {
    totalCategories: DOCS_GROUPS.length,
    totalDestinations: allItems.length,
    internalPages,
    externalLinks: allItems.length - internalPages,
    published: DOCS_PAGES.filter((p) => p.status === 'published').length,
    draft: DOCS_PAGES.filter((p) => p.status === 'draft').length,
    planned: DOCS_PAGES.filter((p) => p.status === 'planned').length,
    archived: DOCS_PAGES.filter((p) => p.status === 'archived').length,
  };
}

export function articleToMarkdown(article: DocsInternalNavItem): string {
  const lines: string[] = [`# ${article.title}`, '', article.description, ''];
  for (const section of article.content) {
    lines.push(`${section.level === 2 ? '##' : '###'} ${section.heading}`, '');
    for (const p of section.body) {
      lines.push(p, '');
    }
    if (section.bullets) {
      for (const b of section.bullets) lines.push(`- ${b}`);
      lines.push('');
    }
    if (section.code) {
      lines.push(`\`\`\`${section.code.language}`, section.code.code, '```', '');
    }
  }
  return lines.join('\n').trim() + '\n';
}

export function buildPublicDocsSearchIndex(
  visibility: DocsVisibilityConfig = DOCS_VISIBILITY,
): readonly DocsSearchEntry[] {
  const pageEntries: DocsSearchEntry[] = DOCS_PAGES.filter((p) =>
    isPageVisibleInSearch(p.status, visibility),
  ).map((p) => ({
    id: `page:${p.id}`,
    title: p.title,
    description: p.description,
    category: p.status === 'planned' ? `${p.category} · Planned` : p.category,
    to: p.path,
    icon: p.icon,
    status: p.status,
  }));

  const introSectionEntries: DocsSearchEntry[] = DOCS_HOME_HEADINGS.map((heading) => ({
    id: `intro:${heading.id}`,
    title: heading.text,
    description: 'Introduction section covering SyncLab architecture and guarantees.',
    category: 'Introduction',
    to: `/docs#${heading.id}`,
    icon: 'book',
    status: 'published',
  }));

  const sdkEntries: DocsSearchEntry[] = SDK_METHOD_REGISTRY.map((m) => ({
    id: `sdk:${m.name}`,
    title: m.name,
    description: m.description,
    category: 'SDK Method',
    to: '/docs/sdk/typescript-sdk#sdk-methods',
    icon: 'package',
    status: 'published',
  }));

  const hookEntries: DocsSearchEntry[] = REACT_HOOK_REGISTRY.map((h) => ({
    id: `hook:${h.name}`,
    title: h.name,
    description: h.description,
    category: 'React Hook',
    to: '/docs/sdk/react-hooks#react-hooks-list',
    icon: 'code',
    status: 'published',
  }));

  const cliEntries: DocsSearchEntry[] = DOCS_CLI_COMMANDS.map((cmd) => ({
    id: `cli:${cmd.command}`,
    title: cmd.command,
    description: cmd.description,
    category: 'CLI Command',
    to: '/docs/cli/reference#cli-commands',
    icon: 'terminal',
    status: 'published',
  }));

  const errorEntries: DocsSearchEntry[] = SDK_ERROR_CODES.map((code) => ({
    id: `error:${code}`,
    title: code,
    description: SDK_ERROR_METADATA[code].recommendedAction,
    category: 'Error Code',
    to: '/docs/reference/error-codes#error-catalog',
    icon: 'alert',
    status: 'published',
  }));

  const glossaryEntries: DocsSearchEntry[] = DOCS_GLOSSARY.map((g) => ({
    id: `glossary:${g.term}`,
    title: g.term,
    description: g.def,
    category: 'Glossary',
    to: '/docs/resources/glossary#glossary-terms',
    icon: 'book',
    status: 'published',
  }));

  return [
    ...pageEntries,
    ...introSectionEntries,
    ...sdkEntries,
    ...hookEntries,
    ...cliEntries,
    ...errorEntries,
    ...glossaryEntries,
  ];
}

export interface DocsValidationIssue {
  readonly code: string;
  readonly message: string;
}

const CUSTOM_COMPONENT_PAGES = new Set([
  'introduction',
  'quickstart',
  'installation',
  'project-structure',
  'first-simulation',
  'offline-first',
  'offline-synchronization',
  'local-persistence',
  'operation-lifecycle',
  'operation-queues',
  'push-pull-sync',
  'conflict-resolution',
  'idempotency',
  'replica-convergence',
  'consistency-models',
  'network-failures',
]);

/** Validates registry integrity (IDs, slugs, paths, aliases, circular redirects, external URLs). */
export function validateDocsRegistry(): readonly DocsValidationIssue[] {
  const issues: DocsValidationIssue[] = [];
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();
  const seenSlugs = new Set<string>();
  const pagePaths = new Set(DOCS_PAGES.map((p) => p.path));

  for (const group of DOCS_GROUPS) {
    if (!group.title.trim()) {
      issues.push({ code: 'EMPTY_GROUP_TITLE', message: `Group "${group.id}" has no title.` });
    }
    for (const item of group.items) {
      if (seenIds.has(item.id)) {
        issues.push({ code: 'DUPLICATE_ID', message: `Duplicate item id "${item.id}".` });
      }
      seenIds.add(item.id);
      if (!item.title.trim()) {
        issues.push({ code: 'MISSING_TITLE', message: `Item "${item.id}" is missing a title.` });
      }
      if (!item.description.trim()) {
        issues.push({
          code: 'MISSING_DESCRIPTION',
          message: `Item "${item.id}" is missing a description.`,
        });
      }
      if (item.kind === 'external') {
        if (!/^https:\/\//.test(item.href)) {
          issues.push({
            code: 'INVALID_EXTERNAL_URL',
            message: `External item "${item.id}" must use https:// URL.`,
          });
        }
        continue;
      }
      if (!item.path.startsWith('/docs')) {
        issues.push({
          code: 'INVALID_PATH',
          message: `Internal item "${item.id}" path "${item.path}" must start with /docs.`,
        });
      }
      if (seenPaths.has(item.path)) {
        issues.push({ code: 'DUPLICATE_PATH', message: `Duplicate path "${item.path}".` });
      }
      seenPaths.add(item.path);
      if (seenSlugs.has(item.slug)) {
        issues.push({ code: 'DUPLICATE_SLUG', message: `Duplicate slug "${item.slug}".` });
      }
      seenSlugs.add(item.slug);
      if (
        item.status === 'published' &&
        !CUSTOM_COMPONENT_PAGES.has(item.id) &&
        item.content.length === 0
      ) {
        issues.push({
          code: 'EMPTY_PUBLISHED_PAGE',
          message: `Published page "${item.id}" has no content sections.`,
        });
      }
    }
  }

  const aliasMap = new Map<string, string>();
  for (const alias of DOCS_ROUTE_ALIASES) {
    if (alias.from === alias.to) {
      issues.push({
        code: 'CIRCULAR_ALIAS',
        message: `Alias "${alias.from}" points to itself.`,
      });
    }
    if (!pagePaths.has(alias.to)) {
      issues.push({
        code: 'BROKEN_ALIAS',
        message: `Alias "${alias.from}" targets missing page "${alias.to}".`,
      });
    }
    if (aliasMap.has(alias.from)) {
      issues.push({
        code: 'DUPLICATE_ALIAS',
        message: `Duplicate alias source "${alias.from}".`,
      });
    }
    aliasMap.set(alias.from, alias.to);
  }
  for (const [from, to] of aliasMap.entries()) {
    if (aliasMap.has(to)) {
      issues.push({
        code: 'CHAINED_ALIAS',
        message: `Alias "${from}" -> "${to}" chains through another alias.`,
      });
    }
  }

  return issues;
}

export type DocsBadgeTone = 'success' | 'info' | 'warning' | 'neutral' | 'conflict';

export interface DocsBadgeMeta {
  readonly tone: DocsBadgeTone;
  readonly icon: SyncLabIconName;
}

/** Semantic tone and Hugeicon pairing for documentation metadata chips. */
export function getDocsBadgeMeta(label: string): DocsBadgeMeta {
  const key = label.toLowerCase();
  if (key.includes('typescript')) return { tone: 'success', icon: 'code' };
  if (key.includes('browser')) return { tone: 'warning', icon: 'globe' };
  if (key.includes('node.js')) return { tone: 'success', icon: 'terminal' };
  if (key === 'pnpm') return { tone: 'warning', icon: 'package' };
  if (key === 'cli') return { tone: 'neutral', icon: 'terminal' };
  if (key.includes('@synclab/sdk')) return { tone: 'info', icon: 'package' };
  if (key.includes('@synclab/react') || key === 'react') return { tone: 'conflict', icon: 'code' };
  if (key === 'protocol') return { tone: 'info', icon: 'workflow' };
  if (key === 'sqlite') return { tone: 'warning', icon: 'database' };
  if (key === 'idempotent' || key === 'verified') return { tone: 'success', icon: 'check' };
  if (key === 'algorithms') return { tone: 'conflict', icon: 'workflow' };
  if (key === 'interactive') return { tone: 'info', icon: 'play' };
  if (key === 'merkle' || key === 'merge') return { tone: 'info', icon: 'layers' };
  if (key === 'resilience' || key === 'reliability') return { tone: 'success', icon: 'shield' };
  if (key === 'security') return { tone: 'success', icon: 'shield' };
  if (key === 'rls') return { tone: 'info', icon: 'lock' };
  if (key === 'multi-tenant') return { tone: 'warning', icon: 'layers' };
  if (key.includes('prerelease') || key.startsWith('v'))
    return { tone: 'neutral', icon: 'package' };
  return { tone: 'neutral', icon: 'book' };
}
