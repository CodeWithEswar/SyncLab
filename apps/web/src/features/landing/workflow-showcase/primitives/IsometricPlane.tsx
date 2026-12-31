import { iso, pointsAttr } from './isometric-math';

export interface IsometricPlaneProps {
  readonly cx: number;
  readonly cy: number;
  readonly cz?: number;
  readonly width: number;
  readonly depth: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly strokeDasharray?: string;
  readonly gridLines?: boolean;
  readonly className?: string;
}

/**
 * Translucent isometric sheet for layered architecture diagrams and stage bases.
 */
export function IsometricPlane({
  cx,
  cy,
  cz = 0,
  width,
  depth,
  fill = 'rgba(255,255,255,0.03)',
  stroke = 'rgba(255,255,255,0.2)',
  strokeWidth = 1,
  strokeDasharray,
  gridLines = false,
  className,
}: IsometricPlaneProps) {
  const hw = width / 2;
  const hd = depth / 2;

  const p1 = iso(-hw, -hd, cz, cx, cy);
  const p2 = iso(hw, -hd, cz, cx, cy);
  const p3 = iso(hw, hd, cz, cx, cy);
  const p4 = iso(-hw, hd, cz, cx, cy);

  return (
    <g className={className}>
      <polygon
        points={pointsAttr([p1, p2, p3, p4])}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
      {gridLines ? (
        <g stroke="rgba(255,255,255,0.08)" strokeWidth="0.75">
          {[-0.25, 0, 0.25].map((t) => {
            const a = iso(width * t, -hd, cz, cx, cy);
            const b = iso(width * t, hd, cz, cx, cy);
            const c = iso(-hw, depth * t, cz, cx, cy);
            const d = iso(hw, depth * t, cz, cx, cy);
            return (
              <g key={t}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} />
              </g>
            );
          })}
        </g>
      ) : null}
    </g>
  );
}
