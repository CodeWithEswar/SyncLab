import { REACT_HOOK_REGISTRY, REACT_SDK_VERSION } from '@synclab/react';
import sdkQuickStart from '../sdk/quick-start.ts?raw';
import { SDK_ERROR_CODES, SDK_VERSION } from '@synclab/sdk';
import type { DocsHeading, DocsInternalNavItem } from './docs-types';

export const DOCS_HOME_HEADINGS: readonly DocsHeading[] = [
  { id: 'what-is-synclab', text: 'What is SyncLab?', level: 2 },
  { id: 'why-synclab', text: 'Why SyncLab?', level: 2 },
  { id: 'how-it-works', text: 'How SyncLab works', level: 2 },
  { id: 'core-capabilities', text: 'Core capabilities', level: 2 },
  { id: 'explore-the-platform', text: 'Explore the platform', level: 2 },
  { id: 'who-is-it-for', text: 'Who is SyncLab for?', level: 2 },
  { id: 'scenario', text: 'Synchronization scenario', level: 2 },
  { id: 'build-with-synclab', text: 'Build with SyncLab', level: 2 },
  { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
  { id: 'security-and-isolation', text: 'Security and isolation', level: 2 },
  { id: 'project-status', text: 'Project status', level: 2 },
  { id: 'explore-documentation', text: 'Explore documentation', level: 2 },
  { id: 'next-steps', text: 'Next steps', level: 2 },
];

export const DOCS_GUARANTEES = [
  {
    topic: 'Network delivery',
    guarantee: 'At-least-once delivery with durable outbox retries',
    limitation: 'Never claims exactly-once network delivery (DOC-011).',
  },
  {
    topic: 'Authoritative effects',
    guarantee: 'Idempotent by immutable operationId + SHA-256 fingerprint',
    limitation: 'Guaranteed within documented receipt retention window (DOC-012).',
  },
  {
    topic: 'Local commit vs cloud',
    guarantee: 'Atomic record + outbox commit in local SQLite transaction',
    limitation: 'Local success never implies authoritative server acknowledgement (DOC-009).',
  },
  {
    topic: 'CRDTs vs invariants',
    guarantee: 'G/PN-Counter & G/OR-Set satisfy commutativity, associativity, idempotency',
    limitation: 'Convergence does not enforce nonnegative stock or ledger balance (DOC-015).',
  },
  {
    topic: 'Notes editing',
    guarantee: 'Conservative field-level three-way conflict detection',
    limitation: 'Not a real-time character-level sequence CRDT (DOC-013).',
  },
  {
    topic: 'Mobile adapters',
    guarantee: 'Architecture blueprint documented for Credo & Focus',
    limitation: 'Expo / native Android SQLite adapters not yet implemented.',
  },
] as const;

export const DOCS_GLOSSARY = [
  { term: 'Replica', def: 'Independent device installation owning local state, clock, and queue.' },
  { term: 'Outbox', def: 'Durable local queue storing pending outgoing mutations atomically.' },
  { term: 'Inbox', def: 'Staging store deduplicating incoming authoritative changes by sequence.' },
  { term: 'Checkpoint', def: 'Last durably applied authoritative change-log cursor.' },
  { term: 'Tombstone', def: 'Explicit deletion record preventing stale resurrection during sync.' },
  { term: 'Idempotency', def: 'Repeated delivery of the same operationId yields one effect.' },
  {
    term: 'Lamport Clock',
    def: 'Scalar logical clock consistent with causality; cannot detect concurrency alone.',
  },
  {
    term: 'Vector Clock',
    def: 'Per-replica counter map detecting happens-before vs concurrent events.',
  },
  { term: 'HLC', def: 'Hybrid Logical Clock blending physical time with logical tie-breakers.' },
  { term: 'CRDT', def: 'Conflict-free Replicated Data Type with semilattice merge convergence.' },
  {
    term: 'Merkle Tree',
    def: 'Domain-separated hash tree locating replica divergence efficiently.',
  },
  {
    term: 'Generation Fencing',
    def: 'Rejecting stale responses or abandoned worker leases after scope change.',
  },
] as const;

export interface DocsCliCommand {
  readonly command: string;
  readonly category: string;
  readonly description: string;
  readonly example: string;
}

/** Verified read-only mirror of apps/cli/src/contracts.ts (respects strict app boundaries). */
export const DOCS_CLI_COMMANDS: readonly DocsCliCommand[] = [
  {
    command: 'synclab doctor',
    category: 'setup',
    description: 'Read-only runtime, SDK, config, and infrastructure readiness checks.',
    example: 'synclab doctor --non-interactive --format json',
  },
  {
    command: 'synclab init <name>',
    category: 'setup',
    description: 'Scaffold a new project using real @synclab/sdk imports without secrets.',
    example: 'synclab init inventory-lab --template node --dry-run',
  },
  {
    command: 'synclab config validate',
    category: 'config',
    description: 'Validate synclab.config.json strictly against schemaVersion 1.',
    example: 'synclab config validate --config synclab.config.json',
  },
  {
    command: 'synclab config show',
    category: 'config',
    description: 'Display validated configuration with sensitive fields redacted.',
    example: 'synclab config show --format json',
  },
  {
    command: 'synclab device list',
    category: 'sync',
    description: 'Inspect local CLI-owned virtual devices (never fakes browser worker state).',
    example: 'synclab device list --format json',
  },
  {
    command: 'synclab sync run',
    category: 'sync',
    description:
      'Run a bounded push and pull against the registered tasks v1 project. This can write authoritative data.',
    example: 'synclab sync run --format json',
  },
  {
    command: 'synclab sync status',
    category: 'sync',
    description: 'Inspect local SQLite counts for a verified account when configured.',
    example: 'synclab sync status --format json',
  },
  {
    command: 'synclab auth status',
    category: 'config',
    description: 'Display authentication session state without printing tokens.',
    example: 'synclab auth status --format json',
  },
  {
    command: 'synclab benchmark run <id>',
    category: 'benchmark',
    description: 'Execute a bounded local microbenchmark using @synclab/core.',
    example: 'synclab benchmark run offline-recovery --operations 1000 --devices 3 --seed 42',
  },
  {
    command: 'synclab verify convergence',
    category: 'verify',
    description: 'Verify replica convergence; returns exit code 10 without live replicas.',
    example: 'synclab verify convergence --non-interactive --format json',
  },
  {
    command: 'synclab completion <shell>',
    category: 'utility',
    description: 'Print static shell completion script derived from the command registry.',
    example: 'synclab completion powershell',
  },
];

/**
 * Existing published documentation articles preserved intact during Phase 00.
 * Keyed by canonical page ID so the master navigation registry inherits real content.
 */
export const PUBLISHED_ARTICLES_BY_ID: Readonly<
  Record<string, Partial<DocsInternalNavItem> & Pick<DocsInternalNavItem, 'headings' | 'content'>>
> = {
  introduction: {
    badges: ['TypeScript', 'Local prerelease'],
    headings: DOCS_HOME_HEADINGS,
    content: [],
    sourceFile: 'apps/web/src/features/docs/DocsPortalPage.tsx',
  },
  quickstart: {
    badges: [],
    headings: [
      { id: 'what-you-will-accomplish', text: 'What you will accomplish', level: 2 },
      { id: 'prerequisites', text: 'Prerequisites', level: 2 },
      { id: 'run-your-first-workflow', text: 'Run your first synchronization workflow', level: 2 },
      { id: 'what-happened', text: 'What happened?', level: 2 },
      { id: 'troubleshooting', text: 'Troubleshooting', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'apps/web/src/features/devices/DeviceStudioPage.tsx',
    content: [],
  },
  installation: {
    badges: [],
    headings: [
      { id: 'system-requirements', text: 'System requirements', level: 2 },
      { id: 'prerequisites', text: 'Prerequisites', level: 2 },
      { id: 'supported-methods', text: 'Supported installation methods', level: 2 },
      { id: 'set-up-synclab', text: 'Set up SyncLab', level: 2 },
      { id: 'verify-installation', text: 'Verify your installation', level: 2 },
      { id: 'available-commands', text: 'Available commands', level: 2 },
      { id: 'troubleshooting', text: 'Troubleshooting', level: 2 },
      { id: 'updating-synclab', text: 'Updating SyncLab', level: 2 },
      { id: 'stopping-services', text: 'Stopping the development environment', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'package.json',
    content: [],
  },
  'project-structure': {
    badges: [],
    headings: [
      { id: 'repository-overview', text: 'Repository overview', level: 2 },
      { id: 'root-configuration-files', text: 'Root configuration files', level: 2 },
      { id: 'explore-source-files', text: 'Explore key source files', level: 2 },
      { id: 'package-responsibilities', text: 'Package responsibilities', level: 2 },
      { id: 'application-and-engine', text: 'Application & engine modules', level: 2 },
      { id: 'dependency-boundaries', text: 'Dependency boundaries', level: 2 },
      { id: 'testing-and-ci', text: 'Testing & CI infrastructure', level: 2 },
      { id: 'where-to-make-changes', text: 'Where should I make changes?', level: 2 },
      { id: 'inspect-locally', text: 'Inspect the repository locally', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'pnpm-workspace.yaml',
    content: [],
  },
  'first-simulation': {
    badges: [],
    headings: [
      { id: 'what-you-will-learn', text: 'What you will learn', level: 2 },
      { id: 'prerequisites', text: 'Prerequisites', level: 2 },
      { id: 'simulation-scenario', text: 'Simulation scenario', level: 2 },
      { id: 'run-the-simulation', text: 'Run the simulation', level: 2 },
      { id: 'optional-experiments', text: 'Optional network fault experiments', level: 2 },
      { id: 'what-happened', text: 'What happened?', level: 2 },
      { id: 'explore-implementation', text: 'Explore the implementation', level: 2 },
      { id: 'troubleshooting', text: 'Troubleshooting', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'apps/web/src/features/sync-studio/PushStudioPage.tsx',
    content: [],
  },
  'offline-first': {
    badges: [],
    headings: [
      { id: 'why-offline-first', text: 'Why offline-first architecture?', level: 2 },
      { id: 'traditional-vs-offline-first', text: 'Traditional vs. offline-first', level: 2 },
      { id: 'core-principles', text: 'Core principles', level: 2 },
      { id: 'local-and-remote-state', text: 'Local and remote state', level: 2 },
      { id: 'local-persistence', text: 'Local persistence', level: 2 },
      { id: 'operation-based-architecture', text: 'Operation-based architecture', level: 2 },
      { id: 'network-independence', text: 'Network independence', level: 2 },
      { id: 'synchronization-lifecycle', text: 'Synchronization lifecycle', level: 2 },
      { id: 'replica-divergence', text: 'Replica divergence', level: 2 },
      { id: 'conflict-handling', text: 'Conflict handling', level: 2 },
      { id: 'failure-recovery', text: 'Failure recovery', level: 2 },
      { id: 'consistency-and-convergence', text: 'Consistency and convergence', level: 2 },
      { id: 'architectural-trade-offs', text: 'Architectural trade-offs', level: 2 },
      { id: 'offline-first-in-synclab', text: 'Offline-first architecture in SyncLab', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'best-practices', text: 'Best practices', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/sdk/src/contracts.ts',
    content: [],
  },
  'offline-synchronization': {
    badges: [],
    headings: [
      { id: 'terminology', text: 'Synchronization terminology', level: 2 },
      { id: 'synchronization-models', text: 'Synchronization models', level: 2 },
      { id: 'push-pipeline', text: 'Synchronization lifecycle', level: 2 },
      {
        id: 'acknowledgements-and-duplicates',
        text: 'Acknowledgements and duplicate delivery',
        level: 2,
      },
      { id: 'ordering', text: 'Operation ordering', level: 2 },
      { id: 'failures-and-recovery', text: 'Failures and recovery', level: 2 },
      { id: 'example', text: 'Two-replica synchronization example', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/synchronization/coordinator.ts',
    content: [],
  },
  'conflict-resolution': {
    badges: [],
    headings: [
      { id: 'concurrent-example', text: 'Concurrent modification example', level: 2 },
      { id: 'strategies', text: 'Conflict-resolution strategies', level: 2 },
      { id: 'tie-breaking', text: 'Deterministic tie-breaking and causality', level: 2 },
      { id: 'duplicates-vs-conflicts', text: 'Duplicates vs. conflicts', level: 2 },
      { id: 'resolution-lifecycle', text: 'Resolution lifecycle', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/resolution/strategies.ts',
    content: [],
  },
  'operation-queues': {
    badges: [],
    headings: [
      { id: 'terminology', text: 'Queue terminology', level: 2 },
      { id: 'queue-ordering', text: 'Queue ordering and dependencies', level: 2 },
      { id: 'queue-states', text: 'Queue states and capacity accounting', level: 2 },
      { id: 'claiming-and-leasing', text: 'Claiming batches and fencing leases', level: 2 },
      { id: 'retry-scheduling', text: 'Retry scheduling and backoff', level: 2 },
      { id: 'failure-categories', text: 'Backpressure and failure categories', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/queues/engine.ts',
    content: [],
  },
  'push-pull-sync': {
    badges: [],
    headings: [
      { id: 'push-protocol', text: 'Push request and response contracts', level: 2 },
      { id: 'pull-and-cursors', text: 'Pull synchronization and scoped cursors', level: 2 },
      { id: 'protocol-limits', text: 'Protocol safety limits', level: 2 },
      { id: 'partial-failures', text: 'Partial failures and resync', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/synchronization/pull/pull-engine.ts',
    content: [],
  },
  'local-persistence': {
    badges: [],
    headings: [
      { id: 'memory-vs-persistent', text: 'In-memory vs. persistent storage', level: 2 },
      { id: 'storage-technologies', text: 'Storage technologies', level: 2 },
      { id: 'retained-data', text: 'What SyncLab persists locally', level: 2 },
      { id: 'initialization-lifecycle', text: 'Initialization and migration sequence', level: 2 },
      { id: 'transaction-boundaries', text: 'Atomic transaction boundaries', level: 2 },
      { id: 'recovery-and-failures', text: 'Recovery and storage failure handling', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/sqlite-adapter/src/browser/index.ts',
    content: [],
  },
  'operation-lifecycle': {
    badges: [],
    headings: [
      { id: 'operation-types', text: 'Operation types', level: 2 },
      { id: 'operation-metadata', text: 'Operation identity and metadata', level: 2 },
      { id: 'outbox-states', text: 'Outbox states and transitions', level: 2 },
      { id: 'lifecycle-overview', text: 'Lifecycle overview', level: 2 },
      { id: 'failure-classification', text: 'Failure classification and example', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/queues/state-machine.ts',
    content: [],
  },
  'network-failures': {
    badges: [],
    headings: [
      { id: 'failure-models', text: 'Supported network failure models', level: 2 },
      { id: 'lost-ack-and-recovery', text: 'Lost acknowledgements and recovery', level: 2 },
      {
        id: 'classification-and-limits',
        text: 'Error classification and safety bounds',
        level: 2,
      },
      {
        id: 'recovery-and-troubleshooting',
        text: 'Recovery verification and troubleshooting',
        level: 2,
      },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/networking/engine.ts',
    content: [],
  },
  idempotency: {
    badges: [],
    headings: [
      { id: 'duplicate-example', text: 'Duplicate delivery example', level: 2 },
      { id: 'fingerprinting', text: 'Operation identity and canonical fingerprinting', level: 2 },
      { id: 'deduplication-classifications', text: 'Deduplication classifications', level: 2 },
      { id: 'lost-ack', text: 'Lost acknowledgement recovery flow', level: 2 },
      { id: 'delivery-and-http', text: 'Delivery semantics and HTTP methods', level: 2 },
      { id: 'retention-policy', text: 'Receipt retention boundaries', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/synchronization/idempotency/types.ts',
    content: [],
  },
  'replica-convergence': {
    badges: [],
    headings: [
      { id: 'sync-vs-convergence', text: 'Convergence vs. synchronization', level: 2 },
      { id: 'crdt-properties', text: 'CRDT merge properties and G-Counter example', level: 2 },
      { id: 'verification-statuses', text: 'Quiescence and Merkle verification', level: 2 },
      { id: 'failure-scenarios', text: 'Why replicas can fail to converge', level: 2 },
      { id: 'implementation', text: 'Implementation modules', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/consistency/contracts.ts',
    content: [],
  },
  'consistency-models': {
    badges: [],
    headings: [
      { id: 'session-guarantees', text: 'Session guarantees', level: 2 },
      { id: 'cap-theorem', text: 'Network partitions and the CAP theorem', level: 2 },
      { id: 'synclab-consistency', text: 'Consistency behavior in SyncLab', level: 2 },
      { id: 'guarantees-and-limitations', text: 'Guarantees and limitations', level: 2 },
      { id: 'core-concepts-summary', text: 'Core Concepts summary', level: 2 },
      { id: 'next-steps', text: 'Next steps', level: 2 },
    ],
    sourceFile: 'packages/core/src/consistency/contracts.ts',
    content: [],
  },
  'typescript-sdk': {
    badges: ['TypeScript', `@synclab/sdk ${SDK_VERSION}`],
    headings: [
      { id: 'sdk-overview', text: 'Client architecture', level: 2 },
      { id: 'sdk-example', text: 'Try an offline write', level: 2 },
      { id: 'sdk-connected', text: 'Connect to Supabase', level: 2 },
      { id: 'sdk-methods', text: 'Registered SDK methods', level: 2 },
    ],
    sourceFile: 'packages/sdk/src/index.ts',
    content: [
      {
        id: 'sdk-overview',
        heading: 'Client architecture',
        level: 2,
        body: [
          'Open /sdk for a temporary memory sandbox or the local SQLite OPFS lab. The latter keeps queued edits across reloads. Neither mode sends records to workspace projects.',
          'Use @synclab/sdk/node with a registered replica, scoped UUIDs and an authentication provider for protocol v1. Recreate clients after sign-out. A lost response requires reconciliation with the original operation ID.',
          `@synclab/sdk exports registered client methods and ${SDK_ERROR_CODES.length} typed error codes with zero React, Fastify, or Supabase coupling.`,
        ],
      },
      {
        id: 'sdk-example',
        heading: 'Try an offline write',
        level: 2,
        body: [
          'Use the private workspace package and Zod in a TypeScript ES module. This example creates one task while synchronization is paused. After resume, the mock transport acknowledges one operation and the queue returns to zero.',
          'To follow along in /sdk, initialize and start the client. Go offline, create a record and open Outbox. Reconnect and sync to inspect the receipt. The TypeScript panel follows the active step.',
        ],
        code: { filename: 'quick-start.ts', language: 'typescript', code: sdkQuickStart },
      },
      {
        id: 'sdk-connected',
        heading: 'Connect to Supabase',
        level: 2,
        body: [
          'Use the Node example in /sdk/examples with a signed-in Supabase client, a publishable key, a registered device and the HTTPS SyncLab API. Keep service credentials on the server. Use one writer per SQLite replica.',
          'Realtime signals trigger a pull. Only the API receipt confirms a push. After a lost response, reopen the same replica and retry the queued operation with its original ID. Dispose on sign-out.',
          'For browser persistence, choose Worker and reopen the same origin after reload. If synchronous OPFS handles are unavailable, reset and select temporary memory. See /sdk/readiness for tested environments.',
        ],
      },
      {
        id: 'sdk-methods',
        heading: 'Registered SDK methods',
        level: 2,
        body: ['Live registry read directly from @synclab/sdk:'],
        table: 'sdk-methods',
      },
    ],
  },
  'react-hooks': {
    badges: ['React', `@synclab/react ${REACT_SDK_VERSION}`],
    headings: [
      { id: 'react-overview', text: 'Binding architecture', level: 2 },
      { id: 'react-hooks-list', text: 'Registered React hooks', level: 2 },
    ],
    sourceFile: 'packages/react/src/index.ts',
    content: [
      {
        id: 'react-overview',
        heading: 'Binding architecture',
        level: 2,
        body: [
          `@synclab/react exposes ${REACT_HOOK_REGISTRY.length} hooks built on useSyncExternalStore to prevent tearing and keep component subscriptions granular.`,
        ],
      },
      {
        id: 'react-hooks-list',
        heading: 'Registered React hooks',
        level: 2,
        body: ['Live registry read directly from @synclab/react:'],
        table: 'react-hooks',
      },
    ],
  },
  'cli-reference': {
    badges: ['CLI', 'Node.js >= 22'],
    headings: [
      { id: 'cli-commands', text: 'Registered CLI commands', level: 2 },
      { id: 'workspace-scripts', text: 'Repository scripts', level: 2 },
    ],
    sourceFile: 'apps/cli/src/contracts.ts',
    content: [
      {
        id: 'cli-commands',
        heading: 'Registered CLI commands',
        level: 2,
        body: [
          'Documented commands match apps/cli/src/contracts.ts. Run workspace builds before invoking unpublished binaries. The CLI README covers trusted process settings for connected commands. Only the tasks v1 sample is supported by sync run.',
        ],
        table: 'cli-commands',
      },
      {
        id: 'workspace-scripts',
        heading: 'Repository scripts',
        level: 2,
        body: ['Common monorepo commands executed from the SyncLab root:'],
        code: {
          filename: 'Terminal',
          language: 'bash',
          code: 'pnpm dev\npnpm build\npnpm typecheck\npnpm lint\npnpm test\npnpm check:gates',
        },
      },
    ],
  },
  'error-codes': {
    badges: ['TypeScript', `@synclab/sdk ${SDK_VERSION}`],
    headings: [
      { id: 'error-handling', text: 'Handling typed errors', level: 2 },
      { id: 'error-catalog', text: 'Error code catalog', level: 2 },
    ],
    sourceFile: 'packages/sdk/src/errors.ts',
    content: [
      {
        id: 'error-handling',
        heading: 'Handling typed errors',
        level: 2,
        body: [
          'Check isSdkError(error) before branching on error.code. Never treat an unknown delivery outcome as a safe failure to discard from the local outbox.',
        ],
      },
      {
        id: 'error-catalog',
        heading: 'Error code catalog',
        level: 2,
        body: ['Live error metadata read directly from @synclab/sdk:'],
        table: 'error-codes',
      },
    ],
  },
  'lamport-clocks': {
    badges: ['Algorithms', 'Interactive'],
    headings: [
      { id: 'lamport-overview', text: 'Concept overview', level: 2 },
      { id: 'lamport-problem', text: 'Problem being solved', level: 2 },
      { id: 'lamport-playground', text: 'Interactive playground', level: 2 },
      { id: 'lamport-implementation', text: 'TypeScript usage', level: 2 },
      { id: 'lamport-limits', text: 'Guarantees & limitations', level: 2 },
    ],
    sourceFile: 'packages/algorithms/src/clocks/lamport-clock.ts',
    content: [
      {
        id: 'lamport-overview',
        heading: 'Concept overview',
        level: 2,
        body: [
          'A Lamport clock assigns each event a monotonically increasing integer timestamp using BigInt counters to avoid IEEE-754 precision overflow.',
        ],
        bullets: [
          'Local event: L_next = L + 1',
          'Receive message with timestamp T: L_next = max(L, T) + 1',
        ],
      },
      {
        id: 'lamport-problem',
        heading: 'Problem being solved',
        level: 2,
        body: [
          'Physical wall clocks skew and jump backwards on real devices. Logical clocks give distributed replicas a hardware-independent total tie-break ordering.',
        ],
      },
      {
        id: 'lamport-playground',
        heading: 'Interactive playground',
        level: 2,
        body: [
          'Educational simulation running real tickLamport() and observeLamport() functions from @synclab/algorithms. Isolated from workspace data.',
        ],
        interactive: 'lamport',
      },
      {
        id: 'lamport-implementation',
        heading: 'TypeScript usage',
        level: 2,
        body: ['Calling the real Lamport helpers from @synclab/algorithms:'],
        code: {
          filename: 'lamport.ts',
          language: 'typescript',
          code: `import { observeLamport, tickLamport } from '@synclab/algorithms';

const local = tickLamport(0n);          // 1n
const remote = observeLamport(0n, 2n);  // max(0, 2) + 1 = 3n`,
        },
      },
      {
        id: 'lamport-limits',
        heading: 'Guarantees & limitations',
        level: 2,
        body: [
          'If A happened-before B, then L(A) < L(B). The converse is FALSE: L(A) < L(B) does NOT prove A caused B — events may be concurrent.',
        ],
      },
    ],
  },
  'vector-clocks': {
    badges: ['Algorithms', 'Interactive'],
    headings: [
      { id: 'vector-overview', text: 'Concept overview', level: 2 },
      { id: 'vector-playground', text: 'Interactive playground', level: 2 },
      { id: 'vector-implementation', text: 'TypeScript usage', level: 2 },
      { id: 'vector-limits', text: 'Guarantees & limitations', level: 2 },
    ],
    sourceFile: 'packages/algorithms/src/clocks/vector-clock.ts',
    content: [
      {
        id: 'vector-overview',
        heading: 'Concept overview',
        level: 2,
        body: [
          'A vector clock tracks one counter per replica in the causal domain. Comparing two vectors cleanly distinguishes happens-before, happens-after, equal, and concurrent writes.',
        ],
      },
      {
        id: 'vector-playground',
        heading: 'Interactive playground',
        level: 2,
        body: [
          'Educational simulation executing real incrementVectorClock(), observeVectorClock(), and compareVectorClocksDetailed() from @synclab/algorithms.',
          'In Causality Studio, choose Lab and open Vector Clock. Run the three-device chain or add your own local events. Each vector lists the counters for A, B and C in that order. A solid arrow links a send to its receive. A dashed path ends at a pending or dropped message.',
          'Drag or scroll the timeline, zoom with the plus and minus buttons, or select the percentage to reset zoom. Play or step through events to highlight them in sequence. The replica cards keep their latest values. Select an event in Graph or List to inspect the clock change and jump to the other end of a delivered message.',
          'The lab runs in memory. Selecting Project opens a read-only overview of available operations. Sequence numbers show display order and cannot establish causality on their own.',
        ],
        interactive: 'vector-clock',
      },
      {
        id: 'vector-implementation',
        heading: 'TypeScript usage',
        level: 2,
        body: ['Comparing two vector clocks within the same causal domain:'],
        code: {
          filename: 'vector.ts',
          language: 'typescript',
          code: `import {
  compareVectorClocksDetailed,
  createVectorClock,
  incrementVectorClock,
} from '@synclab/algorithms';

const a = incrementVectorClock(createVectorClock(), 'A');
const b = incrementVectorClock(createVectorClock(), 'B');
const result = compareVectorClocksDetailed(a, b); // relationship: 'concurrent'`,
        },
      },
      {
        id: 'vector-limits',
        heading: 'Guarantees & limitations',
        level: 2,
        body: [
          'Vector clock size grows linearly with the number of active replicas. SyncLab bounds maximum replicas explicitly to protect serialization size and memory.',
        ],
      },
    ],
  },
  'crdt-fundamentals': {
    badges: ['Algorithms', 'Interactive'],
    headings: [
      { id: 'crdt-overview', text: 'Semilattice merge properties', level: 2 },
      { id: 'crdt-playground', text: 'PN-Counter playground', level: 2 },
      { id: 'crdt-limits', text: 'Convergence vs business invariants', level: 2 },
    ],
    sourceFile: 'packages/algorithms/src/crdt/pn-counter.ts',
    content: [
      {
        id: 'crdt-overview',
        heading: 'Semilattice merge properties',
        level: 2,
        body: [
          'State-based replication exchanges complete internal states. Commutative, associative and idempotent joins tolerate duplicates and reordering. Convergence requires compatible versions, stable actor identities and eventual delivery of every update after writes stop. Equal displayed values can hide different actor states.',
          'In CRDT Studio, edit replicas in Lab, hold or drop a transfer, then merge all replicas. Select a graph node for its internal state or a transfer for the before and after comparison. Use List for individual deliveries. Fit view restores the camera and Reset layout also restores node positions.',
          'Lab sessions stay in memory. Scenario presets start a fresh session for the selected type. Verification checks the current inputs and can generate 64 seeded cases. Passing a finite sample does not prove correctness.',
        ],
        bullets: [
          'G-Counter joins each actor by maximum and sums the components. PN-Counter subtracts a separate grow-only negative total.',
          'G-Set uses union. OR-Set removes only observed addition tags, so concurrent additions survive. Keep removal metadata when replaying old states.',
          'LWW-Register compares physical and logical clocks, then actor and event IDs. Competing values can be discarded.',
          'CRDT Map merges the display name register, completed session counter, achievement set and observed-remove tags independently.',
          'Project inspection reads authorized PostgreSQL observations and can open the selected browser SQLite database. The Node store persists full state and command receipts. The merge endpoint previews results. Live CRDT field push and pull, remote device reads and saved lab replay are unavailable.',
        ],
      },
      {
        id: 'crdt-playground',
        heading: 'PN-Counter playground',
        level: 2,
        body: [
          'Educational simulation running the real PN_COUNTER_V1 merge operator from @synclab/algorithms across two offline replicas.',
        ],
        interactive: 'pn-counter',
      },
      {
        id: 'crdt-limits',
        heading: 'Convergence vs business invariants',
        level: 2,
        body: [
          'A PN-Counter value equals positive - negative and CAN become negative after concurrent decrements. Never use a raw PN-Counter as a substitute for transactional financial ledgers or nonnegative inventory checks.',
        ],
      },
    ],
  },
  'guarantees-and-limits': {
    badges: ['Reliability', 'Verified'],
    headings: [
      { id: 'guarantees-matrix', text: 'Synchronization guarantees', level: 2 },
      { id: 'explicit-non-claims', text: 'Explicit non-claims', level: 2 },
    ],
    sourceFile: 'docs/architecture/overview.md',
    content: [
      {
        id: 'guarantees-matrix',
        heading: 'Synchronization guarantees',
        level: 2,
        body: ['Every claim below reflects current implemented workspace behavior:'],
        table: 'guarantees',
      },
      {
        id: 'explicit-non-claims',
        heading: 'Explicit non-claims',
        level: 2,
        body: ['Avoid assuming properties that are not implemented:'],
        bullets: [
          'No exactly-once network delivery guarantee.',
          'No global linearizability across offline clients.',
          'No character-level sequence CRDT text editor.',
        ],
      },
    ],
  },
  'security-overview': {
    badges: ['Security', 'RLS', 'Multi-tenant'],
    headings: [
      { id: 'public-docs-isolation', text: 'Public documentation isolation', level: 2 },
      { id: 'trust-boundaries', text: 'Trust boundaries', level: 2 },
    ],
    sourceFile: 'SECURITY.md',
    content: [
      {
        id: 'public-docs-isolation',
        heading: 'Public documentation isolation',
        level: 2,
        body: [
          'The standalone /docs shell mounts outside ApplicationShell. Opening documentation never loads private workspace data, SQLite workspace workers, private sync coordinators, or authenticated Realtime subscriptions.',
        ],
      },
      {
        id: 'trust-boundaries',
        heading: 'Trust boundaries',
        level: 2,
        body: [
          'Workspace authorization is enforced server-side and via PostgreSQL Row Level Security (RLS). Service-role credentials remain strictly server-side.',
        ],
      },
    ],
  },
  glossary: {
    badges: ['Reference'],
    headings: [{ id: 'glossary-terms', text: 'Terminology', level: 2 }],
    sourceFile: 'apps/web/src/features/docs/docs-published.ts',
    content: [
      {
        id: 'glossary-terms',
        heading: 'Terminology',
        level: 2,
        body: ['Filter core concepts used across the SyncLab SDK, studios, and Algorithm Academy:'],
        table: 'glossary',
      },
    ],
  },
  changelog: {
    badges: [`v${SDK_VERSION}`],
    headings: [
      { id: 'current-release', text: 'Current prerelease', level: 2 },
      { id: 'full-history', text: 'Full release history', level: 2 },
    ],
    sourceFile: 'CHANGELOG.md',
    content: [
      {
        id: 'current-release',
        heading: 'Current prerelease',
        level: 2,
        body: [
          `SyncLab packages are currently at local prerelease ${SDK_VERSION}. No public npm release has been published yet.`,
        ],
        bullets: [
          'Standalone Expo-inspired documentation shell outside ApplicationShell.',
          'Phase 00 complete 12-category, 109-destination documentation navigation foundation.',
          'Dedicated Algorithm Academy playgrounds running real @synclab/algorithms.',
        ],
      },
      {
        id: 'full-history',
        heading: 'Full release history',
        level: 2,
        body: [
          'See CHANGELOG.md in the SyncLab GitHub repository for complete chronological engineering notes and phase verification reports.',
        ],
      },
    ],
  },
};
