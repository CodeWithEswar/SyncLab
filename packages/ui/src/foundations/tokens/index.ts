/**
 * Typed reference tokens mirroring `src/styles/tokens.css`.
 */
export const GRAPHITE_DARK_TOKENS = {
  background: '#09090b',
  sidebar: '#111113',
  surface: '#18181b',
  surfaceElevated: '#27272a',
  surfaceHover: '#202024',
  border: '#27272a',
  borderStrong: '#3f3f46',
  foreground: '#fafafa',
  foregroundSecondary: '#d4d4d8',
  foregroundMuted: '#a1a1aa',
  foregroundSubtle: '#8f8f99',
  primary: '#fafafa',
  primaryForeground: '#09090b',
  success: '#22c55e',
  warning: '#f59e0b',
  danger: '#ef4444',
  information: '#60a5fa',
  neutral: '#a1a1aa',
  conflict: '#fb923c',
} as const;

export const GRAPHITE_LIGHT_TOKENS = {
  background: '#fafafa',
  sidebar: '#f4f4f5',
  surface: '#ffffff',
  surfaceElevated: '#e4e4e7',
  surfaceHover: '#f4f4f5',
  border: '#e4e4e7',
  borderStrong: '#d4d4d8',
  foreground: '#09090b',
  foregroundSecondary: '#27272a',
  foregroundMuted: '#52525b',
  foregroundSubtle: '#62626c',
  primary: '#09090b',
  primaryForeground: '#fafafa',
  success: '#16a34a',
  warning: '#d97706',
  danger: '#dc2626',
  information: '#2563eb',
  neutral: '#52525b',
  conflict: '#ea580c',
} as const;

export const CONTROL_HEIGHTS = {
  compact: '28px',
  sm: '32px',
  default: '36px',
  lg: '44px',
} as const;

export const BREAKPOINTS = {
  xs: 320,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1440,
  wide: 1920,
} as const;

export const Z_INDEX = {
  base: 0,
  sticky: 20,
  header: 30,
  drawer: 40,
  popover: 50,
  modal: 60,
  toast: 70,
  tooltip: 80,
} as const;

export type SemanticTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'conflict';

/**
 * Presentation-only mapping for SyncLab domain synchronization states.
 * Does not implement synchronization engine logic.
 */
export type SyncState =
  | 'connected'
  | 'disconnected'
  | 'idle'
  | 'synchronizing'
  | 'pending'
  | 'acknowledged'
  | 'conflict'
  | 'retrying'
  | 'recovering'
  | 'failed'
  | 'paused'
  | 'converged'
  | 'diverged';

export interface SyncStateMetadata {
  readonly state: SyncState;
  readonly label: string;
  readonly tone: SemanticTone;
  readonly description: string;
  readonly animated: boolean;
}

export const SYNC_STATE_META: Readonly<Record<SyncState, SyncStateMetadata>> = {
  connected: {
    state: 'connected',
    label: 'Connected',
    tone: 'success',
    description: 'Transport channel is active.',
    animated: false,
  },
  disconnected: {
    state: 'disconnected',
    label: 'Disconnected',
    tone: 'danger',
    description: 'Transport channel is unreachable.',
    animated: false,
  },
  idle: {
    state: 'idle',
    label: 'Idle',
    tone: 'neutral',
    description: 'No active synchronization cycle.',
    animated: false,
  },
  synchronizing: {
    state: 'synchronizing',
    label: 'Synchronizing',
    tone: 'info',
    description: 'Exchanging operations with peer or server.',
    animated: true,
  },
  pending: {
    state: 'pending',
    label: 'Pending',
    tone: 'warning',
    description: 'Queued locally awaiting acknowledgement.',
    animated: false,
  },
  acknowledged: {
    state: 'acknowledged',
    label: 'Acknowledged',
    tone: 'success',
    description: 'Server confirmed durable receipt.',
    animated: false,
  },
  conflict: {
    state: 'conflict',
    label: 'Conflict',
    tone: 'conflict',
    description: 'Concurrent revisions require resolution.',
    animated: false,
  },
  retrying: {
    state: 'retrying',
    label: 'Retrying',
    tone: 'warning',
    description: 'Backoff retry scheduled after transient error.',
    animated: true,
  },
  recovering: {
    state: 'recovering',
    label: 'Recovering',
    tone: 'info',
    description: 'Rebuilding state from persistent change log.',
    animated: true,
  },
  failed: {
    state: 'failed',
    label: 'Failed',
    tone: 'danger',
    description: 'Operation failed and requires attention.',
    animated: false,
  },
  paused: {
    state: 'paused',
    label: 'Paused',
    tone: 'neutral',
    description: 'Synchronization is paused by user or policy.',
    animated: false,
  },
  converged: {
    state: 'converged',
    label: 'Converged',
    tone: 'success',
    description: 'Replicas match at the same logical state.',
    animated: false,
  },
  diverged: {
    state: 'diverged',
    label: 'Diverged',
    tone: 'conflict',
    description: 'Replicas hold differing uncommitted states.',
    animated: false,
  },
};

export const ALL_SYNC_STATES = Object.keys(SYNC_STATE_META) as readonly SyncState[];
