export interface ConnectionPathProps {
  readonly d: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly dashed?: boolean;
  readonly animated?: boolean;
  readonly opacity?: number;
  readonly className?: string;
}

/**
 * Technical dashed/solid connection line between isometric architecture nodes.
 */
export function ConnectionPath({
  d,
  stroke = 'rgba(255,255,255,0.26)',
  strokeWidth = 1.25,
  dashed = false,
  animated = false,
  opacity = 1,
  className,
}: ConnectionPathProps) {
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dashed ? '5 5' : undefined}
      opacity={opacity}
      className={animated ? `wf-anim-dash ${className ?? ''}` : className}
    />
  );
}
