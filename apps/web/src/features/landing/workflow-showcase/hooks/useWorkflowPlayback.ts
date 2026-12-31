import { useCallback, useEffect, useRef, useState } from 'react';
import {
  WORKFLOW_STAGE_DURATION_MS,
  WORKFLOW_STAGES,
  type WorkflowStageId,
} from '../workflow-registry';

export type WorkflowPauseReason = 'user' | 'hover' | 'focus' | 'hidden' | 'reduced-motion';

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface WorkflowPlaybackController {
  readonly activeStageId: WorkflowStageId;
  readonly activeIndex: number;
  readonly stageDuration: number;
  readonly isPlaying: boolean;
  readonly userPaused: boolean;
  readonly isReducedMotion: boolean;
  readonly pauseReasons: readonly WorkflowPauseReason[];
  /** Imperative ref subscriber so progress rings animate at 60fps with ZERO React re-renders. */
  readonly registerProgressRing: (el: SVGCircleElement | null) => void;
  readonly selectStage: (id: WorkflowStageId) => void;
  readonly toggleUserPause: () => void;
  readonly setHoverPaused: (paused: boolean) => void;
  readonly setFocusPaused: (paused: boolean) => void;
}

const RING_RADIUS = 11;
export const WORKFLOW_RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Single centralized monotonic playback controller for the Engineering Workflow Showcase.
 * Drives automatic stage advancement and updates the circular progress ring directly via DOM ref.
 */
export function useWorkflowPlayback(
  isVisible: boolean,
  stageDuration = WORKFLOW_STAGE_DURATION_MS,
): WorkflowPlaybackController {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isReducedMotion, setIsReducedMotion] = useState(readReducedMotion);
  const [userPaused, setUserPaused] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);

  const elapsedRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const ringRef = useRef<SVGCircleElement | null>(null);

  const applyRingProgress = useCallback(
    (elapsed: number) => {
      const ring = ringRef.current;
      if (!ring) return;
      const ratio = Math.max(0, Math.min(1, elapsed / stageDuration));
      const offset = WORKFLOW_RING_CIRCUMFERENCE * (1 - ratio);
      ring.style.strokeDashoffset = `${offset.toFixed(2)}`;
    },
    [stageDuration],
  );

  const registerProgressRing = useCallback(
    (el: SVGCircleElement | null) => {
      ringRef.current = el;
      if (el) {
        applyRingProgress(elapsedRef.current);
      }
    },
    [applyRingProgress],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setIsReducedMotion(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const pauseReasons: WorkflowPauseReason[] = [];
  if (userPaused) pauseReasons.push('user');
  if (hoverPaused) pauseReasons.push('hover');
  if (focusPaused) pauseReasons.push('focus');
  if (!isVisible) pauseReasons.push('hidden');
  if (isReducedMotion) pauseReasons.push('reduced-motion');

  const isPlaying = pauseReasons.length === 0;

  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return undefined;
    }

    let rafId = 0;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = Math.max(0, Math.min(100, now - lastFrameRef.current));
      lastFrameRef.current = now;
      elapsedRef.current += delta;

      if (elapsedRef.current >= stageDuration) {
        elapsedRef.current = 0;
        applyRingProgress(0);
        setActiveIndex((prev) => (prev + 1) % WORKFLOW_STAGES.length);
        return;
      }

      applyRingProgress(elapsedRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [activeIndex, applyRingProgress, isPlaying, stageDuration]);

  const selectStage = useCallback(
    (id: WorkflowStageId) => {
      const idx = WORKFLOW_STAGES.findIndex((s) => s.id === id);
      if (idx === -1) return;
      elapsedRef.current = 0;
      lastFrameRef.current = null;
      applyRingProgress(0);
      setActiveIndex(idx);
      // Preserves explicit user pause preference when switching stages manually.
    },
    [applyRingProgress],
  );

  const toggleUserPause = useCallback(() => {
    setUserPaused((prev) => !prev);
  }, []);

  const activeStage = WORKFLOW_STAGES[activeIndex] ?? WORKFLOW_STAGES[0];

  return {
    activeStageId: activeStage?.id ?? 'build',
    activeIndex,
    stageDuration,
    isPlaying,
    userPaused,
    isReducedMotion,
    pauseReasons,
    registerProgressRing,
    selectStage,
    toggleUserPause,
    setHoverPaused,
    setFocusPaused,
  };
}
