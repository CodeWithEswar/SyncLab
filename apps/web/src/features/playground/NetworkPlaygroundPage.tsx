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
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import { useDeviceRegistry } from '../devices/registry';
import { fetchProjectOperations } from '../operation-studio/operations-api';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import {
  InspectorContent,
  InspectorHeader,
  InspectorMetadata,
  InspectorMetadataRow,
  InspectorSection,
  ResponsiveInspector,
} from '../../components/inspection';
import { useCallback, useMemo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import {
  BoundedTrafficEventBuffer,
  projectTopologyGraph,
  type ManagedDeviceRecord,
  type TopologyTrafficEvent,
} from '@synclab/core';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
} from '@synclab/ui';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const LAST_PLAYGROUND_PROJECT_KEY = 'synclab.playground.lastProject.v1';

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastPlaygroundProject(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_PLAYGROUND_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProjectRef>;
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug.length > 0 &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug.length > 0
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastPlaygroundProject(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_PLAYGROUND_PROJECT_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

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
  const navigate = useNavigate();
  const params = useParams();
  const [, setSearchParams] = useSearchParams();
  const isInsideProjectShell = Boolean(params.workspaceSlug && params.projectSlug);
  const { accessMode, identity, getAccessToken } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;

  // Subscribe to authorized project realtime events so devices/receipts/conflicts update topology live.
  useProjectRealtimeScope(
    config,
    registry.cloud ? registry.workspaceId : undefined,
    registry.cloud ? registry.projectId : undefined,
  );

  // Save valid accessible cloud project selection so standalone `/playground` restores it cleanly.
  useEffect(() => {
    if (registry.cloud && registry.workspaceSlug && registry.projectSlug) {
      writeLastPlaygroundProject({
        workspaceSlug: registry.workspaceSlug,
        projectSlug: registry.projectSlug,
      });
    }
  }, [registry.cloud, registry.projectSlug, registry.workspaceSlug]);

  // Project scope selector data (for authenticated cloud workspaces).
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [wsOverrideSlug, setWsOverrideSlug] = useState<string | null>(null);
  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (wsOverrideSlug) {
      const m = workspaces.find((w) => w.slug === wsOverrideSlug);
      if (m) return m;
    }
    if (registry.workspaceSlug) {
      const m = workspaces.find((w) => w.slug === registry.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [registry.workspaceSlug, workspaces, wsOverrideSlug]);
  const selectorProjectsQuery = useProjectsQuery(selectorWorkspace?.id);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );
  const selectorProject: ProjectDto | null = useMemo(
    () => selectorProjects.find((p) => p.id === registry.projectId) ?? null,
    [registry.projectId, selectorProjects],
  );

  const projectBase =
    registry.cloud && registry.workspaceSlug && registry.projectSlug
      ? `/w/${encodeURIComponent(registry.workspaceSlug)}/p/${encodeURIComponent(registry.projectSlug)}`
      : null;

  const studioPath = useCallback(
    (segment: string) => {
      if (!isInsideProjectShell && registry.cloud && registry.workspaceSlug && registry.projectSlug) {
        if (segment === 'devices') {
          return `/devices?ws=${encodeURIComponent(registry.workspaceSlug)}&project=${encodeURIComponent(registry.projectSlug)}`;
        }
      }
      return projectBase ? `${projectBase}/${segment}` : `/${segment}`;
    },
    [isInsideProjectShell, projectBase, registry.cloud, registry.projectSlug, registry.workspaceSlug],
  );

  const handleSelectWorkspace = useCallback((ws: WorkspaceSummaryDto) => {
    setWsOverrideSlug(ws.slug);
  }, []);

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastPlaygroundProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setWsOverrideSlug(ws.slug);
      if (isInsideProjectShell) {
        void navigate(
          `/w/${encodeURIComponent(ws.slug)}/p/${encodeURIComponent(proj.slug)}/playground`,
        );
      } else {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('ws', ws.slug);
            next.set('project', proj.slug);
            return next;
          },
          { replace: true },
        );
      }
    },
    [isInsideProjectShell, navigate, setSearchParams],
  );

  // Project-scoped PostgreSQL operation observations (separate from global service reachability).
  const projectOpsQuery = useQuery({
    queryKey: queryKeys.sync.operationList(
      userId,
      registry.cloud ? registry.workspaceId : undefined,
      registry.cloud ? registry.projectId : undefined,
      { status: 'all', search: '', limit: 10 },
    ),
    enabled: Boolean(registry.cloud && userId && registry.workspaceId && registry.projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !registry.workspaceId || !registry.projectId) {
        throw new Error('Authentication required.');
      }
      return fetchProjectOperations(
        config.VITE_API_BASE_URL,
        token,
        registry.workspaceId,
        registry.projectId,
        { limit: 10, signal },
      );
    },
  });
  const opCounts = projectOpsQuery.data?.storageStatus === 'live' ? projectOpsQuery.data.counts : null;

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
  const statusTone: 'success' | 'warning' | 'danger' | 'neutral' = selectedNode
    ? selectedNode.status === 'running' ||
      selectedNode.status === 'reachable' ||
      selectedNode.status === 'ready' ||
      selectedNode.status === 'active' ||
      selectedNode.status === 'enabled'
      ? 'success'
      : selectedNode.status === 'paused' ||
          selectedNode.status === 'isolated' ||
          selectedNode.status === 'mixed' ||
          selectedNode.status === 'signal_only'
        ? 'warning'
        : selectedNode.status === 'unreachable' || selectedNode.status === 'unavailable'
          ? 'danger'
          : 'neutral'
    : 'neutral';

  const inspector = (selectedNode || selectedEdge) && (
    <div className="min-w-0 space-y-4 p-3.5 text-sm [overflow-wrap:anywhere]">
      {selectedNode && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--foreground-muted)]">
              {device
                ? `Browser lab · ${device.dimensions.storage}`
                : selectedNode.kind === 'transport-boundary'
                  ? registry.cloud
                    ? `${registry.projectName ?? 'Project'} transport policy`
                    : 'Local sandbox transport policy'
                  : selectedNode.kind === 'realtime-service'
                    ? 'Global wake-up channel (non-authoritative)'
                    : `Global infrastructure · ${service?.stale ? 'stale probe' : (service?.status ?? 'unknown')}`}
            </p>
            <Badge size="sm" className="shrink-0 whitespace-nowrap" tone={statusTone}>
              {selectedNode.status.replaceAll('_', ' ')}
            </Badge>
          </div>

          {selectedNode.kind === 'transport-boundary' && (
            <InspectorSection title="Transport observations">
              <InspectorMetadata>
                <InspectorMetadataRow label="Policy status" value={selectedNode.status.replaceAll('_', ' ')} />
                <InspectorMetadataRow
                  label="Registered devices"
                  mono
                  value={String(selectedNode.metadata['registeredDevices'] ?? 0)}
                />
                <InspectorMetadataRow
                  label="Isolated devices"
                  mono
                  value={String(selectedNode.metadata['isolatedDevices'] ?? 0)}
                />
              </InspectorMetadata>
              {registry.cloud && devices.length === 0 ? (
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--foreground-muted)]">
                  <p>No devices are registered in this project yet.</p>
                  <Button asChild size="compact" variant="outline" className="mt-2">
                    <Link to={studioPath('devices')}>Register a device</Link>
                  </Button>
                </div>
              ) : null}
            </InspectorSection>
          )}

          {selectedNode.kind === 'virtual-device' && device && (
            <InspectorSection title="Device & replica">
              <InspectorMetadata>
                <InspectorMetadataRow
                  label="Runtime state"
                  value={device.dimensions.runtime.replaceAll('_', ' ')}
                />
                <InspectorMetadataRow
                  label="Transport policy"
                  value={device.dimensions.transport.replaceAll('_', ' ')}
                />
                <InspectorMetadataRow
                  label="Profile"
                  value={String(selectedNode.metadata['profile'] ?? device.config.profile)}
                />
                <InspectorMetadataRow
                  label="Replica ID"
                  mono
                  value={String(selectedNode.metadata['replicaId'] ?? device.identity.replicaId)}
                />
                <InspectorMetadataRow
                  label="Local records"
                  mono
                  value={String(selectedNode.metadata['localRecords'] ?? '—')}
                />
                <InspectorMetadataRow
                  label="Pending operations"
                  mono
                  value={String(selectedNode.metadata['pendingOps'] ?? '—')}
                />
                <InspectorMetadataRow
                  label="Dead letters"
                  mono
                  value={String(selectedNode.metadata['deadLetters'] ?? 0)}
                />
                <InspectorMetadataRow
                  label="Pull checkpoint"
                  mono
                  value={String(selectedNode.metadata['checkpoint'] ?? '—')}
                />
              </InspectorMetadata>
            </InspectorSection>
          )}

          {selectedNode.kind === 'synchronization-api' && (
            <>
              <InspectorSection title="Global service health">
                <InspectorMetadata>
                  <InspectorMetadataRow
                    label="Reachability"
                    value={
                      apiReachable === true
                        ? 'Reachable'
                        : apiReachable === false
                          ? 'Unreachable'
                          : 'Unknown'
                    }
                  />
                  <InspectorMetadataRow label="Protocol" mono value="sync/v1" />
                  <InspectorMetadataRow
                    label="Last latency"
                    mono
                    value={
                      service?.latestLatencyMs !== null && service?.latestLatencyMs !== undefined
                        ? `${service.latestLatencyMs} ms`
                        : '—'
                    }
                  />
                  <InspectorMetadataRow
                    label="Last checked"
                    value={
                      service?.lastCheckedAt ? (
                        <Timestamp value={service.lastCheckedAt} mode="local" />
                      ) : (
                        '—'
                      )
                    }
                  />
                </InspectorMetadata>
              </InspectorSection>
              {registry.cloud ? (
                <InspectorSection title="Project sync activity">
                  <InspectorMetadata>
                    <InspectorMetadataRow
                      label="Pending operations"
                      mono
                      value={opCounts ? String(opCounts.pending) : '—'}
                    />
                    <InspectorMetadataRow
                      label="Conflicted"
                      mono
                      value={opCounts ? String(opCounts.conflicted) : '—'}
                    />
                    <InspectorMetadataRow
                      label="Rejected"
                      mono
                      value={opCounts ? String(opCounts.rejected) : '—'}
                    />
                  </InspectorMetadata>
                </InspectorSection>
              ) : null}
            </>
          )}

          {selectedNode.kind === 'authoritative-database' && (
            <>
              <InspectorSection title="Global database health">
                <InspectorMetadata>
                  <InspectorMetadataRow
                    label="Readiness"
                    value={
                      databaseReady === true
                        ? 'Ready'
                        : databaseReady === false
                          ? 'Unavailable'
                          : 'Unknown'
                    }
                  />
                  <InspectorMetadataRow
                    label="Last latency"
                    mono
                    value={
                      service?.latestLatencyMs !== null && service?.latestLatencyMs !== undefined
                        ? `${service.latestLatencyMs} ms`
                        : '—'
                    }
                  />
                  <InspectorMetadataRow
                    label="Last checked"
                    value={
                      service?.lastCheckedAt ? (
                        <Timestamp value={service.lastCheckedAt} mode="local" />
                      ) : (
                        '—'
                      )
                    }
                  />
                </InspectorMetadata>
              </InspectorSection>
              {registry.cloud ? (
                <InspectorSection title="Project persistence">
                  <InspectorMetadata>
                    <InspectorMetadataRow
                      label="Committed operations"
                      mono
                      value={opCounts ? String(opCounts.applied) : '—'}
                    />
                    <InspectorMetadataRow
                      label="Total operations"
                      mono
                      value={opCounts ? String(opCounts.total) : '—'}
                    />
                  </InspectorMetadata>
                </InspectorSection>
              ) : null}
            </>
          )}

          {selectedNode.kind === 'realtime-service' && (
            <InspectorSection title="Realtime channel">
              <InspectorMetadata>
                <InspectorMetadataRow label="Authority" value="Signal only (non-authoritative)" />
                <InspectorMetadataRow
                  label="Status"
                  value={service?.stale ? 'Stale probe' : (service?.status ?? 'Unknown')}
                />
              </InspectorMetadata>
            </InspectorSection>
          )}

          <Accordion title="Technical details">
            <InspectorMetadata>
              <InspectorMetadataRow label="Node ID" mono value={selectedNode.id} />
              <InspectorMetadataRow label="Resource ID" mono value={selectedNode.resourceId} />
              {registry.cloud ? (
                <InspectorMetadataRow label="Project ID" mono value={registry.projectId} />
              ) : null}
              {device ? (
                <InspectorMetadataRow
                  label="Execution generation"
                  mono
                  value={String(device.executionGeneration)}
                />
              ) : null}
            </InspectorMetadata>
          </Accordion>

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
            <div className="flex flex-wrap gap-2">
              <Link
                to="/status"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--foreground-muted)]/50 hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="activity" size={13} className="text-[var(--foreground-muted)]" />
                <span>Service status</span>
                <Icon name="externalLink" size={12} className="text-[var(--foreground-muted)]" />
              </Link>
              {registry.cloud ? (
                <Link
                  to={studioPath('operations')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--foreground-muted)]/50 hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="queueStack" size={13} className="text-[var(--foreground-muted)]" />
                  <span>Operations</span>
                </Link>
              ) : null}
            </div>
          )}
        </>
      )}
      {selectedEdge && (
        <InspectorSection title="Connection details">
          <InspectorMetadata>
            <InspectorMetadataRow label="Relationship" value={selectedEdge.relationship} />
            <InspectorMetadataRow label="State" value={selectedEdge.state.replaceAll('_', ' ')} />
            <InspectorMetadataRow label="Traffic evidence" value="Not measured on this link" />
            <InspectorMetadataRow label="Source" mono value={selectedEdge.sourceNodeId} />
            <InspectorMetadataRow label="Target" mono value={selectedEdge.targetNodeId} />
          </InspectorMetadata>
        </InspectorSection>
      )}
      <div className="space-y-2 border-t border-[var(--border)] pt-3">
        <p className="text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
          Open studio
        </p>
        <nav aria-label="Related studios" className="grid grid-cols-3 gap-1.5">
          {Object.entries(links).map(([path, label]) => (
            <Link
              key={path}
              to={studioPath(path)}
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
    <PageLayout variant="full" className={fullscreen ? 'gap-0 p-0' : 'gap-4'}>
      {!fullscreen && !isInsideProjectShell ? (
        <PageHeader
          title="Network Playground"
          {...(registry.cloud
            ? {
                actionsClassName: 'w-full sm:w-auto',
                actions: (
                  <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 sm:w-auto">
                    <ProjectScopeSelector
                      workspaces={workspaces}
                      selectedWorkspace={selectorWorkspace}
                      projects={selectorProjects}
                      selectedProject={selectorProject}
                      loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                      onSelectWorkspace={handleSelectWorkspace}
                      onSelectProject={handleSelectProject}
                      className="min-w-0 flex-1 sm:flex-none sm:min-w-[15rem] sm:max-w-[22rem]"
                    />
                    {devices.length === 0 ? (
                      <Button asChild size="sm" variant="outline" className="shrink-0">
                        <Link to={studioPath('devices')}>Register device</Link>
                      </Button>
                    ) : null}
                  </div>
                ),
              }
            : {})}
        />
      ) : null}
      <div
        ref={host}
        className={
          fullscreen
            ? 'fixed inset-0 z-40 overflow-auto bg-[var(--background)] p-2'
            : 'min-w-0 space-y-3'
        }
      >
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
            <ResponsiveInspector
              open={Boolean(inspector)}
              onOpenChange={(v) => {
                if (!v) select([]);
              }}
            >
              <InspectorHeader
                title={title}
                {...(selectedNode
                  ? {
                      badge: (
                        <Badge size="compact" tone={statusTone}>
                          {selectedNode.status.replaceAll('_', ' ')}
                        </Badge>
                      ),
                    }
                  : {})}
                closeLabel="Close node inspector"
              />
              <InspectorContent className="p-0">{inspector}</InspectorContent>
            </ResponsiveInspector>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground-muted)]">
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" variant="ghost">
                  <Icon name="info" size={14} />
                  {registry.cloud ? 'Project topology' : 'Local sandbox'}
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                Dragging changes only personal coordinates in this browser. Links describe supported
                relationships, not successful requests. Device controls use authorized local lab
                services. Public probes are separate from project-scoped synchronization activity.
              </PopoverContent>
            </Popover>
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {devices.length
                  ? `${projection.nodes.length} nodes · ${projection.edges.length} connections`
                  : registry.cloud
                    ? `No devices registered in ${registry.projectName ?? 'this project'}`
                    : 'No registered devices'}{' '}
                {prefs.locked ? '· Locked' : ''} {status.isError ? '· Monitoring unavailable' : ''}
              </span>
              {registry.cloud && devices.length === 0 ? (
                <Link
                  to={studioPath('devices')}
                  className="font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                >
                  Open Device Studio
                </Link>
              ) : null}
            </div>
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

function StandaloneAuthenticatedPlayground() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const activeWorkspace = useMemo(() => {
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    const last = readLastPlaygroundProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [selectedWsSlug, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const targetProject = useMemo(() => {
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastPlaygroundProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, projectParam, projects]);

  // Keep `/playground?ws=<ws>&project=<proj>` synchronized without leaving the sidebar route
  // or rendering ProjectStudioHost's double workspace/project hero chrome.
  useEffect(() => {
    if (!activeWorkspace || !targetProject) return;
    writeLastPlaygroundProject({
      workspaceSlug: activeWorkspace.slug,
      projectSlug: targetProject.slug,
    });
    if (wsParam !== activeWorkspace.slug || projectParam !== targetProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', targetProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeWorkspace, projectParam, setSearchParams, targetProject, wsParam]);

  if (workspacesQuery.isLoading || (activeWorkspace && projectsQuery.isLoading)) {
    return (
      <PageLayout variant="full" className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </PageLayout>
    );
  }

  if (!activeWorkspace || !targetProject) {
    return (
      <PageLayout variant="wide" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Network Playground</h1>
          <ProjectScopeSelector
            workspaces={workspaces}
            selectedWorkspace={activeWorkspace}
            projects={projects}
            selectedProject={targetProject}
            loading={false}
            onSelectWorkspace={(ws) => setSelectedWsSlug(ws.slug)}
            onSelectProject={(ws, proj) => {
              writeLastPlaygroundProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
              setSearchParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('ws', ws.slug);
                  next.set('project', proj.slug);
                  return next;
                },
                { replace: true },
              );
            }}
            className="w-full sm:w-auto sm:min-w-[16rem] sm:max-w-[24rem]"
          />
        </div>
        <EmptyState
          titleAs="h2"
          icon="topology"
          title="Select a project to view its topology"
          description="Network Playground displays devices, transport policies, and synchronization activity scoped to a real project."
          primaryAction={
            activeWorkspace ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                  Create or select project
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="primary">
                <Link to="/workspaces">Open workspaces</Link>
              </Button>
            )
          }
        />
      </PageLayout>
    );
  }

  return (
    <ProjectScopedPlayground
      workspaceSlug={activeWorkspace.slug}
      projectSlug={targetProject.slug}
      cloud
    />
  );
}

function ProjectScopedPlayground(override?: {
  readonly workspaceSlug?: string;
  readonly projectSlug?: string;
  readonly cloud?: boolean;
}) {
  const registry = useDeviceRegistry(override);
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
        key={`${registry.accountId}:${registry.workspaceId}:${registry.projectId}`}
      />
    </ReactFlowProvider>
  );
}

export default function NetworkPlaygroundPage() {
  const { projectSlug } = useParams();
  const { accessMode } = useAuth();
  if (accessMode === 'authenticated' && !projectSlug) {
    return <StandaloneAuthenticatedPlayground />;
  }
  return <ProjectScopedPlayground />;
}
