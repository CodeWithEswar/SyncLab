import type { GraphPoint, TopologyLayoutMode } from '@synclab/algorithms';

export const TOPOLOGY_FORMAT_VERSION = 1 as const;

export type TopologyNodeKind =
  | 'virtual-device'
  | 'transport-boundary'
  | 'synchronization-api'
  | 'authoritative-database'
  | 'realtime-service';

export type TransportRelationship =
  | 'device-to-transport'
  | 'transport-to-sync-api'
  | 'sync-api-to-database'
  | 'device-to-realtime-service';

export type TopologyEdgeVisualState =
  | 'enabled'
  | 'isolated'
  | 'request_observed'
  | 'response_observed'
  | 'retry_waiting'
  | 'failure'
  | 'unknown';

export interface TopologyNode {
  readonly id: string;
  readonly kind: TopologyNodeKind;
  readonly resourceId: string;
  readonly label: string;
  readonly layer: number;
  readonly position: GraphPoint;
  readonly pinned: boolean;
  readonly hidden: boolean;
  readonly presentationVersion: number;
  readonly status: string;
  readonly metadata: Readonly<Record<string, string | number | boolean | null>>;
}

export interface TopologyEdge {
  readonly id: string;
  readonly sourceNodeId: string;
  readonly targetNodeId: string;
  readonly relationship: TransportRelationship;
  readonly state: TopologyEdgeVisualState;
  readonly label: string;
}

export interface TopologyLayoutNodeEntry {
  readonly nodeId: string;
  readonly position: GraphPoint;
  readonly pinned: boolean;
  readonly hidden: boolean;
}

export interface TopologyLayoutV1 {
  readonly layoutId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly formatVersion: typeof TOPOLOGY_FORMAT_VERSION;
  readonly revision: number;
  readonly layoutMode: TopologyLayoutMode;
  readonly nodes: readonly TopologyLayoutNodeEntry[];
  readonly updatedAt: string;
}

export interface TopologyGraphProjection {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly nodes: readonly TopologyNode[];
  readonly edges: readonly TopologyEdge[];
  readonly hiddenNodeIds: readonly string[];
  readonly missingResourceIds: readonly string[];
}

export type TopologyTrafficOperation =
  'push' | 'pull' | 'receipt' | 'checkpoint' | 'snapshot' | 'realtime' | 'lifecycle';

export interface TopologyTrafficEvent {
  readonly eventId: string;
  readonly correlationId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly executionGeneration: number;
  readonly direction: 'outbound' | 'inbound' | 'local';
  readonly operation: TopologyTrafficOperation;
  readonly stage: string;
  readonly outcome: 'ok' | 'blocked' | 'uncertain' | 'error' | 'info';
  readonly summary: string;
  readonly durationMs?: number;
  readonly observedAt: string;
}

export const TOPOLOGY_LIMITS = {
  maxNodes: 200,
  maxEdges: 400,
  maxImportBytes: 131_072,
  maxCoordMagnitude: 100_000,
  maxTrafficBufferSize: 150,
  maxUndoHistory: 30,
} as const;
