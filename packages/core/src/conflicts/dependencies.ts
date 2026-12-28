import { DependencyGraph } from '@synclab/algorithms';

export interface OperationDependencyEdge {
  readonly operationId: string;
  readonly predecessorOperationId: string | null;
}

export interface ConflictDependencyImpact {
  readonly conflictedOperationIds: readonly string[];
  readonly directBlockedIds: readonly string[];
  readonly transitiveBlockedIds: readonly string[];
  readonly eligibleOperationIds: readonly string[];
  readonly hasCycle: boolean;
}

/**
 * Identifies operations blocked by unresolved conflicted predecessors without blocking
 * unrelated records or operations (`CON-016`). Reuses `DependencyGraph` (O(V + E)).
 */
export function analyzeConflictDependencies(
  operations: readonly OperationDependencyEdge[],
  conflictedOperationIds: readonly string[],
): ConflictDependencyImpact {
  const graph = new DependencyGraph();
  const allIds = new Set<string>();

  for (const op of operations) {
    allIds.add(op.operationId);
    graph.addVertex(op.operationId);
    if (op.predecessorOperationId) {
      allIds.add(op.predecessorOperationId);
      graph.addDependency(op.operationId, op.predecessorOperationId);
    }
  }

  const cycle = graph.detectCycle();
  const conflictSet = new Set(conflictedOperationIds);
  const directBlocked = new Set<string>();
  const transitiveBlocked = new Set<string>();

  const queue: { id: string; depth: number }[] = [];
  for (const cid of conflictSet) {
    if (!graph.hasVertex(cid)) continue;
    for (const dep of graph.getDependents(cid)) {
      if (!conflictSet.has(dep) && !directBlocked.has(dep)) {
        directBlocked.add(dep);
        queue.push({ id: dep, depth: 1 });
      }
    }
  }

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item) break;
    for (const dep of graph.getDependents(item.id)) {
      if (conflictSet.has(dep) || directBlocked.has(dep) || transitiveBlocked.has(dep)) {
        continue;
      }
      transitiveBlocked.add(dep);
      queue.push({ id: dep, depth: item.depth + 1 });
    }
  }

  const eligibleOperationIds = Array.from(allIds)
    .filter((id) => !conflictSet.has(id) && !directBlocked.has(id) && !transitiveBlocked.has(id))
    .sort();

  return {
    conflictedOperationIds: Array.from(conflictSet).sort(),
    directBlockedIds: Array.from(directBlocked).sort(),
    transitiveBlockedIds: Array.from(transitiveBlocked).sort(),
    eligibleOperationIds,
    hasCycle: cycle.hasCycle,
  };
}
