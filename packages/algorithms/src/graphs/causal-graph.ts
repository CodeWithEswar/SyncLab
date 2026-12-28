import { DependencyGraph } from './dependency-graph.js';
import { topologicalSort, type TopologicalSortResult } from './topological-sort.js';

export type CausalEdgeKind =
  'local_sequence' | 'message_delivery' | 'explicit_dependency' | 'inferred_causal';

export interface CausalGraphNode {
  readonly id: string;
  readonly replicaId: string;
  readonly label: string;
  readonly lamport: string;
  readonly vector: Readonly<Record<string, string>>;
}

export interface CausalGraphEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: CausalEdgeKind;
  readonly observed: boolean;
}

/**
 * Bounded causal event graph reusing `DependencyGraph` and Kahn `topologicalSort`.
 * Distinguishes directly observed edges from inferred relationships (`CLK-029`).
 * Traversal complexity: O(V + E).
 */
export class CausalGraph {
  private readonly graph = new DependencyGraph();
  private readonly nodes = new Map<string, CausalGraphNode>();
  private readonly edges: CausalGraphEdge[] = [];

  constructor(private readonly maxNodes = 500) {}

  public addNode(node: CausalGraphNode): void {
    if (!this.nodes.has(node.id) && this.nodes.size >= this.maxNodes) {
      throw new Error(`CausalGraph node limit (${this.maxNodes}) exceeded.`);
    }
    this.nodes.set(node.id, node);
    this.graph.addVertex(node.id);
  }

  public addEdge(edge: CausalGraphEdge): void {
    if (!this.nodes.has(edge.from) || !this.nodes.has(edge.to)) {
      throw new Error(`CausalGraph edge endpoints must exist (${edge.from} -> ${edge.to}).`);
    }
    this.graph.addDependency(edge.to, edge.from);
    this.edges.push(edge);
  }

  public getNodes(): readonly CausalGraphNode[] {
    return Array.from(this.nodes.values());
  }

  public getEdges(): readonly CausalGraphEdge[] {
    return this.edges;
  }

  public sortTopologically(): TopologicalSortResult {
    return topologicalSort(this.graph);
  }

  public getAncestors(nodeId: string, maxVisited = 200): readonly string[] {
    const visited = new Set<string>();
    const stack = [...this.graph.getPredecessors(nodeId)];
    while (stack.length > 0 && visited.size < maxVisited) {
      const current = stack.pop();
      if (!current || visited.has(current)) continue;
      visited.add(current);
      for (const pred of this.graph.getPredecessors(current)) {
        if (!visited.has(pred)) stack.push(pred);
      }
    }
    return Array.from(visited).sort();
  }

  public getDescendants(nodeId: string, maxVisited = 200): readonly string[] {
    const visited = new Set<string>();
    const stack = [...this.graph.getDependents(nodeId)];
    while (stack.length > 0 && visited.size < maxVisited) {
      const current = stack.pop();
      if (!current || visited.has(current)) continue;
      visited.add(current);
      for (const dep of this.graph.getDependents(current)) {
        if (!visited.has(dep)) stack.push(dep);
      }
    }
    return Array.from(visited).sort();
  }
}
