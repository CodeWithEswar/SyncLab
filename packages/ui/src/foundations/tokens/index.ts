/**
 * Typed reference tokens mirroring `src/styles/tokens.css` (Phase 40-R8 Zinc/Black Dark Theme).
 * Export names preserved for backwards compatibility across `@synclab/ui` consumers.
 */
export const GRAPHITE_DARK_TOKENS = {
  background: '#09090b',
  sidebar: '#0c0c0e',
  surface: '#18181b',
  surfaceElevated: '#27272a',
  surfaceHover: '#202023',
  border: '#27272a',
  borderStrong: '#3f3f46',
  foreground: '#fafafa',
  foregroundSecondary: '#d4d4d8',
  foregroundMuted: '#a1a1aa',
  foregroundSubtle: '#94949e',
  primary: '#fafafa',
  primaryForeground: '#09090b',
  ring: '#60a5fa',
  interactiveOutline: '#3b82f6',
  selectedBackground: '#172554',
  link: '#93c5fd',
  muted: '#18181b',
  controlBorder: '#3f3f46',
  codeBackground: '#18181b',
  success: '#4ade80',
  warning: '#fbbf24',
  danger: '#f87171',
  information: '#93c5fd',
  neutral: '#a1a1aa',
  conflict: '#fb923c',
} as const;

export const GRAPHITE_LIGHT_TOKENS = {
  background: '#ffffff',
  sidebar: '#f8f9fa',
  surface: '#ffffff',
  surfaceElevated: '#f8f9fa',
  surfaceHover: '#f1f3f5',
  border: '#e5e7eb',
  borderStrong: '#d1d5db',
  foreground: '#1c2024',
  foregroundSecondary: '#1c2024',
  foregroundMuted: '#60646c',
  foregroundSubtle: '#60646c',
  primary: '#1c2024',
  primaryForeground: '#ffffff',
  ring: '#2563eb',
  interactiveOutline: '#2563eb',
  selectedBackground: '#eff6ff',
  link: '#1c2024',
  muted: '#f8f9fa',
  controlBorder: '#80848c',
  codeBackground: '#18181b',
  success: '#30a46c',
  warning: '#f76b15',
  danger: '#e5484d',
  information: '#1d4ed8',
  neutral: '#60646c',
  conflict: '#8145b5',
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
  popover: 65,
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
