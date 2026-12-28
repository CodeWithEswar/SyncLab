import { PriorityQueue, type Comparator } from '../queues/priority-queue.js';
import type { DependencyGraph } from './dependency-graph.js';

export interface TopologicalSortResult {
  readonly ordered: readonly string[];
  readonly blockedByCycle: readonly string[];
  readonly hasCycle: boolean;
}

/**
 * Deterministic Kahn's topological sort backed by a binary min-heap `PriorityQueue`.
 * Guarantees equivalent graphs and tie-breakers produce identical orderings.
 *
 * Time complexity: O((V + E) log V).
 * Space complexity: O(V + E).
 */
export function topologicalSort(
  graph: DependencyGraph,
  compare: Comparator<string> = (a, b) => (a < b ? -1 : a > b ? 1 : 0),
): TopologicalSortResult {
  const vertices = graph.getVertices();
  const inDegree = new Map<string, number>();

  for (const v of vertices) {
    inDegree.set(v, graph.getPredecessors(v).length);
  }

  const ready = new PriorityQueue<string>(compare);
  for (const v of vertices) {
    if ((inDegree.get(v) ?? 0) === 0) {
      ready.insert(v);
    }
  }

  const ordered: string[] = [];
  while (!ready.isEmpty()) {
    const current = ready.extract();
    if (current === undefined) break;
    ordered.push(current);

    for (const dependent of graph.getDependents(current)) {
      const nextDeg = (inDegree.get(dependent) ?? 0) - 1;
      inDegree.set(dependent, nextDeg);
      if (nextDeg === 0) {
        ready.insert(dependent);
      }
    }
  }

  if (ordered.length === vertices.length) {
    return { ordered, blockedByCycle: [], hasCycle: false };
  }

  const orderedSet = new Set(ordered);
  const blockedByCycle = vertices.filter((v) => !orderedSet.has(v)).sort(compare);
  return { ordered, blockedByCycle, hasCycle: true };
}
