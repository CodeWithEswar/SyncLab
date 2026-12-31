import { IsometricCube } from './IsometricCube';

export interface DeviceFrameProps {
  readonly cx: number;
  readonly cy: number;
  readonly label: string;
  readonly statusColor: string;
  readonly isolated?: boolean;
  readonly className?: string;
}

/**
 * Clean isometric virtual device slab with screen outline, status dot, and monospace label.
 */
export function DeviceFrame({
  cx,
  cy,
  label,
  statusColor,
  isolated = false,
  className,
}: DeviceFrameProps) {
  return (
    <g className={className}>
      <IsometricCube
        cx={cx}
        cy={cy}
        width={68}
        depth={46}
        height={10}
        topFill={isolated ? 'rgba(245,158,11,0.09)' : 'rgba(96,165,250,0.08)'}
        leftFill="rgba(255,255,255,0.03)"
        rightFill="rgba(255,255,255,0.015)"
        stroke={isolated ? 'rgba(245,158,11,0.58)' : 'rgba(255,255,255,0.28)'}
        strokeWidth={isolated ? 1.25 : 1}
      />
      {/* Status dot centered toward top face */}
      <circle
        cx={cx}
        cy={cy - 10}
        r={3.5}
        fill={statusColor}
        className={isolated ? 'wf-anim-pulse' : undefined}
      />
      <text
        x={cx}
        y={cy + 58}
        textAnchor="middle"
        fill="rgba(255,255,255,0.64)"
        fontFamily="var(--font-mono)"
        fontSize="10"
        letterSpacing="0.06em"
      >
        {label}
      </text>
    </g>
  );
}
