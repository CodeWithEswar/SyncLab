import { useEffect, useState } from 'react';

export type NetworkVisualState = 'connected' | 'partition' | 'pending' | 'recovery' | 'converged';

export interface NetworkStateMeta {
  readonly id: NetworkVisualState;
  readonly label: string;
  readonly caption: string;
  readonly durationMs: number;
}

export const NETWORK_STATE_SEQUENCE: readonly NetworkStateMeta[] = [
  {
    id: 'connected',
    label: 'Connected',
    caption: 'Replicas synced along healthy links',
    durationMs: 3600,
  },
  {
    id: 'partition',
    label: 'Partition',
    caption: 'Links interrupted mid-flight',
    durationMs: 2800,
  },
  {
    id: 'pending',
    label: 'Pending',
    caption: 'Isolated replicas queue durable outbox writes',
    durationMs: 3000,
  },
  {
    id: 'recovery',
    label: 'Recovery',
    caption: 'Reconnecting via cached receipts',
    durationMs: 2800,
  },
  {
    id: 'converged',
    label: 'Converged',
    caption: 'All replicas reconciled cleanly',
    durationMs: 3200,
  },
];

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Deterministic 5-state cycle controller for the illustrative Convergence Network (HERO-007, HERO-008).
 * Freezes cleanly when `prefers-reduced-motion` is enabled or when paused/offscreen.
 */
export function useNetworkAnimation(active: boolean) {
  const [reducedMotion, setReducedMotion] = useState(readReducedMotion);
  const [index, setIndex] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const isRunning = active && !reducedMotion && !manualPaused;
  const current = NETWORK_STATE_SEQUENCE[index] ?? NETWORK_STATE_SEQUENCE[0];

  useEffect(() => {
    if (!isRunning || !current) return undefined;
    const timer = window.setTimeout(() => {
      setIndex((prev) => (prev + 1) % NETWORK_STATE_SEQUENCE.length);
    }, current.durationMs);
    return () => window.clearTimeout(timer);
  }, [current, index, isRunning]);

  return {
    state: current?.id ?? 'connected',
    meta: current ?? NETWORK_STATE_SEQUENCE[0],
    index,
    setStateIndex: (next: number) => {
      setIndex(Math.max(0, Math.min(NETWORK_STATE_SEQUENCE.length - 1, next)));
    },
    reducedMotion,
    isRunning,
    manualPaused,
    togglePause: () => setManualPaused((prev) => !prev),
  };
}
