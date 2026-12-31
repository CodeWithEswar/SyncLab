import { IsometricCube } from './IsometricCube';

export interface ReplicaNodeProps {
  readonly cx: number;
  readonly cy: number;
  readonly label: string;
  readonly accent?: 'blue' | 'emerald' | 'amber' | 'neutral';
  readonly className?: string;
}

const ACCENT_MAP = {
  blue: {
    top: 'rgba(96,165,250,0.12)',
    stroke: 'rgba(96,165,250,0.55)',
    dot: '#60a5fa',
  },
  emerald: {
    top: 'rgba(52,211,153,0.12)',
    stroke: 'rgba(52,211,153,0.55)',
    dot: '#34d399',
  },
  amber: {
    top: 'rgba(251,191,36,0.12)',
    stroke: 'rgba(251,191,36,0.55)',
    dot: '#fbbf24',
  },
  neutral: {
    top: 'rgba(255,255,255,0.06)',
    stroke: 'rgba(255,255,255,0.28)',
    dot: '#a1a1aa',
  },
} as const;

/**
 * Compact isometric replica node with consistent technical styling and status beacon.
 */
export function ReplicaNode({ cx, cy, label, accent = 'neutral', className }: ReplicaNodeProps) {
  const palette = ACCENT_MAP[accent];

  return (
    <g className={className}>
      <IsometricCube
        cx={cx}
        cy={cy}
        width={48}
        depth={48}
        height={24}
        topFill={palette.top}
        leftFill="rgba(255,255,255,0.035)"
        rightFill="rgba(255,255,255,0.018)"
        stroke={palette.stroke}
        strokeWidth={1.1}
      />
      <circle cx={cx} cy={cy - 24} r={3} fill={palette.dot} />
      <text
        x={cx}
        y={cy + 46}
        textAnchor="middle"
        fill="rgba(255,255,255,0.62)"
        fontFamily="var(--font-mono)"
        fontSize="10"
        letterSpacing="0.06em"
      >
        {label}
      </text>
    </g>
  );
}
