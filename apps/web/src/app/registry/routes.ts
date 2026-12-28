import type { SyncLabIconName } from '@synclab/ui';

export type NavigationGroupId = 'workspace' | 'engineering' | 'developer' | 'system';

export interface NavigationGroupMeta {
  readonly id: NavigationGroupId;
  readonly label: string;
}

export const NAVIGATION_GROUPS: readonly NavigationGroupMeta[] = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'engineering', label: 'Engineering' },
  { id: 'developer', label: 'Developer' },
  { id: 'system', label: 'System' },
];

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
    path: '/',
    label: 'Overview',
    description: 'Command center showing actual readiness and available features.',
    icon: 'command',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['home', 'command center', 'status', 'readiness'],
  },
  {
    id: 'workspaces',
    path: '/workspaces',
    label: 'Workspaces',
    description: 'Multi-tenant workspaces, projects, memberships, and governance.',
    icon: 'database',
    group: 'workspace',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['teams', 'projects', 'members', 'invitations', 'tenant'],
  },
  {
    id: 'playground',
    path: '/playground',
    label: 'Playground',
    description: 'Interactive synchronization sandbox.',
    icon: 'play',
    group: 'workspace',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'devices',
    path: '/devices',
    label: 'Devices',
    description: 'Virtual replica management and local SQLite state.',
    icon: 'device',
    group: 'workspace',
    availability: 'planned',
    plannedPhase: 'Phase 07+',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'datasets',
    path: '/datasets',
    label: 'Datasets',
    description: 'Deterministic dataset fixtures for simulation.',
    icon: 'database',
    group: 'workspace',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },

  // Engineering
  {
    id: 'chaos',
    path: '/chaos',
    label: 'Chaos Studio',
    description: 'Fault injection and network partition simulation.',
    icon: 'networkOff',
    group: 'engineering',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'push-sync',
    path: '/sync',
    label: 'Sync Studio',
    description:
      'Unified bidirectional push/pull execution, receipts, change log, checkpoints, and lost-response lab.',
    icon: 'refresh',
    group: 'engineering',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['push', 'sync', 'receipt', 'change log', 'idempotency', 'reconcile'],
  },
  {
    id: 'recovery-studio',
    path: '/recovery',
    label: 'Recovery Studio',
    description: 'Retry policies, backoff & jitter visualizer, circuit breakers, and resilience.',
    icon: 'recovery',
    group: 'engineering',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['retry', 'backoff', 'jitter', 'circuit', 'recovery', 'resilience'],
  },
  {
    id: 'operations',
    path: '/operations',
    label: 'Operations',
    description: 'Outbox/inbox inspection and idempotency ledger.',
    icon: 'terminal',
    group: 'engineering',
    availability: 'planned',
    plannedPhase: 'Phase 08–10',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'conflicts',
    path: '/conflicts',
    label: 'Conflicts',
    description: 'Concurrent write detection and resolution history.',
    icon: 'conflict',
    group: 'engineering',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'time-machine',
    path: '/time-machine',
    label: 'Time Machine',
    description: 'Deterministic virtual-clock replay.',
    icon: 'clock',
    group: 'engineering',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },

  // Developer
  {
    id: 'benchmarks',
    path: '/benchmarks',
    label: 'Benchmarks',
    description: 'Throughput, latency, and convergence benchmarks.',
    icon: 'refresh',
    group: 'developer',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'sdk',
    path: '/sdk',
    label: 'SDK',
    description: 'Developer SDK reference and integration snippets.',
    icon: 'copy',
    group: 'developer',
    availability: 'planned',
    plannedPhase: 'Future phase',
    showInNavigation: false,
    searchable: false,
  },
  {
    id: 'local-storage',
    path: '/storage',
    label: 'Local Storage',
    description: 'Browser SQLite capabilities, OPFS scope, and local schema migrations.',
    icon: 'device',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['sqlite', 'opfs', 'wasm', 'offline', 'local', 'storage'],
  },
  {
    id: 'protocol-studio',
    path: '/protocol',
    label: 'Protocol Studio',
    description: 'Validate sync/v1 messages, canonical JSON, and SHA-256 fingerprints.',
    icon: 'terminal',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['protocol', 'sync', 'fingerprint', 'validator', 'canonical', 'jcs'],
  },
  {
    id: 'mutation-studio',
    path: '/mutations',
    label: 'Mutation Studio',
    description: 'Atomic offline CRUD, fault injection, tombstones, and outbox inspection.',
    icon: 'play',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['mutation', 'outbox', 'tombstone', 'offline', 'atomic'],
  },
  {
    id: 'queue-studio',
    path: '/queues',
    label: 'Queue Studio',
    description: 'Durable outbox/inbox queues, dependency scheduling, leases, and dead letters.',
    icon: 'sort',
    group: 'developer',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['queue', 'outbox', 'inbox', 'lease', 'fencing', 'dead letter', 'backpressure'],
  },
  {
    id: 'design-system',
    path: '/dev/design-system',
    label: 'Design System Lab',
    description: 'Development-only interactive component laboratory.',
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
    id: 'account',
    path: '/account',
    label: 'Account',
    description: 'Profile, session status, and privacy controls.',
    icon: 'shield',
    group: 'system',
    availability: 'available',
    showInNavigation: true,
    searchable: true,
    keywords: ['profile', 'security', 'session', 'privacy', 'auth'],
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
  return getAvailableRoutes(isDev).find((route) => route.path === pathname);
}

export function getRouteBreadcrumbs(
  pathname: string,
  isDev: boolean,
): readonly { readonly label: string; readonly href?: string }[] {
  if (pathname === '/workspaces/new') {
    return [
      { label: 'SyncLab', href: '/' },
      { label: 'Workspaces', href: '/workspaces' },
      { label: 'New' },
    ];
  }
  if (pathname === '/invitations/accept') {
    return [{ label: 'SyncLab', href: '/' }, { label: 'Accept Invitation' }];
  }
  const workspaceMatch = /^\/w\/([^/]+)(?:\/(.*))?$/.exec(pathname);
  if (workspaceMatch) {
    const slug = decodeURIComponent(workspaceMatch[1] ?? '');
    const rest = workspaceMatch[2] ?? '';
    const crumbs: { readonly label: string; readonly href?: string }[] = [
      { label: 'SyncLab', href: '/' },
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
    } else if (rest) {
      crumbs.push({ label: rest.charAt(0).toUpperCase() + rest.slice(1) });
    }
    return crumbs;
  }

  const active = findRouteByPath(pathname, isDev);
  if (!active) {
    return [{ label: 'SyncLab', href: '/' }, { label: 'Not Found' }];
  }
  if (active.path === '/') {
    return [{ label: 'SyncLab' }, { label: 'Overview' }];
  }
  const group = NAVIGATION_GROUPS.find((item) => item.id === active.group);
  return [
    { label: 'SyncLab', href: '/' },
    ...(group ? [{ label: group.label }] : []),
    { label: active.label },
  ];
}
