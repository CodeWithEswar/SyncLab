import type { ReactNode } from 'react';
import type { SystemStateIllustrationKind } from '../../illustrations/system-states/SystemStateIllustration.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export type ContextualEmptyDomain =
  | 'workspaces'
  | 'projects'
  | 'devices'
  | 'datasets'
  | 'records'
  | 'operations'
  | 'conflicts'
  | 'replay'
  | 'benchmarks'
  | 'experiments'
  | 'notifications';

const DOMAIN_META: Readonly<
  Record<
    ContextualEmptyDomain,
    { illustration: SystemStateIllustrationKind; title: string; description: string }
  >
> = {
  workspaces: {
    illustration: 'empty-workspace',
    title: 'No workspaces yet',
    description:
      'Create a workspace to organize projects, devices, and synchronization experiments.',
  },
  projects: {
    illustration: 'empty-workspace',
    title: 'No projects yet',
    description: 'Create a project to start configuring datasets, replicas, and sync policies.',
  },
  devices: {
    illustration: 'empty-devices',
    title: 'No devices registered',
    description:
      'Create your first virtual device to simulate local writes and network partitions.',
  },
  datasets: {
    illustration: 'empty-dataset',
    title: 'No datasets yet',
    description:
      'Create a dataset or explore built-in examples to inspect offline synchronization.',
  },
  records: {
    illustration: 'empty-dataset',
    title: 'No records yet',
    description: 'Add a record to see atomic SQLite writes and outgoing sync operations.',
  },
  operations: {
    illustration: 'empty-operations',
    title: 'All caught up',
    description: 'No pending operations remain in the queue for the selected scope.',
  },
  conflicts: {
    illustration: 'sync-complete',
    title: 'No unresolved conflicts',
    description: 'No unresolved conflicts were found within the selected scope.',
  },
  replay: {
    illustration: 'empty-operations',
    title: 'No replay sessions',
    description: 'Run a simulation or capture events to rewind and fork execution timelines.',
  },
  benchmarks: {
    illustration: 'empty-dataset',
    title: 'No benchmark runs',
    description: 'Execute a benchmark suite to measure real latency, throughput, and memory.',
  },
  experiments: {
    illustration: 'empty-workspace',
    title: 'No saved experiments',
    description: 'Save a chaos configuration to reproduce failures deterministically later.',
  },
  notifications: {
    illustration: 'empty-operations',
    title: 'No notifications',
    description: 'Sync alerts and recovery updates will appear here when triggered.',
  },
};

export interface ContextualEmptyStateProps {
  readonly domain: ContextualEmptyDomain;
  readonly badge?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly scope?: SystemStateScope | undefined;
  readonly primaryAction?: ReactNode | undefined;
  readonly secondaryAction?: ReactNode | undefined;
  readonly className?: string | undefined;
}

/**
 * Domain-aware empty state reusing SyncLab's isometric Graphite illustrations.
 */
export function ContextualEmptyState({
  domain,
  badge,
  title,
  description,
  scope = 'panel',
  primaryAction,
  secondaryAction,
  className,
}: ContextualEmptyStateProps) {
  const meta = DOMAIN_META[domain];
  return (
    <SystemState
      illustration={meta.illustration}
      illustrationSize={
        scope === 'page' || scope === 'content' || scope === 'document'
          ? 'lg'
          : scope === 'card' || scope === 'table' || scope === 'inline'
            ? 'sm'
            : 'md'
      }
      badge={badge}
      title={title ?? meta.title}
      titleAs={scope === 'page' || scope === 'content' ? 'h2' : 'h3'}
      description={description ?? meta.description}
      scope={scope}
      primaryAction={primaryAction}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}
