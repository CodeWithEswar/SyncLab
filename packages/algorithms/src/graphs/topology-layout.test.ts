import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildUndirectedAdjacencyList,
  computeDeterministicLayout,
  computeGraphBoundingBox,
  findConnectedComponents,
  type LayoutNodeInput,
} from './topology-layout.js';

describe('Phase 22: graph layout & structural traversal algorithms', () => {
  it('computes order-independent deterministic layouts across modes (PBT, TOP-027)', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 8 }),
            layer: fc.integer({ min: 0, max: 3 }),
          }),
          { minLength: 1, maxLength: 12, selector: (n) => n.id },
        ),
        (nodes: LayoutNodeInput[]) => {
          const reversed = [...nodes].reverse();
          for (const mode of ['layered-horizontal', 'layered-vertical', 'radial'] as const) {
            expect(computeDeterministicLayout(nodes, mode)).toEqual(
              computeDeterministicLayout(reversed, mode),
            );
          }
        },
      ),
      { seed: 20261228, numRuns: 30 },
    );
  });

  it('preserves pinned node positions and computes valid connected components & bounding boxes', () => {
    const nodes: LayoutNodeInput[] = [
      { id: 'a', layer: 0, pinned: true, position: { x: 42, y: 99 } },
      { id: 'b', layer: 1 },
      { id: 'c', layer: 2 },
      { id: 'isolated', layer: 0 },
    ];
    const layout = computeDeterministicLayout(nodes, 'layered-horizontal');
    expect(layout['a']).toEqual({ x: 42, y: 99 });
    expect(computeGraphBoundingBox(layout).width).toBeGreaterThan(0);

    const edges = [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'c' },
    ];
    const adj = buildUndirectedAdjacencyList(
      nodes.map((n) => n.id),
      edges,
    );
    expect(adj.get('b')).toEqual(['a', 'c']);
    const comps = findConnectedComponents(
      nodes.map((n) => n.id),
      edges,
    );
    expect(comps).toEqual([['a', 'b', 'c'], ['isolated']]);
  });
});

it('retains manual positions and gives newly registered nodes free slots', () => {
  const fixed = { x: 80, y: 80 };
  const positions = computeDeterministicLayout(
    [
      { id: 'b', layer: 0, position: fixed },
      { id: 'a', layer: 0 },
      { id: 'c', layer: 1 },
    ],
    'manual',
  );
  expect(positions['b']).toEqual(fixed);
  expect(new Set(Object.values(positions).map((p) => JSON.stringify(p))).size).toBe(3);
});
