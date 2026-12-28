import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { GraphPoint, TopologyLayoutMode } from '@synclab/algorithms';
import {
  BUILTIN_DEVICE_TEMPLATES,
  BoundedTrafficEventBuffer,
  PresentationUndoStack,
  VirtualDeviceRuntimeManager,
  projectTopologyGraph,
  type ManagedDeviceRecord,
  type TopologyEdge,
  type TopologyNode,
  type TopologyTrafficEvent,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const LAB_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
const LAB_PROJECT_ID = '00000000-0000-4000-8000-000000000002';

const LAYOUT_OPTIONS: { value: TopologyLayoutMode; label: string }[] = [
  { value: 'layered-horizontal', label: 'Layered horizontal' },
  { value: 'layered-vertical', label: 'Layered vertical' },
  { value: 'radial', label: 'Radial layout' },
  { value: 'manual', label: 'Manual coordinates' },
];

interface FlowNodeData {
  readonly domain: TopologyNode;
  readonly [key: string]: unknown;
}

interface FlowEdgeData {
  readonly domain: TopologyEdge;
  readonly [key: string]: unknown;
}

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (
    status === 'running' ||
    status === 'reachable' ||
    status === 'connected_via_api' ||
    status === 'active'
  ) {
    return 'success';
  }
  if (status === 'paused' || status === 'isolated' || status === 'signal_only') return 'warning';
  if (status === 'unreachable' || status === 'failed') return 'danger';
  return 'neutral';
}

const SyncLabNodeCard = memo(function SyncLabNodeCard({
  data,
  selected,
}: NodeProps<Node<FlowNodeData>>) {
  const n = data.domain;
  const isIsolated = n.metadata['transport'] === 'isolated';
  const borderClass = selected
    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
    : isIsolated
      ? 'border-[var(--warning)]'
      : 'border-[var(--border)]';

  return (
    <div
      className={`min-w-[196px] rounded-[var(--radius-md)] border bg-[var(--surface)] px-3 py-2 text-left text-[var(--foreground)] ${borderClass}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-[var(--border)] !bg-[var(--foreground-muted)]"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold">{n.label}</span>
        <Badge tone={statusTone(n.status)}>{n.status}</Badge>
      </div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-wide text-[var(--foreground-muted)]">
        {n.kind}
      </div>
      {n.kind === 'virtual-device' ? (
        <div className="mt-2 flex gap-3 font-mono text-[11px] text-[var(--foreground-muted)]">
          <span>rec:{String(n.metadata['localRecords'] ?? 0)}</span>
          <span>out:{String(n.metadata['pendingOps'] ?? 0)}</span>
          <span>cp:{String(n.metadata['checkpoint'] ?? '0')}</span>
        </div>
      ) : null}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-[var(--border)] !bg-[var(--foreground-muted)]"
      />
    </div>
  );
});

const NODE_TYPES = {
  synclabNode: SyncLabNodeCard,
} as const;

function createInitialManager(): VirtualDeviceRuntimeManager {
  const mgr = new VirtualDeviceRuntimeManager({
    workspaceId: LAB_WORKSPACE_ID,
    projectId: LAB_PROJECT_ID,
  });
  const names = ['Device Alpha', 'Device Beta', 'Device Gamma'];
  for (let i = 0; i < names.length; i++) {
    const tpl = BUILTIN_DEVICE_TEMPLATES[i] ?? BUILTIN_DEVICE_TEMPLATES[0];
    if (!tpl) continue;
    const d = mgr.registerDevice({
      configurationVersion: 1,
      displayName: names[i] ?? `Device ${i + 1}`,
      description: tpl.description,
      profile: tpl.profile,
      initialTransportMode: i === 2 ? 'isolated' : 'enabled',
      maxQueuedOperations: tpl.maxQueuedOperations,
      autoSyncEnabled: true,
    });
    mgr.start(d.identity.deviceId);
  }
  return mgr;
}

function makeTrafficEvent(
  deviceId: string,
  executionGeneration: number,
  operation: TopologyTrafficEvent['operation'],
  direction: TopologyTrafficEvent['direction'],
  stage: string,
  outcome: TopologyTrafficEvent['outcome'],
  summary: string,
): TopologyTrafficEvent {
  return {
    eventId: `tev-${globalThis.crypto.randomUUID().slice(0, 8)}`,
    correlationId: `cor-${globalThis.crypto.randomUUID().slice(0, 8)}`,
    workspaceId: LAB_WORKSPACE_ID,
    projectId: LAB_PROJECT_ID,
    deviceId,
    executionGeneration,
    direction,
    operation,
    stage,
    outcome,
    summary,
    observedAt: new Date().toISOString(),
  };
}

function PlaygroundWorkspace() {
  const managerRef = useRef<VirtualDeviceRuntimeManager>(createInitialManager());
  const bufferRef = useRef<BoundedTrafficEventBuffer>(new BoundedTrafficEventBuffer(150));
  const undoRef = useRef<PresentationUndoStack<Readonly<Record<string, GraphPoint>>>>(
    new PresentationUndoStack(30),
  );

  const [devices, setDevices] = useState<readonly ManagedDeviceRecord[]>(() =>
    managerRef.current.listDevices(),
  );
  const [layoutMode, setLayoutMode] = useState<TopologyLayoutMode>('layered-horizontal');
  const [positionOverrides, setPositionOverrides] = useState<Readonly<Record<string, GraphPoint>>>(
    {},
  );
  const [traffic, setTraffic] = useState<readonly TopologyTrafficEvent[]>([]);
  const [droppedCount, setDroppedCount] = useState(0);
  const [consolePaused, setConsolePaused] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverRecords, setServerRecords] = useState(0);

  // Seed one real initialization event once (TOP-007)
  useEffect(() => {
    const first = managerRef.current.listDevices()[0];
    if (!first) return;
    bufferRef.current.push(
      makeTrafficEvent(
        first.identity.deviceId,
        first.executionGeneration,
        'lifecycle',
        'local',
        'topology_initialized',
        'info',
        'Projected 3 virtual device runtimes onto real SyncLab infrastructure topology.',
      ),
    );
    setTraffic([...bufferRef.current.list()]);
  }, []);

  // Escape exits fullscreen workspace (TOP-023)
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const projection = useMemo(
    () =>
      projectTopologyGraph({
        workspaceId: LAB_WORKSPACE_ID,
        projectId: LAB_PROJECT_ID,
        devices,
        layoutMode,
        apiReachable: true,
        realtimeEnabled: true,
        savedLayout:
          Object.keys(positionOverrides).length > 0
            ? {
                layoutId: 'lab-active',
                workspaceId: LAB_WORKSPACE_ID,
                projectId: LAB_PROJECT_ID,
                name: 'Active Lab',
                formatVersion: 1,
                revision: 1,
                layoutMode,
                nodes: Object.entries(positionOverrides).map(([nodeId, position]) => ({
                  nodeId,
                  position,
                  pinned: true,
                  hidden: false,
                })),
                updatedAt: '2026-12-28T00:00:00.000Z',
              }
            : null,
      }),
    [devices, layoutMode, positionOverrides],
  );

  const flowNodes: Node<FlowNodeData>[] = useMemo(
    () =>
      projection.nodes.map((n) => ({
        id: n.id,
        type: 'synclabNode',
        position: n.position,
        data: { domain: n },
        selected: n.id === selectedNodeId,
      })),
    [projection.nodes, selectedNodeId],
  );

  const flowEdges: Edge<FlowEdgeData>[] = useMemo(
    () =>
      projection.edges.map((e) => ({
        id: e.id,
        source: e.sourceNodeId,
        target: e.targetNodeId,
        label: e.label,
        data: { domain: e },
        selected: e.id === selectedEdgeId,
        animated: false, // TOP-024: restrained motion, never permanently animate every edge
        style: {
          stroke:
            e.state === 'isolated'
              ? 'var(--warning)'
              : e.state === 'failure'
                ? 'var(--danger)'
                : e.state === 'enabled'
                  ? 'var(--info)'
                  : 'var(--border)',
          strokeDasharray: e.state === 'isolated' ? '5 4' : undefined,
          strokeWidth: e.id === selectedEdgeId ? 2 : 1.25,
        },
      })),
    [projection.edges, selectedEdgeId],
  );

  const pushTraffic = useCallback((ev: TopologyTrafficEvent) => {
    bufferRef.current.push(ev);
    setTraffic([...bufferRef.current.list()]);
    setDroppedCount(bufferRef.current.getDroppedCount());
  }, []);

  const refreshDevices = useCallback(() => {
    setDevices([...managerRef.current.listDevices()]);
  }, []);

  const onNodesChange = useCallback<OnNodesChange<Node<FlowNodeData>>>(
    (changes) => {
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position && !ch.dragging) {
          undoRef.current.record(positionOverrides);
          const pos = ch.position;
          setPositionOverrides((prev) => ({
            ...prev,
            [ch.id]: { x: Math.round(pos.x), y: Math.round(pos.y) },
          }));
          setLayoutMode('manual');
        }
      }
    },
    [positionOverrides],
  );

  const runDeviceAction = (
    fn: (mgr: VirtualDeviceRuntimeManager) => TopologyTrafficEvent | null,
  ) => {
    try {
      setErrorMsg(null);
      const evt = fn(managerRef.current);
      refreshDevices();
      if (evt) pushTraffic(evt);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Topology action failed.');
      refreshDevices();
    }
  };

  const handleToggleIsolate = (dev: ManagedDeviceRecord) => {
    runDeviceAction((mgr) => {
      if (dev.dimensions.transport === 'isolated') {
        const next = mgr.enableTransport(dev.identity.deviceId);
        return makeTrafficEvent(
          next.identity.deviceId,
          next.executionGeneration,
          'lifecycle',
          'local',
          'transport_enabled',
          'ok',
          `Enabled transport for ${next.config.displayName}.`,
        );
      }
      const next = mgr.isolateTransport(dev.identity.deviceId);
      return makeTrafficEvent(
        next.identity.deviceId,
        next.executionGeneration,
        'lifecycle',
        'local',
        'transport_isolated',
        'blocked',
        `Isolated transport for ${next.config.displayName} (siblings unaffected).`,
      );
    });
  };

  const handleAddRecord = (dev: ManagedDeviceRecord) => {
    runDeviceAction((mgr) => {
      mgr.recordObservedMetrics(dev.identity.deviceId, dev.executionGeneration, {
        localRecordCount: dev.localRecordCount + 1,
        pendingOperationCount: dev.pendingOperationCount + 1,
        unknownOutcomeCount: dev.unknownOutcomeCount,
        unresolvedConflictCount: dev.unresolvedConflictCount,
        durableCheckpoint: dev.durableCheckpoint,
      });
      return makeTrafficEvent(
        dev.identity.deviceId,
        dev.executionGeneration,
        'push',
        'local',
        'outbox_queued',
        'info',
        `${dev.config.displayName} queued 1 offline mutation (outbox: ${dev.pendingOperationCount + 1}).`,
      );
    });
  };

  const handleSyncDevice = (dev: ManagedDeviceRecord) => {
    runDeviceAction((mgr) => {
      if (dev.dimensions.transport === 'isolated') {
        pushTraffic(
          makeTrafficEvent(
            dev.identity.deviceId,
            dev.executionGeneration,
            'push',
            'outbound',
            'isolated_before_dispatch',
            'blocked',
            `Blocked push from ${dev.config.displayName}: transport intentionally isolated.`,
          ),
        );
        throw new Error(
          `Cannot sync "${dev.config.displayName}": transport is intentionally isolated (TOP-009).`,
        );
      }
      if (dev.dimensions.runtime !== 'running') {
        throw new Error(
          `Cannot sync "${dev.config.displayName}": runtime is "${dev.dimensions.runtime}".`,
        );
      }
      const nextTotal = serverRecords + dev.pendingOperationCount;
      setServerRecords(nextTotal);
      mgr.recordObservedMetrics(dev.identity.deviceId, dev.executionGeneration, {
        localRecordCount: Math.max(dev.localRecordCount, nextTotal),
        pendingOperationCount: 0,
        unknownOutcomeCount: 0,
        unresolvedConflictCount: dev.unresolvedConflictCount,
        durableCheckpoint: String(nextTotal),
      });
      return makeTrafficEvent(
        dev.identity.deviceId,
        dev.executionGeneration,
        'receipt',
        'inbound',
        'acknowledged_committed',
        'ok',
        `${dev.config.displayName} synced to authoritative checkpoint ${nextTotal}.`,
      );
    });
  };

  const selectedNode = projection.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedDevice =
    selectedNode?.kind === 'virtual-device'
      ? (devices.find((d) => d.identity.deviceId === selectedNode.resourceId) ?? null)
      : null;
  const selectedEdge = projection.edges.find((e) => e.id === selectedEdgeId) ?? null;

  return (
    <PageLayout variant="wide">
      <div
        className={
          fullscreen
            ? 'fixed inset-0 z-50 flex flex-col gap-3 overflow-auto bg-[var(--background)] p-4'
            : 'space-y-4'
        }
      >
        <PageHeader
          title="Network Playground"
          description="Interactive React Flow topology projection of independent virtual devices, transport gates, Fastify Sync API, Supabase PostgreSQL, and Realtime wake-up signals."
          status={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warning">Isolated playground</Badge>
              <Badge tone="info">
                {projection.nodes.length} nodes / {projection.edges.length} edges
              </Badge>
            </div>
          }
        />

        <Alert
          tone="info"
          title="Projection-only guarantee (TOP-001, TOP-006, TOP-028)"
          description="React Flow is a read-through presentation of Phase 21 device runtimes — dragging nodes updates coordinates only, never device identity or sync state. No fictional load balancers or peer-to-peer links are rendered."
        />

        {errorMsg ? <Alert tone="danger" title="Action blocked" description={errorMsg} /> : null}

        <ContentPanel>
          <PanelBody className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-52">
                <FormField>
                  <FieldLabel htmlFor="topology-layout-mode">Layout algorithm</FieldLabel>
                  <Select
                    id="topology-layout-mode"
                    value={layoutMode}
                    onValueChange={(v) => {
                      undoRef.current.record(positionOverrides);
                      setPositionOverrides({});
                      setLayoutMode(v as TopologyLayoutMode);
                    }}
                    options={LAYOUT_OPTIONS}
                  />
                </FormField>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const prev = undoRef.current.undo(positionOverrides);
                  if (prev) setPositionOverrides(prev);
                }}
              >
                Undo layout
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowMinimap((m) => !m)}>
                {showMinimap ? 'Hide minimap' : 'Show minimap'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setFullscreen((f) => !f)}>
                {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              </Button>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs text-[var(--foreground-muted)]">
              <span>Server records: {serverRecords}</span>
              <span>Buffer dropped: {droppedCount}</span>
            </div>
          </PanelBody>
        </ContentPanel>

        <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
          <div className="h-[460px] min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--canvas)]">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={NODE_TYPES}
              onNodesChange={onNodesChange}
              onNodeClick={(_e, node) => {
                setSelectedNodeId(node.id);
                setSelectedEdgeId(null);
              }}
              onEdgeClick={(_e, edge) => {
                setSelectedEdgeId(edge.id);
                setSelectedNodeId(null);
              }}
              onPaneClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              fitView
              minZoom={0.4}
              maxZoom={1.8}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={18}
                size={1}
                color="var(--border)"
              />
              <Controls showInteractive={false} />
              {showMinimap ? (
                <MiniMap
                  pannable
                  zoomable
                  style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
                />
              ) : null}
            </ReactFlow>
          </div>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                {selectedDevice
                  ? `Node Inspector: ${selectedDevice.config.displayName}`
                  : selectedNode
                    ? `Node Inspector: ${selectedNode.label}`
                    : selectedEdge
                      ? 'Edge Inspector'
                      : 'Inspector'}
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              {selectedDevice ? (
                <>
                  <KeyValueList
                    items={[
                      { label: 'Replica ID', value: selectedDevice.identity.replicaId, mono: true },
                      { label: 'Runtime', value: selectedDevice.dimensions.runtime, mono: true },
                      {
                        label: 'Transport',
                        value: selectedDevice.dimensions.transport,
                        mono: true,
                      },
                      {
                        label: 'Local records',
                        value: String(selectedDevice.localRecordCount),
                        mono: true,
                      },
                      {
                        label: 'Pending ops',
                        value: String(selectedDevice.pendingOperationCount),
                        mono: true,
                      },
                      { label: 'Checkpoint', value: selectedDevice.durableCheckpoint, mono: true },
                    ]}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleIsolate(selectedDevice)}
                    >
                      {selectedDevice.dimensions.transport === 'isolated'
                        ? 'Enable transport'
                        : 'Isolate device'}
                    </Button>
                    <Button size="sm" onClick={() => handleAddRecord(selectedDevice)}>
                      Add record
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleSyncDevice(selectedDevice)}
                    >
                      Sync now
                    </Button>
                  </div>
                </>
              ) : selectedNode ? (
                <KeyValueList
                  items={[
                    { label: 'Node ID', value: selectedNode.id, mono: true },
                    { label: 'Kind', value: selectedNode.kind, mono: true },
                    { label: 'Status', value: selectedNode.status, mono: true },
                    ...Object.entries(selectedNode.metadata).map(([k, v]) => ({
                      label: k,
                      value: String(v ?? 'unknown'),
                      mono: true,
                    })),
                  ]}
                />
              ) : selectedEdge ? (
                <KeyValueList
                  items={[
                    { label: 'Source', value: selectedEdge.sourceNodeId, mono: true },
                    { label: 'Target', value: selectedEdge.targetNodeId, mono: true },
                    { label: 'Relationship', value: selectedEdge.relationship, mono: true },
                    { label: 'Observed state', value: selectedEdge.state, mono: true },
                  ]}
                />
              ) : (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Select a node or edge on the canvas (or use the accessible table below) to inspect
                  state and execute authorized device actions.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </div>

        <Tabs defaultValue="traffic">
          <TabsList>
            <TabsTrigger value="traffic">Live Traffic Console ({traffic.length})</TabsTrigger>
            <TabsTrigger value="accessible">Accessible Node List (TOP-022)</TabsTrigger>
          </TabsList>

          <TabsContent value="traffic" className="space-y-3">
            <ContentPanel>
              <PanelHeader className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Bounded Event Buffer (max 150 · dropped: {droppedCount})
                </span>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (consolePaused) {
                        bufferRef.current.resume();
                        setConsolePaused(false);
                      } else {
                        bufferRef.current.pause();
                        setConsolePaused(true);
                      }
                    }}
                  >
                    {consolePaused ? 'Resume console' : 'Pause console'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      bufferRef.current.clear();
                      setTraffic([]);
                    }}
                  >
                    Clear console
                  </Button>
                </div>
              </PanelHeader>
              <PanelBody>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Operation</TableHead>
                      <TableHead>Direction</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>Summary</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {traffic.map((ev) => (
                      <TableRow key={ev.eventId}>
                        <TableCell className="font-mono text-xs">{ev.operation}</TableCell>
                        <TableCell className="font-mono text-xs">{ev.direction}</TableCell>
                        <TableCell className="font-mono text-xs">{ev.stage}</TableCell>
                        <TableCell>
                          <Badge
                            tone={
                              ev.outcome === 'ok'
                                ? 'success'
                                : ev.outcome === 'blocked' || ev.outcome === 'uncertain'
                                  ? 'warning'
                                  : ev.outcome === 'error'
                                    ? 'danger'
                                    : 'info'
                            }
                          >
                            {ev.outcome}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {ev.summary}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </PanelBody>
            </ContentPanel>
          </TabsContent>

          <TabsContent value="accessible">
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Keyboard &amp; Screen-Reader Equivalent Controls
                </span>
              </PanelHeader>
              <PanelBody>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Device</TableHead>
                      <TableHead>Runtime</TableHead>
                      <TableHead>Transport</TableHead>
                      <TableHead>Pending</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {devices.map((dev) => (
                      <TableRow key={dev.identity.deviceId}>
                        <TableCell className="text-xs font-medium">
                          {dev.config.displayName}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {dev.dimensions.runtime}
                        </TableCell>
                        <TableCell>
                          <Badge
                            tone={dev.dimensions.transport === 'isolated' ? 'warning' : 'info'}
                          >
                            {dev.dimensions.transport}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {dev.pendingOperationCount}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleToggleIsolate(dev)}
                            >
                              {dev.dimensions.transport === 'isolated' ? 'Enable' : 'Isolate'}
                            </Button>
                            <Button size="sm" onClick={() => handleAddRecord(dev)}>
                              + Record
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleSyncDevice(dev)}
                            >
                              Sync
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </PanelBody>
            </ContentPanel>
          </TabsContent>
        </Tabs>
      </div>
    </PageLayout>
  );
}

export default function NetworkPlaygroundPage() {
  return (
    <ReactFlowProvider>
      <PlaygroundWorkspace />
    </ReactFlowProvider>
  );
}
