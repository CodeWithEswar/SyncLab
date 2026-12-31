import type { SyncLabIconName } from '@synclab/ui';

export interface PublicNavItem {
  readonly label: string;
  readonly description: string;
  readonly to: string;
  readonly icon: SyncLabIconName;
  readonly external?: boolean;
  readonly requiresAuth?: boolean;
}

export interface PublicNavGroup {
  readonly heading: string;
  readonly items: readonly PublicNavItem[];
}

export const GITHUB_REPO_URL = 'https://github.com/CodeWithEswar/SyncLab';

/**
 * Centralized public navigation configuration derived from implemented routes (NAV-001, NAV-002).
 * Zero unimplemented destinations, zero duplicate route truth, zero fabricated metrics.
 */
export const PRODUCT_NAV_GROUPS: readonly PublicNavGroup[] = [
  {
    heading: 'Build',
    items: [
      {
        label: 'Overview',
        description: 'Workspace readiness & live status',
        to: '/overview',
        icon: 'dashboard',
      },
      {
        label: 'Sync Engine',
        description: 'Push, pull, receipts & checkpoints',
        to: '/sync',
        icon: 'syncArrows',
      },
      {
        label: 'Local Storage',
        description: 'SQLite WAL, OPFS & migrations',
        to: '/storage',
        icon: 'storage',
      },
    ],
  },
  {
    heading: 'Test & Simulate',
    items: [
      {
        label: 'Playground',
        description: 'Interactive replica topology canvas',
        to: '/playground',
        icon: 'topology',
      },
      {
        label: 'Chaos Studio',
        description: 'Fault timelines & reliability assertions',
        to: '/chaos',
        icon: 'networkOff',
      },
      {
        label: 'Time Machine',
        description: 'Virtual clock & replay forks',
        to: '/time-machine',
        icon: 'replay',
      },
    ],
  },
  {
    heading: 'Understand',
    items: [
      {
        label: 'Conflict Studio',
        description: 'Three-way diff & merge policies',
        to: '/conflicts',
        icon: 'merge',
      },
      {
        label: 'Observability',
        description: 'Metrics registry, alerts & SLOs',
        to: '/observability',
        icon: 'activity',
      },
      {
        label: 'Benchmarks',
        description: 'Algorithm Arena & regressions',
        to: '/benchmarks',
        icon: 'speed',
      },
    ],
  },
];

export const SOLUTIONS_NAV_GROUPS: readonly PublicNavGroup[] = [
  {
    heading: 'Use Cases',
    items: [
      {
        label: 'Offline-first apps',
        description: 'Atomic local CRUD with durable outbox',
        to: '/mutations',
        icon: 'device',
      },
      {
        label: 'Retail & inventory',
        description: 'Prevent overselling under dropped ACKs',
        to: '/examples',
        icon: 'package',
      },
      {
        label: 'Financial ledgers',
        description: 'Exact minor-unit double-entry journals',
        to: '/datasets',
        icon: 'database',
      },
      {
        label: 'Productivity & tasks',
        description: 'Reactive offline collections & merging',
        to: '/react',
        icon: 'apps',
      },
      {
        label: 'Distributed testing',
        description: 'Fault injection & convergence verification',
        to: '/convergence',
        icon: 'convergence',
      },
    ],
  },
];

export const DEVELOPER_NAV_GROUPS: readonly PublicNavGroup[] = [
  {
    heading: 'Platform',
    items: [
      {
        label: 'Developer SDK',
        description: '@synclab/sdk adapters & plugins',
        to: '/sdk',
        icon: 'code',
      },
      {
        label: 'Developer CLI',
        description: 'Typed terminal & CI automation',
        to: '/cli',
        icon: 'terminal',
      },
      {
        label: 'CRDT Studio',
        description: 'G/PN-Counter, OR-Set & Maps',
        to: '/crdt',
        icon: 'cube',
      },
    ],
  },
  {
    heading: 'Resources',
    items: [
      {
        label: 'Documentation',
        description: 'API reference & Algorithm Academy',
        to: '/docs',
        icon: 'book',
      },
      {
        label: 'Architecture',
        description: 'System boundaries & sync protocol',
        to: '/protocol',
        icon: 'workflow',
      },
      {
        label: 'Quality & Releases',
        description: 'Readiness gates & roadmap',
        to: '/quality',
        icon: 'testTube',
      },
      {
        label: 'Security Center',
        description: 'RLS coverage & privacy controls',
        to: '/security',
        icon: 'shield',
      },
    ],
  },
];

export const CAPABILITY_ITEMS: readonly {
  readonly label: string;
  readonly detail: string;
  readonly icon: SyncLabIconName;
}[] = [
  {
    label: 'Offline-first storage',
    detail: 'Atomic SQLite + outbox',
    icon: 'storage',
  },
  {
    label: 'Idempotent operations',
    detail: 'Immutable IDs + receipts',
    icon: 'shield',
  },
  {
    label: 'Conflict resolution',
    detail: '3-way diffs & CRDTs',
    icon: 'merge',
  },
  {
    label: 'Failure simulation',
    detail: 'Loss, lag & partitions',
    icon: 'networkOff',
  },
  {
    label: 'Developer SDK',
    detail: 'Typed TS, React & CLI',
    icon: 'terminal',
  },
];
