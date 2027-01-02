import type { SyncLabIconName } from '@synclab/ui';

export type NavigationGroupId =
  | 'workspace'
  | 'synchronization'
  | 'reliability'
  | 'algorithms'
  | 'observability'
  | 'developer'
  | 'system';

export interface NavigationGroupMeta {
  readonly id: NavigationGroupId;
  readonly label: string;
}

export const NAVIGATION_GROUPS: readonly NavigationGroupMeta[] = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'synchronization', label: 'Synchronization' },
  { id: 'reliability', label: 'Reliability' },
  { id: 'algorithms', label: 'Algorithms' },
  { id: 'observability', label: 'Observability' },
  { id: 'developer', label: 'Developer' },
  { id: 'system', label: 'System' },
];

export type RouteAccess =
  | 'public'
  | 'guest-or-authenticated'
  | 'authenticated'
  | 'workspace-member'
  | 'permission-restricted';

export interface AppRouteDefinition {
  readonly id: string;
  readonly path: string;
  readonly label: string;
  readonly description: string;
  readonly icon: SyncLabIconName;
  readonly group: NavigationGroupId;
  readonly availability: 'available' | 'planned';
  readonly plannedPhase?: string;
  readonly showInNavigation: boolean;
  readonly searchable: boolean;
  readonly keywords?: readonly string[];
  readonly devOnly?: boolean;
  /** Explicit route access policy (AUTH-ROUTE-001). Omitted defaults to 'public' for local labs. */
  readonly access?: RouteAccess;
}

/**
 * Extension point for Phase 05 cloud workspace management.
 * Phase 03 exposes only the honest local development context.
 */
export interface WorkspaceContext {
  readonly id: string;
  readonly name: string;
  readonly mode: 'local';
  readonly description: string;
}

export const LOCAL_WORKSPACE: WorkspaceContext = {
  id: 'local-dev',
  name: 'Local Workspace',
  mode: 'local',
  description: 'Client-side development context (no cloud sync configured).',
};

/**
 * Centralized route and navigation registry.
 * Planned modules are explicitly labeled and never rendered as broken navigation links.
 */
export const APP_ROUTES: readonly AppRouteDefinition[] = [
  // Workspace
  {
    id: 'overview',
    path: '/overview',
    label: 'Overview',
    description: 'Command center showing actual readiness and available features.',
    icon: 'dashboard',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['home', 'command center', 'status', 'readiness'],
  },
  {
    id: 'landing',
    path: '/',
    label: 'Product Landing',
    description:
      'Public Graphite landing page with interactive @synclab/core demo, architecture explorer, and FAQ.',
    icon: 'globe',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['landing', 'public', 'product', 'home', 'showcase', 'story'],
    access: 'public',
  },
  {
    id: 'recruiter',
    path: '/recruiter',
    label: 'Recruiter Tour',
    description:
      '30-second product summary, 60-second guided synchronization walkthrough, and 5-minute architecture deep dive.',
    icon: 'sparkles',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['recruiter', 'portfolio', 'tour', 'demo', 'interview', 'overview', 'showcase'],
  },
  {
    id: 'workspaces',
    path: '/workspaces',
    label: 'Workspaces',
    description: 'Multi-tenant workspaces, projects, memberships, and governance.',
    icon: 'layers',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['teams', 'projects', 'members', 'invitations', 'tenant'],
    access: 'authenticated',
  },
  {
    id: 'playground',
    path: '/playground',
    label: 'Playground',
    description:
      'Interactive React Flow network topology playground with live traffic console and device controls.',
    icon: 'topology',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['playground', 'topology', 'network', 'graph', 'react flow', 'canvas'],
  },
  {
    id: 'network-conditions',
    path: '/network',
    label: 'Network Conditions',
    description:
      'Application-level fault injection: blackout, latency, jitter, loss, duplication, bandwidth & clock skew.',
    icon: 'networkOff',
    group: 'reliability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'network',
      'fault',
      'latency',
      'jitter',
      'loss',
      'duplicate',
      'bandwidth',
      'blackout',
    ],
  },
  {
    id: 'devices',
    path: '/devices',
    label: 'Devices',
    description:
      'Virtual replica management, lifecycle controls, transport isolation, and cloning.',
    icon: 'device',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['devices', 'replicas', 'virtual', 'isolate', 'clone', 'lifecycle'],
  },
  {
    id: 'datasets',
    path: '/datasets',
    label: 'Datasets',
    description:
      'Dynamic collection schemas, inventory & double-entry ledger engines, synthetic data, and invariants.',
    icon: 'database',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['datasets', 'inventory', 'ledger', 'schema', 'synthetic', 'csv', 'transactions'],
  },

  // Engineering
  {
    id: 'chaos',
    path: '/chaos',
    label: 'Chaos',
    description:
      'Declarative failure scenarios, multi-device timeline, fault overlays, and reliability assertions.',
    icon: 'chaos',
    group: 'reliability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['chaos', 'experiment', 'scenario', 'partition', 'assertions', 'recovery'],
  },
  {
    id: 'push-sync',
    path: '/sync',
    label: 'Sync',
    description:
      'Unified bidirectional push/pull execution, receipts, change log, checkpoints, and lost-response lab.',
    icon: 'syncArrows',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['push', 'sync', 'receipt', 'change log', 'idempotency', 'reconcile'],
  },
  {
    id: 'recovery-studio',
    path: '/recovery',
    label: 'Recovery',
    description: 'Retry policies, backoff & jitter visualizer, circuit breakers, and resilience.',
    icon: 'recovery',
    group: 'reliability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['retry', 'backoff', 'jitter', 'circuit', 'recovery', 'resilience'],
  },
  {
    id: 'causality-studio',
    path: '/causality',
    label: 'Causality',
    description: 'Lamport, Vector, and Hybrid Logical Clocks with causal relationship labs.',
    icon: 'commit',
    group: 'algorithms',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['clock', 'lamport', 'vector', 'hlc', 'causality', 'concurrent'],
  },
  {
    id: 'operations',
    path: '/operations',
    label: 'Operations',
    description:
      'Persistent outbox/inbox explorer, op_8f21 lifecycle, sanitized requests, DLQ recovery, and traces.',
    icon: 'queue',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'operations',
      'queue',
      'outbox',
      'inbox',
      'receipt',
      'trace',
      'dead letter',
      'retry',
    ],
  },
  {
    id: 'conflicts',
    path: '/conflicts',
    label: 'Conflicts',
    description: 'Three-way diff, causal conflict analysis, tombstones, and domain constraints.',
    icon: 'merge',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['conflict', 'diff', 'tombstone', 'three-way', 'overlap'],
  },
  {
    id: 'crdt-studio',
    path: '/crdt',
    label: 'CRDTs',
    description: 'State-based G/PN-Counter, G/OR-Set, LWW-Register, and CRDT Map laboratories.',
    icon: 'cube',
    group: 'algorithms',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['crdt', 'counter', 'orset', 'semilattice', 'merge', 'lww'],
  },
  {
    id: 'convergence-studio',
    path: '/convergence',
    label: 'Convergence',
    description:
      'Canonical SHA-256 hashing, deterministic Merkle trees, divergence analysis, and invariants.',
    icon: 'convergence',
    group: 'reliability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['consistency', 'convergence', 'merkle', 'hash', 'anti-entropy', 'invariants'],
  },
  {
    id: 'time-machine',
    path: '/time-machine',
    label: 'Time Machine',
    description:
      'Deterministic virtual-clock replay, verified snapshots, SIM-0028 scrubber, and isolated forks.',
    icon: 'replay',
    group: 'reliability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['time machine', 'replay', 'snapshot', 'fork', 'virtual clock', 'history'],
  },
  {
    id: 'observability',
    path: '/observability',
    label: 'Observability',
    description:
      'Metrics registry, cardinality limits, health freshness, declarative alerts, and SLO error budgets.',
    icon: 'activity',
    group: 'observability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['observability', 'metrics', 'slo', 'error budget', 'alerts', 'health', 'otel'],
  },

  // Developer
  {
    id: 'benchmarks',
    path: '/benchmarks',
    label: 'Benchmarks',
    description:
      'Workload capacity simulator, versioned benchmark suites, Algorithm Arena, and regression policy comparator.',
    icon: 'speed',
    group: 'observability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'benchmarks',
      'performance',
      'throughput',
      'latency',
      'capacity',
      'arena',
      'regression',
      'scalability',
    ],
  },
  {
    id: 'performance',
    path: '/performance',
    label: 'Performance',
    description:
      'Measured Phase 37 baselines, bundle budgets, SQLite statement reuse, adaptive batching calculator, cache policies, and regression checker.',
    icon: 'analytics',
    group: 'observability',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'performance',
      'bundle',
      'cache',
      'lru',
      'batching',
      'sqlite',
      'budget',
      'regression',
      'latency',
    ],
  },
  {
    id: 'quality',
    path: '/quality',
    label: 'Quality',
    description:
      'Requirements traceability (Phases 01–38), compatibility matrix, duplicate-delivery correctness lab, and release readiness gates.',
    icon: 'testTube',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'quality',
      'qa',
      'testing',
      'traceability',
      'reliability',
      'compatibility',
      'release',
      'readiness',
    ],
  },
  {
    id: 'release',
    path: '/release',
    label: 'Releases',
    description:
      'Deployment readiness gates, package registry status (unpublished), environment metadata, and INR infrastructure budget planner.',
    icon: 'rocket',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'release',
      'deploy',
      'docker',
      'ci',
      'npm',
      'budget',
      'environments',
      'backup',
      'runbook',
    ],
  },
  {
    id: 'sdk',
    path: '/sdk',
    label: 'SDK',
    description:
      'Framework-independent @synclab/sdk lifecycle sandbox, API signatures, adapter matrix, and error reference.',
    icon: 'package',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['sdk', 'api', 'adapter', 'plugin', 'npm', 'typescript', 'errors', 'lifecycle'],
  },
  {
    id: 'cli',
    path: '/cli',
    label: 'CLI',
    description:
      'Interactive SyncLab CLI command builder, reference, exit codes, and CI automation recipes.',
    icon: 'terminal',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['cli', 'terminal', 'command', 'scaffolding', 'doctor', 'ci', 'exit codes'],
  },
  {
    id: 'react-sdk',
    path: '/react',
    label: 'React SDK',
    description:
      'Headless @synclab/react provider, selective subscriptions simulator, live hooks sandbox, and compatibility matrix.',
    icon: 'hierarchy',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['react', 'hooks', 'provider', 'useCollection', 'useSyncExternalStore', 'offline'],
  },
  {
    id: 'case-studies',
    path: '/case-studies',
    label: 'Case Studies',
    description:
      'Recorded SyncLab engineering workflows with timed chapters, WebVTT captions, and verified evidence.',
    icon: 'play',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['case studies', 'recordings', 'videos', 'demos', 'workflows', 'offline recovery'],
    access: 'public',
  },
  {
    id: 'examples',
    path: '/examples',
    label: 'Examples',
    description:
      'Real-world SyncLab applications: Inventory, Tasks (via @synclab/react), Financial Ledger, and Notes.',
    icon: 'apps',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'examples',
      'applications',
      'inventory',
      'tasks',
      'ledger',
      'notes',
      'credo',
      'focus',
      'case studies',
    ],
  },
  {
    id: 'docs',
    path: '/docs',
    label: 'Documentation',
    description:
      'Searchable developer documentation, live API/hook registries, real Lamport clock playground, guarantees, and glossary.',
    icon: 'book',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: [
      'docs',
      'documentation',
      'learn',
      'academy',
      'lamport',
      'glossary',
      'guarantees',
      'api reference',
    ],
  },
  {
    id: 'local-storage',
    path: '/storage',
    label: 'Storage',
    description: 'Browser SQLite capabilities, OPFS scope, and local schema migrations.',
    icon: 'storage',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['sqlite', 'opfs', 'wasm', 'offline', 'local', 'storage'],
  },
  {
    id: 'protocol-studio',
    path: '/protocol',
    label: 'Protocol',
    description: 'Validate sync/v1 messages, canonical JSON, and SHA-256 fingerprints.',
    icon: 'workflow',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['protocol', 'sync', 'fingerprint', 'validator', 'canonical', 'jcs'],
  },
  {
    id: 'mutation-studio',
    path: '/mutations',
    label: 'Mutations',
    description: 'Atomic offline CRUD, fault injection, tombstones, and outbox inspection.',
    icon: 'code',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['mutation', 'outbox', 'tombstone', 'offline', 'atomic'],
  },
  {
    id: 'queue-studio',
    path: '/queues',
    label: 'Queues',
    description: 'Durable outbox/inbox queues, dependency scheduling, leases, and dead letters.',
    icon: 'queueStack',
    group: 'synchronization',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['queue', 'outbox', 'inbox', 'lease', 'fencing', 'dead letter', 'backpressure'],
  },
  {
    id: 'design-system',
    path: '/dev/design-system',
    label: 'Design System',
    description: 'Component reference, design tokens and interactive examples.',
    icon: 'edit',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['ui', 'tokens', 'components', 'graphite', 'lab'],
    devOnly: true,
  },

  // System
  {
    id: 'security-center',
    path: '/security',
    label: 'Security',
    description:
      'Manual security release readiness assessment, verified static audit evidence, RLS coverage summary, and privacy controls.',
    icon: 'shield',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['security', 'privacy', 'rls', 'audit', 'threat model', 'devsecops', 'readiness'],
  },
  {
    id: 'account',
    path: '/account',
    label: 'Account',
    description: 'Profile, session status, and privacy controls.',
    icon: 'user',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['profile', 'security', 'session', 'privacy', 'auth'],
    access: 'guest-or-authenticated',
  },
  {
    id: 'notifications',
    path: '/notifications',
    label: 'Notifications',
    description: 'Centralized workspace, project, membership, invitation, and security inbox.',
    icon: 'inbox',
    group: 'system',
    availability: 'available',
    showInNavigation: false,
    searchable: true,
    keywords: ['notifications', 'inbox', 'unread', 'alerts', 'saved', 'activity'],
    access: 'guest-or-authenticated',
  },
  {
    id: 'settings',
    path: '/settings',
    label: 'Settings',
    description: 'Appearance, layout, and keyboard preferences.',
    icon: 'settings',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['preferences', 'theme', 'dark', 'light', 'sidebar', 'motion'],
  },
  {
    id: 'help',
    path: '/help',
    label: 'Help',
    description: 'Getting started, roadmap status, and shortcuts.',
    icon: 'info',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['docs', 'documentation', 'shortcuts', 'roadmap', 'guide'],
  },
];

export function getAvailableRoutes(isDev: boolean): readonly AppRouteDefinition[] {
  return APP_ROUTES.filter(
    (route) => route.availability === 'available' && (!route.devOnly || isDev),
  );
}

export function getPlannedRoutes(): readonly AppRouteDefinition[] {
  return APP_ROUTES.filter((route) => route.availability === 'planned');
}

export function findRouteByPath(pathname: string, isDev: boolean): AppRouteDefinition | undefined {
  const routes = getAvailableRoutes(isDev);
  const exact = routes.find((route) => route.path === pathname);
  if (exact) return exact;
  if (isDev && pathname.startsWith('/dev/design-system/'))
    return routes.find((route) => route.id === 'design-system');
  if (pathname.startsWith('/case-studies/')) {
    return routes.find((route) => route.id === 'case-studies');
  }
  return undefined;
}

/**
 * Resolves the canonical access policy for a route pathname (AUTH-ROUTE-001).
 * Unknown `/w/...` workspace paths always fail closed as `'authenticated'`.
 */
export function getRouteAccessPolicy(pathname: string, isDev: boolean): RouteAccess {
  if (pathname === '/workspaces/new' || pathname.startsWith('/w/')) {
    return 'authenticated';
  }
  const route = findRouteByPath(pathname, isDev);
  return route?.access ?? 'public';
}

export function getRouteBreadcrumbs(
  pathname: string,
  isDev: boolean,
): readonly { readonly label: string; readonly href?: string }[] {
  if (pathname === '/workspaces/new') {
    return [
      { label: 'SyncLab', href: '/overview' },
      { label: 'Workspaces', href: '/workspaces' },
      { label: 'New' },
    ];
  }
  if (pathname === '/invitations/accept') {
    return [{ label: 'SyncLab', href: '/overview' }, { label: 'Accept Invitation' }];
  }
  const workspaceMatch = /^\/w\/([^/]+)(?:\/(.*))?$/.exec(pathname);
  if (workspaceMatch) {
    const slug = decodeURIComponent(workspaceMatch[1] ?? '');
    const rest = workspaceMatch[2] ?? '';
    const crumbs: { readonly label: string; readonly href?: string }[] = [
      { label: 'SyncLab', href: '/overview' },
      { label: 'Workspaces', href: '/workspaces' },
      { label: slug, ...(rest ? { href: `/w/${encodeURIComponent(slug)}` } : {}) },
    ];
    if (rest.startsWith('p/')) {
      const parts = rest.split('/');
      const projectSlug = decodeURIComponent(parts[1] ?? '');
      const subPage = parts[2];
      crumbs.push({ label: 'Projects', href: `/w/${encodeURIComponent(slug)}/projects` });
      crumbs.push({
        label: projectSlug,
        ...(subPage
          ? { href: `/w/${encodeURIComponent(slug)}/p/${encodeURIComponent(projectSlug)}` }
          : {}),
      });
      if (subPage === 'settings') crumbs.push({ label: 'Settings' });
      if (subPage === 'data') crumbs.push({ label: 'Data Foundation' });
      if (subPage === 'storage') crumbs.push({ label: 'Local Storage' });
      if (subPage === 'protocol') crumbs.push({ label: 'Protocol Studio' });
      if (subPage === 'mutations') crumbs.push({ label: 'Mutation Studio' });
      if (subPage === 'queues') crumbs.push({ label: 'Queue Studio' });
      if (subPage === 'sync') crumbs.push({ label: 'Sync Studio' });
      if (subPage === 'recovery') crumbs.push({ label: 'Recovery Studio' });
      if (subPage === 'causality') crumbs.push({ label: 'Causality Studio' });
      if (subPage === 'conflicts') crumbs.push({ label: 'Conflict Studio' });
      if (subPage === 'crdt') crumbs.push({ label: 'CRDT Studio' });
      if (subPage === 'convergence') crumbs.push({ label: 'Convergence Studio' });
      if (subPage === 'devices') crumbs.push({ label: 'Device Studio' });
      if (subPage === 'playground') crumbs.push({ label: 'Network Playground' });
      if (subPage === 'network') crumbs.push({ label: 'Network Conditions' });
      if (subPage === 'chaos') crumbs.push({ label: 'Chaos Studio' });
      if (subPage === 'datasets') crumbs.push({ label: 'Dataset Studio' });
      if (subPage === 'operations') crumbs.push({ label: 'Operation Studio' });
      if (subPage === 'time-machine') crumbs.push({ label: 'Time Machine' });
      if (subPage === 'observability') crumbs.push({ label: 'Observability' });
      if (subPage === 'benchmarks') crumbs.push({ label: 'Benchmarks' });
      if (subPage === 'performance') crumbs.push({ label: 'Performance' });
      if (subPage === 'quality') crumbs.push({ label: 'Quality' });
      if (subPage === 'release') crumbs.push({ label: 'Release' });
      if (subPage === 'recruiter') crumbs.push({ label: 'Recruiter Tour' });
      if (subPage === 'sdk') crumbs.push({ label: 'SDK Explorer' });
      if (subPage === 'cli') crumbs.push({ label: 'CLI Explorer' });
      if (subPage === 'react') crumbs.push({ label: 'React SDK' });
      if (subPage === 'examples') crumbs.push({ label: 'Applications' });
      if (subPage === 'docs') crumbs.push({ label: 'Docs & Academy' });
      if (subPage === 'security') crumbs.push({ label: 'Security Center' });
    } else if (rest) {
      crumbs.push({ label: rest.charAt(0).toUpperCase() + rest.slice(1) });
    }
    return crumbs;
  }

  const active = findRouteByPath(pathname, isDev);
  if (!active) {
    return [{ label: 'SyncLab', href: '/overview' }, { label: 'Not Found' }];
  }
  if (pathname.startsWith('/case-studies/')) {
    const slug = decodeURIComponent(pathname.slice('/case-studies/'.length).split('/')[0] ?? '');
    const title = slug
      .split('-')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    return [
      { label: 'SyncLab', href: '/overview' },
      { label: 'Case Studies', href: '/case-studies' },
      { label: title || slug },
    ];
  }
  if (active.path === '/overview') {
    return [{ label: 'SyncLab' }, { label: 'Overview' }];
  }
  const group = NAVIGATION_GROUPS.find((item) => item.id === active.group);
  return [
    { label: 'SyncLab', href: '/overview' },
    ...(group ? [{ label: group.label }] : []),
    { label: active.label },
  ];
}
