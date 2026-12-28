export interface DependencyCycleResult {
  readonly hasCycle: boolean;
  readonly cycle: readonly string[];
}

/**
 * Pure directed dependency graph where edge `predecessor -> dependent`
 * means `predecessor` must complete before `dependent`.
 * All traversal algorithms are iterative to avoid call-stack overflow on deep chains.
 */
export class DependencyGraph {
  private readonly vertices = new Set<string>();
  private readonly dependentsMap = new Map<string, Set<string>>();
  private readonly predecessorsMap = new Map<string, Set<string>>();

  public addVertex(id: string): void {
    if (this.vertices.has(id)) return;
    this.vertices.add(id);
    this.dependentsMap.set(id, new Set());
    this.predecessorsMap.set(id, new Set());
  }

  /**
   * Declares that `dependentId` depends on `predecessorId`.
   * Both vertices are added if not already present.
   */
  public addDependency(dependentId: string, predecessorId: string): void {
    this.addVertex(dependentId);
    this.addVertex(predecessorId);
    this.dependentsMap.get(predecessorId)?.add(dependentId);
    this.predecessorsMap.get(dependentId)?.add(predecessorId);
  }

  public hasVertex(id: string): boolean {
    return this.vertices.has(id);
  }

  public getVertices(): readonly string[] {
    return Array.from(this.vertices);
  }

  public getPredecessors(id: string): readonly string[] {
    const preds = this.predecessorsMap.get(id);
    return preds ? Array.from(preds) : [];
  }

  public getDependents(id: string): readonly string[] {
    const deps = this.dependentsMap.get(id);
    return deps ? Array.from(deps) : [];
  }

  /**
   * Detects self-loops and multi-node cycles using iterative 3-color DFS.
   * Time complexity: O(V + E). Space complexity: O(V).
   */
  public detectCycle(): DependencyCycleResult {
    // 0 = unvisited, 1 = visiting (on stack), 2 = visited
    const color = new Map<string, 0 | 1 | 2>();
    const orderedVertices = Array.from(this.vertices).sort();

    for (const v of orderedVertices) {
      color.set(v, 0);
    }

    for (const start of orderedVertices) {
      if (color.get(start) !== 0) continue;

      const stack: { node: string; neighbors: string[]; index: number }[] = [
        {
          node: start,
          neighbors: Array.from(this.dependentsMap.get(start) ?? []).sort(),
          index: 0,
        },
      ];
      const pathIndex = new Map<string, number>();
      color.set(start, 1);
      pathIndex.set(start, 0);

      while (stack.length > 0) {
        const frame = stack[stack.length - 1];
        if (!frame) break;

        if (frame.index < frame.neighbors.length) {
          const next = frame.neighbors[frame.index];
          frame.index += 1;
          if (!next) continue;

          if (next === frame.node) {
            return { hasCycle: true, cycle: [frame.node, frame.node] };
          }

          const nextColor = color.get(next) ?? 0;
          if (nextColor === 1) {
            const startIdx = pathIndex.get(next) ?? 0;
            const cycle = stack.slice(startIdx).map((f) => f.node);
            cycle.push(next);
            return { hasCycle: true, cycle };
          }

          if (nextColor === 0) {
            color.set(next, 1);
            pathIndex.set(next, stack.length);
            stack.push({
              node: next,
              neighbors: Array.from(this.dependentsMap.get(next) ?? []).sort(),
              index: 0,
            });
          }
        } else {
          color.set(frame.node, 2);
          pathIndex.delete(frame.node);
          stack.pop();
        }
      }
    }

    return { hasCycle: false, cycle: [] };
  }
}
