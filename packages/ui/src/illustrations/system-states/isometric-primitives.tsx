/**
 * Shared theme-aware isometric SVG primitives derived from SyncLab's Graphite
 * ReplicaStack geometry. Uses CSS custom properties so every illustration renders
 * with balanced depth in both Graphite Dark and Light modes.
 */

import { useId } from 'react';
const COS30 = 0.8660254;
const SIN30 = 0.5;

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export function isoProject(x: number, y: number, z: number, ox: number, oy: number): Point2D {
  return {
    x: ox + (x - y) * COS30,
    y: oy + (x + y) * SIN30 - z,
  };
}

export function toPoints(points: readonly Point2D[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export interface IsoCubeProps {
  readonly cx: number;
  readonly cy: number;
  readonly cz?: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly tone?: 'neutral' | 'elevated' | 'accent' | 'danger' | 'warning' | 'success' | 'info';
  readonly dashed?: boolean;
  readonly opacity?: number;
  readonly className?: string;
}

function resolveTone(tone: NonNullable<IsoCubeProps['tone']>) {
  switch (tone) {
    case 'elevated':
      return {
        top: 'var(--surface)',
        left: 'var(--surface-elevated)',
        right: 'var(--sidebar)',
        stroke: 'var(--border-strong)',
      };
    case 'accent':
      return {
        top: 'var(--foreground)',
        left: 'var(--foreground-secondary)',
        right: 'var(--foreground-muted)',
        stroke: 'var(--foreground)',
      };
    case 'danger':
      return {
        top: 'var(--danger-bg)',
        left: 'var(--surface-elevated)',
        right: 'var(--sidebar)',
        stroke: 'var(--danger)',
      };
    case 'warning':
      return {
        top: 'var(--warning-bg)',
        left: 'var(--surface-elevated)',
        right: 'var(--sidebar)',
        stroke: 'var(--warning)',
      };
    case 'success':
      return {
        top: 'var(--success-bg)',
        left: 'var(--surface-elevated)',
        right: 'var(--sidebar)',
        stroke: 'var(--success)',
      };
    case 'info':
      return {
        top: 'var(--information-bg)',
        left: 'var(--surface-elevated)',
        right: 'var(--sidebar)',
        stroke: 'var(--information)',
      };
    default:
      return {
        top: 'var(--surface-elevated)',
        left: 'var(--surface)',
        right: 'var(--sidebar)',
        stroke: 'var(--border-strong)',
      };
  }
}

export function IsoCube({
  cx,
  cy,
  cz = 0,
  w,
  d,
  h,
  tone = 'neutral',
  dashed = false,
  opacity = 1,
  className,
}: IsoCubeProps) {
  const id = useId();
  const hw = w / 2;
  const hd = d / 2;
  const colors = resolveTone(tone);

  const t1 = isoProject(-hw, -hd, cz + h, cx, cy);
  const t2 = isoProject(hw, -hd, cz + h, cx, cy);
  const t3 = isoProject(hw, hd, cz + h, cx, cy);
  const t4 = isoProject(-hw, hd, cz + h, cx, cy);

  const b2 = isoProject(hw, -hd, cz, cx, cy);
  const b3 = isoProject(hw, hd, cz, cx, cy);
  const b4 = isoProject(-hw, hd, cz, cx, cy);

  const dashAttr = dashed ? '4 4' : undefined;

  return (
    <g opacity={opacity} className={className}>
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="0.8">
          <stop stopColor={colors.top} />
          <stop
            offset="1"
            stopColor="var(--foreground-muted)"
            stopOpacity={tone === 'elevated' ? 0.7 : 0.42}
          />
        </linearGradient>
      </defs>
      {dashed ? null : (
        <>
          <polygon
            points={toPoints([t4, t3, b3, b4])}
            fill={`color-mix(in srgb, ${colors.left} 74%, var(--foreground-muted))`}
            stroke={colors.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points={toPoints([t3, t2, b2, b3])}
            fill={colors.right}
            stroke={colors.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </>
      )}
      <polygon
        points={toPoints([t1, t2, t3, t4])}
        fill={dashed ? 'none' : `url(#${id})`}
        stroke={colors.stroke}
        strokeWidth={dashed ? 1.25 : 1}
        strokeDasharray={dashAttr}
        strokeLinejoin="round"
      />
      {!dashed && (
        <path
          d={`M${t4.x} ${t4.y}L${t3.x} ${t3.y}L${t2.x} ${t2.y}`}
          stroke="var(--foreground)"
          strokeOpacity=".25"
          strokeLinejoin="round"
        />
      )}
      {dashed ? (
        <>
          <line
            x1={t4.x}
            y1={t4.y}
            x2={b4.x}
            y2={b4.y}
            stroke={colors.stroke}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <line
            x1={t3.x}
            y1={t3.y}
            x2={b3.x}
            y2={b3.y}
            stroke={colors.stroke}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <line
            x1={t2.x}
            y1={t2.y}
            x2={b2.x}
            y2={b2.y}
            stroke={colors.stroke}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        </>
      ) : null}
    </g>
  );
}

export function IsoGrid({
  cx,
  cy,
  size = 76,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly size?: number;
}) {
  const steps = [-1, -0.5, 0, 0.5, 1];
  return (
    <g stroke="var(--border)" strokeWidth="0.75" opacity="0.65">
      {steps.map((step) => {
        const a = isoProject(step * size, -size, 0, cx, cy);
        const b = isoProject(step * size, size, 0, cx, cy);
        const c = isoProject(-size, step * size, 0, cx, cy);
        const d = isoProject(size, step * size, 0, cx, cy);
        return (
          <g key={step}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
            <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} />
          </g>
        );
      })}
    </g>
  );
}

export function IsoDot({
  cx,
  cy,
  color = 'var(--foreground)',
  r = 3.5,
  pulse = false,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly color?: string;
  readonly r?: number;
  readonly pulse?: boolean;
}) {
  return (
    <g>
      {pulse ? (
        <circle
          cx={cx}
          cy={cy}
          r={r + 4}
          fill="none"
          stroke={color}
          strokeWidth="1.25"
          className="sys-anim-pulse-ring"
        />
      ) : null}
      <circle cx={cx} cy={cy} r={r} fill={color} />
    </g>
  );
}
