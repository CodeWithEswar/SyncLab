export type WorkflowStageId = 'build' | 'simulate' | 'synchronize' | 'recover' | 'verify';

export interface WorkflowStageMeta {
  readonly id: WorkflowStageId;
  readonly index: string;
  readonly title: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly href: string;
  readonly illustrationLabel: string;
  readonly statusNote: string;
}

/** Centralized automatic progression duration per workflow stage (7 seconds). */
export const WORKFLOW_STAGE_DURATION_MS = 7000;

/**
 * Single typed source of truth for the five SyncLab engineering workflow stages.
 * Every CTA destination maps to an actual verified route in `src/app/registry/routes.ts`.
 */
export const WORKFLOW_STAGES: readonly WorkflowStageMeta[] = [
  {
    id: 'build',
    index: '01',
    title: 'Build',
    description:
      'Build offline-first applications with independent local storage, typed collections and a reusable synchronization SDK.',
    ctaLabel: 'Explore the SDK',
    href: '/sdk',
    illustrationLabel:
      'Exploded isometric architecture showing the synchronization SDK sliding into place between the application and SQLite storage',
    statusNote: 'Available · Local workspace SDK sandbox',
  },
  {
    id: 'simulate',
    index: '02',
    title: 'Simulate',
    description:
      'Disconnect devices, introduce latency, duplicate requests and reproduce unreliable network conditions before they affect your users.',
    ctaLabel: 'Explore Chaos Studio',
    href: '/chaos',
    illustrationLabel:
      'Three virtual devices. The front device loses its connection and holds pending writes.',
    statusNote: 'Available · Transport-level fault injection',
  },
  {
    id: 'synchronize',
    index: '03',
    title: 'Synchronize',
    description:
      'Exchange pending operations across independent replicas using incremental synchronization, idempotent processing and deterministic conflict handling.',
    ctaLabel: 'Explore Sync Studio',
    href: '/sync',
    illustrationLabel: 'Two devices exchange updates through the authoritative sync service',
    statusNote: 'Available · At-least-once delivery with receipts',
  },
  {
    id: 'recover',
    index: '04',
    title: 'Recover',
    description:
      'Resolve conflicting changes, retry interrupted operations and recover from network failures while preserving pending data.',
    ctaLabel: 'Explore Recovery Studio',
    href: '/recovery',
    illustrationLabel: 'Two streams of queued operations converge into one recovered state',
    statusNote: 'Available · Backoff, replay & conflict policies',
  },
  {
    id: 'verify',
    index: '05',
    title: 'Verify',
    description:
      'Compare replica states, inspect convergence and measure synchronization correctness and performance.',
    ctaLabel: 'Explore Convergence Studio',
    href: '/convergence',
    illustrationLabel:
      'Three independent isometric replica stacks aligning their internal state layers with emerald consistency verification indicators',
    statusNote: 'Available · Illustrative convergence view',
  },
];
