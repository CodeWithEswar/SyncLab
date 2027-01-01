import {
  FORBIDDEN_DIFF_KEYS,
  computeDeterministicLayout,
  type GraphPoint,
  type TopologyLayoutMode,
} from '@synclab/algorithms';
import type { ManagedDeviceRecord } from '../devices/runtime-manager.js';
import {
  TOPOLOGY_FORMAT_VERSION,
  TOPOLOGY_LIMITS,
  type TopologyEdge,
  type TopologyGraphProjection,
  type TopologyLayoutV1,
  type TopologyNode,
} from './contracts.js';

export function buildStableNodeId(kind: TopologyNode['kind'], resourceId: string): string {
  return `${kind}:${resourceId}`;
}

/**
 * Projects authoritative domain state (Phase 21 devices + real SyncLab infrastructure)
 * into a React-Flow-ready topology model without duplicating device state (`TOP-001`–`003`, `TOP-028`).
 */
export function projectTopologyGraph(input: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly devices: readonly ManagedDeviceRecord[];
  readonly savedLayout?: TopologyLayoutV1 | null;
  readonly layoutMode?: TopologyLayoutMode;
  readonly apiReachable?: boolean | null;
  readonly databaseReady?: boolean | null;
  readonly realtimeEnabled?: boolean;
}): TopologyGraphProjection {
  const layoutMap = new Map((input.savedLayout?.nodes ?? []).map((n) => [n.nodeId, n] as const));
  const mode = input.layoutMode ?? input.savedLayout?.layoutMode ?? 'layered-horizontal';

  const scopedDevices = input.devices.filter(
    (d) =>
      d.identity.workspaceId === input.workspaceId &&
      d.identity.projectId === input.projectId &&
      d.dimensions.registration === 'registered',
  );

  const rawNodes: Omit<TopologyNode, 'position'>[] = [];
  const edges: TopologyEdge[] = [];

  const transportNodeId = buildStableNodeId('transport-boundary', input.projectId);
  const apiNodeId = buildStableNodeId('synchronization-api', input.projectId);
  const dbNodeId = buildStableNodeId('authoritative-database', input.projectId);
  const rtNodeId = buildStableNodeId('realtime-service', input.projectId);

  for (const dev of scopedDevices) {
    const id = buildStableNodeId('virtual-device', dev.identity.deviceId);
    const saved = layoutMap.get(id);
    rawNodes.push({
      id,
      kind: 'virtual-device',
      resourceId: dev.identity.deviceId,
      label: dev.config.displayName,
      layer: 0,
      pinned: saved?.pinned ?? false,
      hidden: saved?.hidden ?? false,
      presentationVersion: TOPOLOGY_FORMAT_VERSION,
      status: dev.dimensions.runtime,
      metadata: {
        replicaId: dev.identity.replicaId,
        profile: dev.config.profile,
        transport: dev.dimensions.transport,
        reachability: dev.dimensions.reachability,
        pendingOps: dev.pendingOperationCount,
        localRecords: dev.localRecordCount,
        checkpoint: dev.durableCheckpoint,
        executionGeneration: dev.executionGeneration,
      },
    });

    edges.push({
      id: `edge:${id}->${transportNodeId}`,
      sourceNodeId: id,
      targetNodeId: transportNodeId,
      relationship: 'device-to-transport',
      state:
        dev.dimensions.transport === 'isolated'
          ? 'isolated'
          : dev.dimensions.transport === 'enabled'
            ? 'enabled'
            : 'unknown',
      label: dev.dimensions.transport === 'isolated' ? 'isolated' : 'transport',
    });

    if (input.realtimeEnabled) {
      edges.push({
        id: `edge:${id}->${rtNodeId}`,
        sourceNodeId: id,
        targetNodeId: rtNodeId,
        relationship: 'device-to-realtime-service',
        state: dev.dimensions.transport === 'isolated' ? 'isolated' : 'unknown',
        label: 'wake-up signal',
      });
    }
  }

  rawNodes.push({
    id: transportNodeId,
    kind: 'transport-boundary',
    resourceId: input.projectId,
    label: 'Transport Gate',
    layer: 1,
    pinned: layoutMap.get(transportNodeId)?.pinned ?? false,
    hidden: layoutMap.get(transportNodeId)?.hidden ?? false,
    presentationVersion: TOPOLOGY_FORMAT_VERSION,
    status: !scopedDevices.length
      ? 'unknown'
      : scopedDevices.every((d) => d.dimensions.transport === 'isolated')
        ? 'isolated'
        : scopedDevices.some((d) => d.dimensions.transport === 'isolated')
          ? 'mixed'
          : 'enabled',
    metadata: {
      isolatedDevices: scopedDevices.filter((d) => d.dimensions.transport === 'isolated').length,
      registeredDevices: scopedDevices.length,
    },
  });

  rawNodes.push({
    id: apiNodeId,
    kind: 'synchronization-api',
    resourceId: input.projectId,
    label: 'Fastify Sync API',
    layer: 2,
    pinned: layoutMap.get(apiNodeId)?.pinned ?? false,
    hidden: layoutMap.get(apiNodeId)?.hidden ?? false,
    presentationVersion: TOPOLOGY_FORMAT_VERSION,
    status:
      input.apiReachable === true
        ? 'reachable'
        : input.apiReachable === false
          ? 'unreachable'
          : 'unknown',
    metadata: {
      protocol: 'sync/v1',
      reachable: input.apiReachable ?? null,
    },
  });

  rawNodes.push({
    id: dbNodeId,
    kind: 'authoritative-database',
    resourceId: input.projectId,
    label: 'Supabase PostgreSQL',
    layer: 3,
    pinned: layoutMap.get(dbNodeId)?.pinned ?? false,
    hidden: layoutMap.get(dbNodeId)?.hidden ?? false,
    presentationVersion: TOPOLOGY_FORMAT_VERSION,
    status:
      input.databaseReady === true
        ? 'ready'
        : input.databaseReady === false
          ? 'unavailable'
          : 'unknown',
    metadata: { readiness: input.databaseReady ?? null },
  });

  if (input.realtimeEnabled) {
    rawNodes.push({
      id: rtNodeId,
      kind: 'realtime-service',
      resourceId: input.projectId,
      label: 'Realtime Wake-Up',
      layer: 2,
      pinned: layoutMap.get(rtNodeId)?.pinned ?? false,
      hidden: layoutMap.get(rtNodeId)?.hidden ?? false,
      presentationVersion: TOPOLOGY_FORMAT_VERSION,
      status: 'signal_only',
      metadata: {
        authoritative: false,
      },
    });
  }

  edges.push({
    id: `edge:${transportNodeId}->${apiNodeId}`,
    sourceNodeId: transportNodeId,
    targetNodeId: apiNodeId,
    relationship: 'transport-to-sync-api',
    state:
      input.apiReachable === true
        ? 'enabled'
        : input.apiReachable === false
          ? 'failure'
          : 'unknown',
    label: 'push / pull',
  });

  edges.push({
    id: `edge:${apiNodeId}->${dbNodeId}`,
    sourceNodeId: apiNodeId,
    targetNodeId: dbNodeId,
    relationship: 'sync-api-to-database',
    state:
      input.databaseReady === true
        ? 'enabled'
        : input.databaseReady === false
          ? 'failure'
          : 'unknown',
    label: 'authoritative tx',
  });

  const computed = computeDeterministicLayout(
    rawNodes.map((n) => {
      const saved = layoutMap.get(n.id);
      return {
        id: n.id,
        layer: n.layer,
        pinned: n.pinned || mode === 'manual',
        ...(saved ? { position: saved.position } : {}),
      };
    }),
    mode,
  );

  const nodes: TopologyNode[] = rawNodes.map((n) => ({
    ...n,
    position: computed[n.id] ?? { x: 80, y: 80 },
  }));

  const activeIds = new Set(nodes.map((n) => n.id));
  const missingResourceIds = (input.savedLayout?.nodes ?? [])
    .filter((entry) => !activeIds.has(entry.nodeId))
    .map((entry) => entry.nodeId);

  return {
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    nodes,
    edges,
    hiddenNodeIds: nodes.filter((n) => n.hidden).map((n) => n.id),
    missingResourceIds,
  };
}

/**
 * Validates imported topology layout JSON strictly (`TOP-012`–`TOP-014`).
 * Rejects prototype keys, oversized graphs, non-finite coordinates, and cross-tenant scopes.
 */
export function validateTopologyLayoutImport(
  rawJson: string,
  expectedScope: { readonly workspaceId: string; readonly projectId: string },
): TopologyLayoutV1 {
  if (rawJson.length > TOPOLOGY_LIMITS.maxImportBytes) {
    throw new Error(`Topology import exceeds max byte limit (${TOPOLOGY_LIMITS.maxImportBytes}).`);
  }
  const parsed = JSON.parse(rawJson) as unknown;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Topology layout must be a JSON object.');
  }
  const obj = parsed as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_DIFF_KEYS.has(key)) {
      throw new Error(`Forbidden prototype key "${key}" in topology layout.`);
    }
  }
  if (obj['formatVersion'] !== TOPOLOGY_FORMAT_VERSION) {
    throw new Error(`Unsupported topology formatVersion (${String(obj['formatVersion'])}).`);
  }
  if (
    obj['workspaceId'] !== expectedScope.workspaceId ||
    obj['projectId'] !== expectedScope.projectId
  ) {
    throw new Error('Cross-tenant topology layout import is prohibited (TOP-012, TOP-025).');
  }
  if (!Array.isArray(obj['nodes']) || obj['nodes'].length > TOPOLOGY_LIMITS.maxNodes) {
    throw new Error(`Invalid or oversized nodes array (max ${TOPOLOGY_LIMITS.maxNodes}).`);
  }

  const seenNodeIds = new Set<string>();
  const nodes: { nodeId: string; position: GraphPoint; pinned: boolean; hidden: boolean }[] = [];
  for (const item of obj['nodes']) {
    if (typeof item !== 'object' || item === null) {
      throw new Error('Invalid layout node entry.');
    }
    const entry = item as Record<string, unknown>;
    const nodeId = entry['nodeId'];
    const pos = entry['position'] as Record<string, unknown> | undefined;
    if (typeof nodeId !== 'string' || nodeId.length === 0 || nodeId.length > 160) {
      throw new Error('Invalid layout nodeId.');
    }
    if (seenNodeIds.has(nodeId)) {
      throw new Error(`Duplicate nodeId "${nodeId}" in topology import.`);
    }
    const x = pos?.['x'];
    const y = pos?.['y'];
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.abs(x) > TOPOLOGY_LIMITS.maxCoordMagnitude ||
      Math.abs(y) > TOPOLOGY_LIMITS.maxCoordMagnitude
    ) {
      throw new Error(`Invalid coordinates for node "${nodeId}".`);
    }
    seenNodeIds.add(nodeId);
    nodes.push({
      nodeId,
      position: { x, y },
      pinned: entry['pinned'] === true,
      hidden: entry['hidden'] === true,
    });
  }

  const mode = obj['layoutMode'];
  const validMode: TopologyLayoutMode =
    mode === 'manual' ||
    mode === 'layered-horizontal' ||
    mode === 'layered-vertical' ||
    mode === 'radial'
      ? mode
      : 'manual';

  return {
    layoutId:
      typeof obj['layoutId'] === 'string' && obj['layoutId'].length > 0
        ? obj['layoutId']
        : `layout-${globalThis.crypto.randomUUID().slice(0, 8)}`,
    workspaceId: expectedScope.workspaceId,
    projectId: expectedScope.projectId,
    name: typeof obj['name'] === 'string' ? obj['name'].slice(0, 80) : 'Imported Layout',
    formatVersion: TOPOLOGY_FORMAT_VERSION,
    revision: typeof obj['revision'] === 'number' && obj['revision'] >= 1 ? obj['revision'] : 1,
    layoutMode: validMode,
    nodes,
    updatedAt: typeof obj['updatedAt'] === 'string' ? obj['updatedAt'] : new Date().toISOString(),
  };
}

/**
 * Bounded presentation-only undo/redo stack.
 * Undoing a visual drag never undoes an authoritative synchronization operation!
 */
export class PresentationUndoStack<T> {
  private readonly past: T[] = [];
  private readonly future: T[] = [];

  constructor(private readonly maxDepth: number = TOPOLOGY_LIMITS.maxUndoHistory) {}

  public record(snapshot: T): void {
    this.past.push(snapshot);
    if (this.past.length > this.maxDepth) this.past.shift();
    this.future.length = 0;
  }

  public undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }

  public redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }

  public canUndo(): boolean {
    return this.past.length > 0;
  }

  public canRedo(): boolean {
    return this.future.length > 0;
  }
}
