import type { CSSProperties } from 'react';
import type { SyncLabIconName } from '@synclab/ui';

export interface RuntimeScopeItem {
  readonly id: string;
  readonly label: string;
  readonly statusLabel: string;
  readonly detail: string;
  readonly icon: SyncLabIconName;
  readonly tileStyle: CSSProperties;
}

/**
 * Honest summary of distributed-systems domains whose state currently lives
 * inside isolated in-page studio sessions (not globally persisted or aggregated),
 * paired with layered 3D gradient-mix icon tiles.
 */
export const RUNTIME_SCOPES: readonly RuntimeScopeItem[] = [
  {
    id: 'devices',
    label: 'Devices & replicas',
    statusLabel: 'In-studio session',
    detail: 'Virtual replicas are isolated per studio session and not persisted globally.',
    icon: 'device',
    tileStyle: {
      background:
        'radial-gradient(circle at 22% 18%, rgb(255 255 255 / 0.42) 0%, transparent 48%), radial-gradient(circle at 85% 88%, rgb(6 182 212 / 0.75) 0%, transparent 56%), linear-gradient(135deg, #0ea5e9 0%, #2563eb 52%, #06b6d4 100%)',
      boxShadow:
        'inset 0 1px 0 rgb(255 255 255 / 0.48), inset 0 -2px 4px rgb(0 0 0 / 0.26), 0 6px 14px -4px rgb(37 99 235 / 0.55), 0 2px 4px -1px rgb(0 0 0 / 0.28)',
    },
  },
  {
    id: 'operations',
    label: 'Operation queue',
    statusLabel: 'In-studio session',
    detail: 'Outbox/inbox lifecycle queues and retries execute inside dedicated studios.',
    icon: 'queueStack',
    tileStyle: {
      background:
        'radial-gradient(circle at 22% 18%, rgb(255 255 255 / 0.42) 0%, transparent 48%), radial-gradient(circle at 85% 90%, rgb(236 72 153 / 0.72) 0%, transparent 55%), linear-gradient(135deg, #6366f1 0%, #8b5cf6 52%, #ec4899 100%)',
      boxShadow:
        'inset 0 1px 0 rgb(255 255 255 / 0.48), inset 0 -2px 4px rgb(0 0 0 / 0.28), 0 6px 14px -4px rgb(139 92 246 / 0.55), 0 2px 4px -1px rgb(0 0 0 / 0.28)',
    },
  },
  {
    id: 'conflicts',
    label: 'Conflicts & recovery',
    statusLabel: 'In-studio session',
    detail: 'Three-way diffs, CRDT merges, and recovery policies run in dedicated labs.',
    icon: 'merge',
    tileStyle: {
      background:
        'radial-gradient(circle at 22% 18%, rgb(255 255 255 / 0.45) 0%, transparent 48%), radial-gradient(circle at 88% 88%, rgb(225 29 72 / 0.72) 0%, transparent 56%), linear-gradient(135deg, #f59e0b 0%, #f97316 52%, #e11d48 100%)',
      boxShadow:
        'inset 0 1px 0 rgb(255 255 255 / 0.5), inset 0 -2px 4px rgb(0 0 0 / 0.26), 0 6px 14px -4px rgb(249 115 22 / 0.52), 0 2px 4px -1px rgb(0 0 0 / 0.28)',
    },
  },
  {
    id: 'convergence',
    label: 'Replica convergence',
    statusLabel: 'Not evaluated',
    detail: 'Run Merkle-tree and canonical hash comparisons inside the Convergence studio.',
    icon: 'convergence',
    tileStyle: {
      background:
        'radial-gradient(circle at 22% 18%, rgb(255 255 255 / 0.4) 0%, transparent 48%), radial-gradient(circle at 88% 88%, rgb(6 182 212 / 0.68) 0%, transparent 56%), linear-gradient(135deg, #10b981 0%, #0d9488 55%, #0284c7 100%)',
      boxShadow:
        'inset 0 1px 0 rgb(255 255 255 / 0.46), inset 0 -2px 4px rgb(0 0 0 / 0.26), 0 6px 14px -4px rgb(13 148 136 / 0.52), 0 2px 4px -1px rgb(0 0 0 / 0.28)',
    },
  },
];
