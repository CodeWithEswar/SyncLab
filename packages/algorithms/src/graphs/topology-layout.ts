export interface GraphPoint {
  readonly x: number;
  readonly y: number;
}

export interface LayoutNodeInput {
  readonly id: string;
  readonly layer: number;
  readonly width?: number;
  readonly height?: number;
  readonly pinned?: boolean;
  readonly position?: GraphPoint;
}

export interface LayoutEdgeInput {
  readonly id: string;
  readonly source: string;
  readonly target: string;
}

export type TopologyLayoutMode = 'manual' | 'layered-horizontal' | 'layered-vertical' | 'radial';

export interface GraphBoundingBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
}

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function buildUndirectedAdjacencyList(
  nodeIds: readonly string[],
  edges: readonly LayoutEdgeInput[],
): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, Set<string>>();
  for (const id of nodeIds) {
    map.set(id, new Set<string>());
  }
  for (const e of edges) {
    const src = map.get(e.source);
    const dst = map.get(e.target);
    if (!src || !dst) continue;
    src.add(e.target);
    dst.add(e.source);
  }
  const out = new Map<string, readonly string[]>();
  for (const [id, neighbors] of map.entries()) {
    out.set(id, Array.from(neighbors).sort(compareUtf16));
  }
  return out;
}

/**
 * Breadth-first traversal returning reachable node IDs in deterministic UTF-16 order.
 * Complexity: O(V + E).
 */
export function bfsReachableNodes(
  startId: string,
  adjacency: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  if (!adjacency.has(startId)) return [];
  const visited = new Set<string>([startId]);
  const queue: string[] = [startId];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (!cur) continue;
    const neighbors = adjacency.get(cur) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return queue;
}

/**
 * Computes structural connected components across the graph.
 * Complexity: O(V + E). Structural connectivity does NOT imply runtime reachability (`TOP-009`).
 */
export function findConnectedComponents(
  nodeIds: readonly string[],
  edges: readonly LayoutEdgeInput[],
): readonly (readonly string[])[] {
  const adjacency = buildUndirectedAdjacencyList(nodeIds, edges);
  const visited = new Set<string>();
  const sortedIds = [...nodeIds].sort(compareUtf16);
  const components: string[][] = [];

  for (const id of sortedIds) {
    if (visited.has(id)) continue;
    const comp = bfsReachableNodes(id, adjacency);
    for (const member of comp) visited.add(member);
    components.push([...comp].sort(compareUtf16));
  }
  return components;
}

/**
 * Deterministic topology layout engine (`TOP-027`).
 * Guarantees identical coordinates regardless of input array order.
 * Respects `pinned` node positions when supplied.
 */
export function computeDeterministicLayout(
  nodes: readonly LayoutNodeInput[],
  mode: TopologyLayoutMode,
  options: {
    readonly horizontalSpacing?: number;
    readonly verticalSpacing?: number;
    readonly radialRadius?: number;
    readonly origin?: GraphPoint;
  } = {},
): Readonly<Record<string, GraphPoint>> {
  const hGap = Math.max(
    options.horizontalSpacing ?? 320,
    ...nodes.map((n) => (n.width ?? 220) + 80),
  );
  const vGap = Math.max(
    options.verticalSpacing ?? 176,
    ...nodes.map((n) => (n.height ?? 110) + 60),
  );
  const radius = Math.max(
    options.radialRadius ?? 320,
    Math.ceil((Math.hypot(hGap, vGap) * nodes.length) / (2 * Math.PI)),
  );
  const originX = options.origin?.x ?? 80;
  const originY = options.origin?.y ?? 80;

  const result: Record<string, GraphPoint> = {};
  const ordered = [...nodes].sort((a, b) =>
    a.layer !== b.layer ? a.layer - b.layer : compareUtf16(a.id, b.id),
  );

  if (mode === 'manual') {
    const fallback = computeDeterministicLayout(nodes, 'layered-horizontal', options);
    const occupied = ordered.flatMap((n) => (n.position ? [n.position] : []));
    for (const n of ordered) {
      if (n.position) {
        result[n.id] = n.position;
        continue;
      }
      let point = fallback[n.id] ?? { x: originX, y: originY };
      while (
        occupied.some((p) => Math.abs(p.x - point.x) < hGap && Math.abs(p.y - point.y) < vGap)
      ) {
        point = { x: point.x, y: point.y + vGap };
      }
      result[n.id] = point;
      occupied.push(point);
    }
    return result;
  }

  if (mode === 'radial') {
    const center = ordered.find((n) => n.layer === 1) ?? ordered[0];
    const outer = ordered.filter((n) => n.id !== center?.id);
    if (center) {
      result[center.id] =
        center.pinned && center.position
          ? center.position
          : { x: originX + radius, y: originY + radius };
    }
    const step = outer.length > 0 ? (2 * Math.PI) / outer.length : 0;
    for (let i = 0; i < outer.length; i++) {
      const n = outer[i];
      if (!n) continue;
      if (n.pinned && n.position) {
        result[n.id] = n.position;
        continue;
      }
      const angle = i * step - Math.PI / 2;
      result[n.id] = {
        x: Math.round(originX + radius + Math.cos(angle) * radius),
        y: Math.round(originY + radius + Math.sin(angle) * radius),
      };
    }
    return result;
  }

  // Group nodes deterministically by layer
  const layers = new Map<number, LayoutNodeInput[]>();
  for (const n of ordered) {
    const bucket = layers.get(n.layer) ?? [];
    bucket.push(n);
    layers.set(n.layer, bucket);
  }
  const layerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxLayerSize = Math.max(1, ...Array.from(layers.values()).map((b) => b.length));

  for (let li = 0; li < layerKeys.length; li++) {
    const lk = layerKeys[li];
    if (lk === undefined) continue;
    const bucket = layers.get(lk) ?? [];
    const offset =
      ((maxLayerSize - bucket.length) * (mode === 'layered-horizontal' ? vGap : hGap)) / 2;

    for (let idx = 0; idx < bucket.length; idx++) {
      const n = bucket[idx];
      if (!n) continue;
      if (n.pinned && n.position) {
        result[n.id] = n.position;
        continue;
      }
      if (mode === 'layered-horizontal') {
        result[n.id] = {
          x: Math.round(originX + li * hGap),
          y: Math.round(originY + offset + idx * vGap),
        };
      } else {
        result[n.id] = {
          x: Math.round(originX + offset + idx * hGap),
          y: Math.round(originY + li * vGap),
        };
      }
    }
  }

  return result;
}

export function computeGraphBoundingBox(
  positions: Readonly<Record<string, GraphPoint>>,
  defaultWidth = 220,
  defaultHeight = 110,
): GraphBoundingBox {
  const pts = Object.values(positions);
  if (pts.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x + defaultWidth > maxX) maxX = p.x + defaultWidth;
    if (p.y + defaultHeight > maxY) maxY = p.y + defaultHeight;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}
