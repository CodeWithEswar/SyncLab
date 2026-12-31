import { iso, pointsAttr } from './isometric-math';

export interface IsometricCubeProps {
  readonly cx: number;
  readonly cy: number;
  readonly cz?: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly topFill?: string;
  readonly leftFill?: string;
  readonly rightFill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly strokeDasharray?: string;
  readonly opacity?: number;
  readonly className?: string;
}

/**
 * Reusable 3D isometric prism rendered with crisp technical line work and restrained shading.
 */
export function IsometricCube({
  cx,
  cy,
  cz = 0,
  width,
  depth,
  height,
  topFill = 'rgba(255,255,255,0.06)',
  leftFill = 'rgba(255,255,255,0.025)',
  rightFill = 'rgba(255,255,255,0.015)',
  stroke = 'rgba(255,255,255,0.22)',
  strokeWidth = 1,
  strokeDasharray,
  opacity = 1,
  className,
}: IsometricCubeProps) {
  const hw = width / 2;
  const hd = depth / 2;

  const t1 = iso(-hw, -hd, cz + height, cx, cy);
  const t2 = iso(hw, -hd, cz + height, cx, cy);
  const t3 = iso(hw, hd, cz + height, cx, cy);
  const t4 = iso(-hw, hd, cz + height, cx, cy);

  const b2 = iso(hw, -hd, cz, cx, cy);
  const b3 = iso(hw, hd, cz, cx, cy);
  const b4 = iso(-hw, hd, cz, cx, cy);

  return (
    <g opacity={opacity} className={className}>
      {/* Left face */}
      <polygon
        points={pointsAttr([t4, t3, b3, b4])}
        fill={leftFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
      {/* Right face */}
      <polygon
        points={pointsAttr([t3, t2, b2, b3])}
        fill={rightFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
      {/* Top face */}
      <polygon
        points={pointsAttr([t1, t2, t3, t4])}
        fill={topFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
    </g>
  );
}
