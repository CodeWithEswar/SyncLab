import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DependencyGraph, PriorityQueue, topologicalSort } from './index.js';

describe('PriorityQueue', () => {
  it('maintains min-heap ordering for insert, peek, and extract', () => {
    const pq = new PriorityQueue<number>((a, b) => a - b);
    expect(pq.isEmpty()).toBe(true);
    expect(pq.peek()).toBeUndefined();
    expect(pq.extract()).toBeUndefined();

    for (const n of [42, 7, 19, 3, 25, 7, 1]) {
      pq.insert(n);
    }

    expect(pq.size).toBe(7);
    expect(pq.peek()).toBe(1);

    const out: number[] = [];
    while (!pq.isEmpty()) {
      const next = pq.extract();
      if (next !== undefined) out.push(next);
    }
    expect(out).toEqual([1, 3, 7, 7, 19, 25, 42]);
  });

  it('clears all elements cleanly', () => {
    const pq = new PriorityQueue<number>((a, b) => a - b);
    pq.insert(5);
    pq.insert(2);
    pq.clear();
    expect(pq.size).toBe(0);
    expect(pq.isEmpty()).toBe(true);
    expect(pq.peek()).toBeUndefined();
  });
});

describe('DependencyGraph & topologicalSort', () => {
  it('orders diamond graphs deterministically with custom comparator', () => {
    const graph = new DependencyGraph();
    graph.addDependency('B', 'A');
    graph.addDependency('C', 'A');
    graph.addDependency('D', 'B');
    graph.addDependency('D', 'C');

    expect(graph.detectCycle()).toEqual({ hasCycle: false, cycle: [] });

    const res = topologicalSort(graph);
    expect(res.hasCycle).toBe(false);
    expect(res.ordered).toEqual(['A', 'B', 'C', 'D']);

    const revTie = topologicalSort(graph, (a, b) => (a > b ? -1 : a < b ? 1 : 0));
    expect(revTie.ordered).toEqual(['A', 'C', 'B', 'D']);
  });

  it('detects self-loops and multi-node cycles iteratively', () => {
    const selfLoop = new DependencyGraph();
    selfLoop.addDependency('op-1', 'op-1');
    const selfResult = selfLoop.detectCycle();
    expect(selfResult.hasCycle).toBe(true);
    expect(selfResult.cycle).toEqual(['op-1', 'op-1']);

    const tri = new DependencyGraph();
    tri.addDependency('B', 'A');
    tri.addDependency('C', 'B');
    tri.addDependency('A', 'C');
    expect(tri.detectCycle().hasCycle).toBe(true);

    const sortRes = topologicalSort(tri);
    expect(sortRes.hasCycle).toBe(true);
    expect(sortRes.ordered).toEqual([]);
    expect(sortRes.blockedByCycle).toEqual(['A', 'B', 'C']);
  });

  it('handles deep linear chains without call-stack overflow', () => {
    const depth = 5000;
    const graph = new DependencyGraph();
    for (let i = 1; i < depth; i += 1) {
      graph.addDependency(`n${String(i).padStart(5, '0')}`, `n${String(i - 1).padStart(5, '0')}`);
    }
    expect(graph.detectCycle().hasCycle).toBe(false);
    const res = topologicalSort(graph);
    expect(res.hasCycle).toBe(false);
    expect(res.ordered).toHaveLength(depth);
    expect(res.ordered[0]).toBe('n00000');
    expect(res.ordered[depth - 1]).toBe(`n${String(depth - 1).padStart(5, '0')}`);
  });

  it('satisfies topological ordering property on random DAGs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 19 }), fc.integer({ min: 0, max: 19 })), {
          maxLength: 50,
        }),
        (nodeCount, rawEdges) => {
          const graph = new DependencyGraph();
          for (let i = 0; i < nodeCount; i += 1) {
            graph.addVertex(`v${i}`);
          }
          const edges: [string, string][] = [];
          for (const [a, b] of rawEdges) {
            const x = a % nodeCount;
            const y = b % nodeCount;
            if (x < y) {
              graph.addDependency(`v${y}`, `v${x}`);
              edges.push([`v${x}`, `v${y}`]);
            }
          }

          expect(graph.detectCycle().hasCycle).toBe(false);
          const result = topologicalSort(graph);
          expect(result.hasCycle).toBe(false);
          expect(result.ordered).toHaveLength(nodeCount);

          const pos = new Map<string, number>();
          result.ordered.forEach((v, idx) => pos.set(v, idx));
          for (const [pred, dep] of edges) {
            expect((pos.get(pred) ?? -1) < (pos.get(dep) ?? -1)).toBe(true);
          }

          // Deterministic replay produces identical order.
          const repeat = topologicalSort(graph);
          expect(repeat.ordered).toEqual(result.ordered);
        },
      ),
      { numRuns: 100 },
    );
  });
});
