import { Canvas } from './Canvas';
import { ExecutionTerminalPanel, type ExecutionTargetOption } from './ExecutionTerminalPanel';
import {
  executeTopologyOperation,
  type ConsoleEvent,
  type TopologyOperationId,
} from './topology-console';
import { usePresentation } from './presentation';
import { DeviceActivity } from '../devices/DeviceActivity';
import { compareInventory } from '../devices/InventoryComparison';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { fetchPublicStatusSnapshot } from '../status/status-api';
import { Link, useOutletContext } from 'react-router';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { useDeviceRegistry } from '../devices/registry';
import { useMemo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import {
  BoundedTrafficEventBuffer,
  projectTopologyGraph,
  type ManagedDeviceRecord,
  type TopologyTrafficEvent,
} from '@synclab/core';
import {
  Icon,
  Sheet,
  SheetContent,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Skeleton,
  Alert,
  Badge,
  Button,
  KeyValueList,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@synclab/ui';
import { PageLayout } from '../../layouts/page-layout/PageLayout';

const services = z.array(
  z.object({
    id: z.string(),
    stale: z.boolean(),
    status: z.string(),
    lastCheckedAt: z.string().nullable(),
    latestLatencyMs: z.number().nullable(),
  }),
);
const links = {
  devices: 'Devices',
  storage: 'Local storage',
  queues: 'Queues',
  sync: 'Push sync',
  datasets: 'Datasets',
  conflicts: 'Conflicts',
  chaos: 'Chaos',
  convergence: 'Convergence',
  benchmarks: 'Benchmarks',
};
function PlaygroundWorkspace({
  registry,
  data,
}: {
  registry: ReturnType<typeof useDeviceRegistry>;
  data: NonNullable<ReturnType<typeof useDeviceRegistry>['query']['data']>;
}) {
  const { workspaceId: LAB_WORKSPACE_ID, projectId: LAB_PROJECT_ID } = registry;
  const { devices, manager } = data;
  const bufferRef = useRef<BoundedTrafficEventBuffer>(new BoundedTrafficEventBuffer(150));

  const key = JSON.stringify([
    'topology.v1',
    registry.accountId,
    registry.workspaceId,
    registry.projectId,
  ]);
  const { prefs, set, failed } = usePresentation(key);
  const { config } = useOutletContext<ShellOutletContext>();
  const status = useQuery({
    queryKey: ['topology-monitoring', config.VITE_API_BASE_URL],
    queryFn: async ({ signal }) =>
      services.parse(
        (await fetchPublicStatusSnapshot(config.VITE_API_BASE_URL, '24h', signal)).services,
      ),
    refetchInterval: 60000,
    retry: false,
  });
  const evidence = (id: string) =>
    status.isError ? undefined : status.data?.find((s) => s.id === id);
  function available(id: string) {
    const s = evidence(id);
    return !s || s.stale || !s.lastCheckedAt
      ? null
      : s.status === 'operational'
        ? true
        : s.status === 'major_outage'
          ? false
          : null;
  }
  const apiReachable = available('api'),
    databaseReady = available('database'),
    realtimeEnabled = Boolean(evidence('realtime'));
  const [selection, select] = useState<string[]>([]);
  const [fullscreen, expand] = useState(false);
  const [narrow, resize] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) resize(entry.contentRect.width < 900);
    });
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const { layout } = prefs;
  const profiles = useMemo(
    () => new Map(devices.map((d) => ['virtual-device:' + d.identity.deviceId, d.config.profile])),
    [devices],
  );
  const projection = useMemo(() => {
    const graph = projectTopologyGraph({
      workspaceId: LAB_WORKSPACE_ID,
      projectId: LAB_PROJECT_ID,
      devices,
      apiReachable,
      databaseReady,
      realtimeEnabled,
      layoutMode: layout.mode,
      savedLayout: {
        layoutId: 'personal',
        workspaceId: LAB_WORKSPACE_ID,
        projectId: LAB_PROJECT_ID,
        name: 'Personal',
        formatVersion: 1,
        revision: 1,
        layoutMode: layout.mode,
        nodes: layout.positions.map(({ id, x, y }) => ({
          nodeId: id,
          position: { x, y },
          pinned: true,
          hidden: false,
        })),
        updatedAt: new Date().toISOString(),
      },
    });
    return {
      ...graph,
      nodes: graph.nodes.map((n) => {
        const lab = n.kind === 'virtual-device' ? data.labs.get(n.resourceId) : undefined;
        if (!lab) return n;
        const queue = lab.qEngine.getSnapshot(),
          run = lab.runs[0];
        return {
          ...n,
          metadata: {
            ...n.metadata,
            pendingOps: queue.countsByStatus.pending,
            localRecords: lab.mutStore.listRecords(lab.collectionId).length,
            collection: lab.collectionId,
            checkpoint: lab.pullCursor,
            claimed: queue.countsByStatus.claimed,
            inFlight: queue.countsByStatus.in_flight,
            unknownOutcomes: queue.outcomeUnknownCount,
            deadLetters: queue.deadLetterCount,
            lastSync: lab.lastSync || null,
            lastPush: run?.lifecycle ?? null,
            pushMs: run?.totalDurationMs ?? null,
            lastPushConflicts: run?.conflictCount ?? null,
            lastError: run?.errorCategory ?? null,
          },
        };
      }),
    };
  }, [
    LAB_WORKSPACE_ID,
    LAB_PROJECT_ID,
    devices,
    data.labs,
    layout,
    apiReachable,
    databaseReady,
    realtimeEnabled,
  ]);
  const [traffic, setTraffic] = useState<readonly TopologyTrafficEvent[]>([]);
  const [droppedCount, setDroppedCount] = useState(0);
  const [consolePaused, setConsolePaused] = useState(false);
  const [consoleEvents, setConsoleEvents] = useState<readonly ConsoleEvent[]>([]);
  const [consoleRunning, setConsoleRunning] = useState(false);
  const [consoleTargetId, setConsoleTargetId] = useState<string>('');
  const consoleSeqRef = useRef(0);

  // Sync terminal target when user selects a virtual device node on the canvas
  useEffect(() => {
    const sel = selection.at(-1);
    if (!sel) return;
    if (sel.startsWith('virtual-device:')) {
      setConsoleTargetId(sel.slice('virtual-device:'.length));
    } else if (sel.startsWith('synchronization-api:')) {
      setConsoleTargetId('service:api');
    }
  }, [selection]);

  const handleConsoleExecute = async (opId: TopologyOperationId, target: ExecutionTargetOption) => {
    setConsoleRunning(true);
    try {
      await executeTopologyOperation(opId, {
        registry,
        devices,
        apiBaseUrl: config.VITE_API_BASE_URL,
        targetId: target.id,
        targetKind: target.kind,
        targetLabel: target.label,
        emit: (ev) => {
          consoleSeqRef.current += 1;
          const full: ConsoleEvent = {
            ...ev,
            eventId: `${ev.executionId}-${consoleSeqRef.current}`,
            seq: consoleSeqRef.current,
            timestamp: new Date().toISOString(),
          };
          setConsoleEvents((prev) => [...prev, full].slice(-250));
        },
      });
    } finally {
      setConsoleRunning(false);
    }
  };

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Consume each registry event once, including events skipped while paused.
  const observed = useRef(new Set<string>());
  useEffect(() => {
    const entries: TopologyTrafficEvent[] = manager
      .listEvents(150)
      .filter((e) => e.workspaceId === LAB_WORKSPACE_ID && e.projectId === LAB_PROJECT_ID)
      .map((e) => ({
        ...e,
        operation: 'lifecycle',
        direction: 'local',
        stage: e.eventType.replace(/^device\./, ''),
        outcome: 'info',
        observedAt: e.occurredAt,
      }));
    for (const device of devices) {
      const lab = data.labs.get(device.identity.deviceId);
      if (!lab || lab.generation !== device.executionGeneration) continue;
      for (const run of lab.runs)
        entries.push({
          eventId: 'push:' + device.identity.deviceId + ':' + run.runId,
          correlationId: run.runId,
          workspaceId: LAB_WORKSPACE_ID,
          projectId: LAB_PROJECT_ID,
          deviceId: device.identity.deviceId,
          executionGeneration: lab.generation,
          operation: 'push',
          direction: 'outbound',
          stage: run.lifecycle,
          outcome: run.errorCategory ? 'error' : run.unknownCount ? 'uncertain' : 'info',
          observedAt: run.completedAt,
          durationMs: run.totalDurationMs,
          summary:
            device.config.displayName +
            ' · Lab push · ' +
            run.totalDurationMs +
            ' ms · ' +
            run.appliedCount +
            ' applied · ' +
            run.conflictCount +
            ' conflicts',
        });
    }
    const recent = entries.sort((a, b) => b.observedAt.localeCompare(a.observedAt)).slice(0, 150);
    for (const event of [...recent].reverse())
      if (!observed.current.has(event.eventId)) bufferRef.current.push(event);
    observed.current = new Set(recent.map((e) => e.eventId));
    setTraffic([...bufferRef.current.list()]);
    setDroppedCount(bufferRef.current.getDroppedCount());
  }, [manager, devices, data.labs, LAB_WORKSPACE_ID, LAB_PROJECT_ID]);
  const handleToggleIsolate = (dev: ManagedDeviceRecord) => {
    try {
      setErrorMsg(null);
      if (!registry.can('device:isolate')) throw new Error('Permission denied.');
      if (dev.dimensions.transport === 'isolated') manager.enableTransport(dev.identity.deviceId);
      else manager.isolateTransport(dev.identity.deviceId);
      registry.refresh();
      void registry
        .persist()
        .catch(() => setErrorMsg('Local runtime checkpoint could not be saved.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Topology action failed.');
      registry.refresh();
    }
  };
  const selectedNode = projection.nodes.find((n) => n.id === selection.at(-1));
  const selectedEdge = projection.edges.find((e) => e.id === selection.at(-1));
  const device =
    selectedNode?.kind === 'virtual-device'
      ? devices.find((d) => d.identity.deviceId === selectedNode.resourceId)
      : undefined;
  const service =
    selectedNode?.kind === 'synchronization-api'
      ? evidence('api')
      : selectedNode?.kind === 'authoritative-database'
        ? evidence('database')
        : selectedNode?.kind === 'realtime-service'
          ? evidence('realtime')
          : undefined;
  const peer = devices.find((d) => d !== device);
  const comparison = useQuery({
    queryKey: [
      'topology-inventory',
      key,
      device?.identity.deviceId,
      peer?.identity.deviceId,
      registry.query.dataUpdatedAt,
    ],
    enabled: Boolean(device && peer),
    gcTime: 0,
    retry: false,
    queryFn: () => {
      const a = device && data.labs.get(device.identity.deviceId),
        b = peer && data.labs.get(peer.identity.deviceId);
      if (!a || !b) throw new Error('Inventory unavailable');
      return compareInventory(a, b);
    },
  });
  const title = selectedNode?.label ?? 'Connection';
  const inspector = (selectedNode || selectedEdge) && (
    <div className="min-w-0 space-y-4 p-3.5 text-sm [overflow-wrap:anywhere]">
      {selectedNode && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--foreground-muted)]">
              {device
                ? 'Browser lab · ' + device.dimensions.storage
                : selectedNode.kind === 'transport-boundary'
                  ? 'Registered device policies'
                  : 'Public monitoring · ' +
                    (service?.stale ? 'stale' : (service?.status ?? 'unknown'))}
            </p>
            <Badge
              size="sm"
              className="shrink-0 whitespace-nowrap"
              tone={
                selectedNode.status === 'running' ||
                selectedNode.status === 'reachable' ||
                selectedNode.status === 'ready' ||
                selectedNode.status === 'active'
                  ? 'success'
                  : selectedNode.status === 'paused' ||
                      selectedNode.status === 'isolated' ||
                      selectedNode.status === 'signal_only'
                    ? 'warning'
                    : selectedNode.status === 'unreachable' || selectedNode.status === 'unavailable'
                      ? 'danger'
                      : 'neutral'
              }
            >
              {selectedNode.status.replaceAll('_', ' ')}
            </Badge>
          </div>
          <KeyValueList
            items={Object.entries({
              id: selectedNode.id,
              status: selectedNode.status,
              ...selectedNode.metadata,
              ...(service
                ? { checked: service.lastCheckedAt, latencyMs: service.latestLatencyMs }
                : {}),
            }).map(([label, value]) => ({ label, value: String(value ?? 'Unknown'), mono: true }))}
          />
          {device ? (
            <div className="space-y-3 border-t border-[var(--border)] pt-3">
              <Button
                size="sm"
                variant="outline"
                className="w-full"
                disabled={!registry.can('device:isolate')}
                onClick={() => handleToggleIsolate(device)}
              >
                {device.dimensions.transport === 'isolated' ? 'Enable transport' : 'Isolate device'}
              </Button>
              <p className="text-xs text-[var(--foreground-muted)]">
                Inventory{' '}
                {peer
                  ? 'vs ' +
                    peer.config.displayName +
                    ' · ' +
                    (comparison.isError ? 'Unavailable' : (comparison.data ?? 'Comparing…'))
                  : '· Not verified'}
              </p>
              <DeviceActivity registry={registry} id={device.identity.deviceId} />
            </div>
          ) : (
            <Link
              to="/status"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--foreground-muted)]/50 hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="activity" size={13} className="text-[var(--foreground-muted)]" />
              <span>Service status</span>
              <Icon name="externalLink" size={12} className="text-[var(--foreground-muted)]" />
            </Link>
          )}
        </>
      )}
      {selectedEdge && (
        <KeyValueList
          items={[
            { label: 'Source', value: selectedEdge.sourceNodeId },
            { label: 'Target', value: selectedEdge.targetNodeId },
            { label: 'Relationship', value: selectedEdge.relationship },
            { label: 'State', value: selectedEdge.state },
            { label: 'Request evidence', value: 'Not measured on this link' },
          ]}
        />
      )}
      <div className="space-y-2 border-t border-[var(--border)] pt-3">
        <p className="text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
          Open studio
        </p>
        <nav aria-label="Related studios" className="grid grid-cols-3 gap-1.5">
          {Object.entries(links).map(([path, label]) => (
            <Link
              relative="path"
              key={path}
              to={'../' + path}
              className="inline-flex h-8 min-w-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] px-2 text-center text-xs whitespace-nowrap text-[var(--foreground-muted)] transition-colors hover:border-[var(--foreground-muted)]/50 hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
  const inspectorOpen = Boolean(inspector) && !narrow;
  const [inspectorMounted, setInspectorMounted] = useState(inspectorOpen);
  const [inspectorEntered, setInspectorEntered] = useState(inspectorOpen);
  const lastInspectorRef = useRef<{ title: string; body: ReactNode }>({
    title,
    body: inspector,
  });
  if (inspector) {
    lastInspectorRef.current = { title, body: inspector };
  }

  useEffect(() => {
    if (inspectorOpen) {
      setInspectorMounted(true);
      const raf = window.requestAnimationFrame(() => {
        setInspectorEntered(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
    setInspectorEntered(false);
    const timer = window.setTimeout(() => {
      setInspectorMounted(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [inspectorOpen]);

  return (
    <PageLayout variant="full">
      <div
        ref={host}
        className={
          fullscreen
            ? 'fixed inset-0 z-40 overflow-auto bg-[var(--background)] p-2'
            : 'min-w-0 space-y-3'
        }
      >
        {!registry.cloud && <h1 className="text-xl font-bold">Network Playground</h1>}
        {errorMsg && <Alert tone="danger" title="Action blocked" description={errorMsg} />}
        {failed && (
          <Alert
            tone="warning"
            title="Layout storage unavailable"
            description="Check browser storage or reset the layout."
          />
        )}
        {droppedCount > 0 && (
          <Alert
            tone="warning"
            title="Incomplete history"
            description={droppedCount + ' events dropped. Check device activity.'}
          />
        )}
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
          <div
            className="relative overflow-hidden"
            style={{
              height: fullscreen
                ? 'calc(100dvh - 5rem)'
                : 'clamp(420px,calc(100dvh - 19rem),1100px)',
            }}
          >
            <div className="h-full w-full min-w-0">
              <Canvas
                graph={projection}
                profiles={profiles}
                prefs={prefs}
                set={set}
                selection={selection}
                select={select}
                fullscreen={fullscreen}
                expand={() => expand((f) => !f)}
              />
            </div>

            {inspectorMounted && !narrow ? (
              <aside
                aria-label={`${lastInspectorRef.current.title} inspector`}
                className={
                  'scrollbar-premium absolute inset-y-0 right-0 z-20 flex w-[min(23rem,42%)] flex-col overflow-auto border-l border-[var(--border)] bg-[var(--card)]/98 shadow-[var(--shadow-popover)] backdrop-blur-md transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ' +
                  (inspectorEntered
                    ? 'translate-x-0 opacity-100'
                    : 'pointer-events-none translate-x-full opacity-0')
                }
              >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)]/95 px-3.5 py-2.5 backdrop-blur-sm">
                  <strong className="truncate text-sm font-semibold text-[var(--foreground)]">
                    {lastInspectorRef.current.title}
                  </strong>
                  <Button
                    variant="icon"
                    size="compact"
                    aria-label="Close inspector"
                    onClick={() => select([])}
                    className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="close" size={14} />
                  </Button>
                </div>
                {lastInspectorRef.current.body}
              </aside>
            ) : null}
          </div>
          {narrow && (
            <Sheet
              open={Boolean(inspector)}
              onOpenChange={(v) => {
                if (!v) select([]);
              }}
            >
              <SheetContent title={title}>{inspector}</SheetContent>
            </Sheet>
          )}
          <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border)] px-3 py-1 text-xs text-[var(--foreground-muted)]">
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" variant="ghost">
                  <Icon name="info" size={14} />
                  Projection mode
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                Dragging changes only personal coordinates in this browser. Links describe supported
                relationships, not successful requests. Device controls use authorized local lab
                services. Public probes are separate from lab activity.
              </PopoverContent>
            </Popover>
            <span>
              {devices.length
                ? projection.nodes.length + ' nodes · ' + projection.edges.length + ' connections'
                : 'No registered devices'}{' '}
              {prefs.locked ? '· Locked' : ''} {status.isError ? '· Monitoring unavailable' : ''}
            </span>
          </div>
        </div>
        <ExecutionTerminalPanel
          devices={devices}
          selectedTargetId={consoleTargetId}
          onSelectedTargetChange={setConsoleTargetId}
          events={consoleEvents}
          traffic={traffic}
          droppedCount={droppedCount}
          consolePaused={consolePaused}
          onTogglePause={() => {
            if (consolePaused) {
              bufferRef.current.resume();
              setConsolePaused(false);
            } else {
              bufferRef.current.pause();
              setConsolePaused(true);
            }
          }}
          onClearTraffic={() => {
            bufferRef.current.clear();
            setTraffic([]);
          }}
          onClearTerminal={() => setConsoleEvents([])}
          running={consoleRunning}
          onExecute={handleConsoleExecute}
          accessibleContent={
            <div className="space-y-4">
              <div className="scrollbar-premium overflow-x-auto">
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Device</TableHead>
                      <TableHead className="whitespace-nowrap">Runtime</TableHead>
                      <TableHead className="whitespace-nowrap">Transport</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Pending</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {devices.map((dev) => (
                      <TableRow key={dev.identity.deviceId}>
                        <TableCell className="align-middle text-xs font-medium whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => select(['virtual-device:' + dev.identity.deviceId])}
                          >
                            {dev.config.displayName}
                          </Button>
                        </TableCell>
                        <TableCell className="align-middle font-mono text-xs whitespace-nowrap">
                          {dev.dimensions.runtime}
                        </TableCell>
                        <TableCell className="align-middle">
                          <Badge
                            size="sm"
                            className="shrink-0 whitespace-nowrap"
                            tone={dev.dimensions.transport === 'isolated' ? 'warning' : 'info'}
                          >
                            {dev.dimensions.transport}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-middle text-right font-mono text-xs tabular-nums">
                          {data.labs.get(dev.identity.deviceId)?.qEngine.getSnapshot()
                            .countsByStatus.pending ?? '—'}
                        </TableCell>
                        <TableCell className="align-middle text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 px-3 text-xs whitespace-nowrap [overflow-wrap:normal]"
                            disabled={!registry.can('device:isolate')}
                            onClick={() => handleToggleIsolate(dev)}
                          >
                            {dev.dimensions.transport === 'isolated' ? 'Enable' : 'Isolate'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium tracking-[0.04em] text-[var(--foreground-muted)] uppercase">
                    Nodes ({projection.nodes.length})
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {projection.nodes.map((node) => {
                      const rawKind = node.id.split(':')[0] ?? 'node';
                      const kindLabel =
                        rawKind === 'virtual-device'
                          ? 'Device'
                          : rawKind === 'transport-boundary'
                            ? 'Transport'
                            : rawKind === 'synchronization-api'
                              ? 'API'
                              : rawKind === 'authoritative-database'
                                ? 'Database'
                                : rawKind;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => select([node.id])}
                          className="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-navigation)] border border-[var(--code-border)] bg-[var(--surface-elevated)]/20 px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                        >
                          <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                            {node.label}
                          </span>
                          <Badge size="sm" tone="neutral" className="shrink-0 whitespace-nowrap">
                            {kindLabel}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium tracking-[0.04em] text-[var(--foreground-muted)] uppercase">
                    Connections ({projection.edges.length})
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {projection.edges.map((edge) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => select([edge.id])}
                        className="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-navigation)] border border-[var(--code-border)] bg-[var(--surface-elevated)]/15 px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--foreground-muted)]">
                          <Icon
                            name="arrowRight"
                            size={12}
                            className="shrink-0 text-[var(--foreground-subtle)]"
                          />
                          <span className="truncate font-mono text-[11px] text-[var(--foreground)]">
                            {edge.label}
                          </span>
                        </span>
                        <Badge size="sm" tone="neutral" className="shrink-0 whitespace-nowrap">
                          edge
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          }
        />
      </div>
    </PageLayout>
  );
}

export default function NetworkPlaygroundPage() {
  const registry = useDeviceRegistry();
  if (registry.query.isError)
    return (
      <Alert title="Devices unavailable" tone="danger" description={registry.query.error.message} />
    );
  if (!registry.query.data) return <Skeleton className="h-96" />;
  return !registry.can('topology:read') ? (
    <Alert
      tone="danger"
      title="Topology access denied"
      description="Contact your workspace administrator."
    />
  ) : (
    <ReactFlowProvider
      key={JSON.stringify([registry.accountId, registry.workspaceId, registry.projectId])}
    >
      <PlaygroundWorkspace
        registry={registry}
        data={registry.query.data}
        key={registry.accountId + registry.projectId}
      />
    </ReactFlowProvider>
  );
}
