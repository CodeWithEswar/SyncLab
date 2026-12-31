export interface Point2D {
  readonly x: number;
  readonly y: number;
}

const COS_30 = 0.8660254038;
const SIN_30 = 0.5;

/**
 * Shared 30° isometric projection helper ensuring uniform angles and proportions
 * across all five workflow showcase illustrations.
 */
export function iso(x: number, y: number, z = 0, originX = 280, originY = 230): Point2D {
  return {
    x: originX + (x - y) * COS_30,
    y: originY + (x + y) * SIN_30 - z,
  };
}

export function pointsAttr(points: readonly Point2D[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function buildIsoPath(points: readonly Point2D[]): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  if (!first) return '';
  const tail = rest.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} ${tail}`;
}
