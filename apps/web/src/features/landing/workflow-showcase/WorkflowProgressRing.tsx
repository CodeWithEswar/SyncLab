import { useEffect, useRef } from 'react';
import { WORKFLOW_RING_CIRCUMFERENCE } from './hooks/useWorkflowPlayback';

export interface WorkflowProgressRingProps {
  readonly registerProgressRing: (el: SVGCircleElement | null) => void;
  readonly isReducedMotion: boolean;
}

/**
 * Lightweight circular SVG progress ring driven directly via DOM ref (zero frame re-renders).
 */
export function WorkflowProgressRing({
  registerProgressRing,
  isReducedMotion,
}: WorkflowProgressRingProps) {
  const circleRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    registerProgressRing(circleRef.current);
    return () => registerProgressRing(null);
  }, [registerProgressRing]);

  return (
    <svg
      width={28}
      height={28}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="-rotate-90"
    >
      <circle cx="14" cy="14" r="11" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
      <circle
        ref={circleRef}
        cx="14"
        cy="14"
        r="11"
        stroke={isReducedMotion ? 'rgba(255,255,255,0.45)' : '#60a5fa'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={WORKFLOW_RING_CIRCUMFERENCE}
        strokeDashoffset={isReducedMotion ? 0 : WORKFLOW_RING_CIRCUMFERENCE}
      />
    </svg>
  );
}
