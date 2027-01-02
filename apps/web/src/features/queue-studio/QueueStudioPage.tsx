import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  KeyValueList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  SearchInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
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
  Timestamp,
  useToast,
  type SegmentedOption,
} from '@synclab/ui';
import {
  QUEUE_SIM_STUDIO_ID,
  buildQueueSimulationExport,
  parseQueueSimulationImport,
  serializeQueueSimulationState,
  validateQueueSimulationCheckpoint,
  type OutboxStatus,
  type QueueCapacitySnapshot,
  type QueueOperationRecord,
  type QueueSimulationStatePayload,
  type SimulationScopeKey,
  type SimulationSessionRecord,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import {
  deleteLocalSimulation,
  duplicateLocalSimulation,
  listLocalSimulations,
  loadLocalSimulation,
  saveLocalSimulation,
} from '../../lib/simulation/localSimulationStore';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useAuth } from '../auth/providers/AuthProvider';
import { useReplicaPicker } from '../devices/ReplicaPicker';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { formatReadableBytes } from '../local-storage/schema-parser';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { fetchProjectDeviceOptions } from '../operation-studio/operations-api';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import {
  useProjectQuery,
  useProjectsQuery,
  useWorkspaceQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import {
  apiRequest,
  type ProjectDto,
  type WorkspaceSummaryDto,
} from '../workspaces/workspace-api';
import { AddOperationDialog } from './AddOperationDialog';
import { EventTimeline } from './EventTimeline';
import { LifecycleInspector } from './LifecycleInspector';
import {
  ProjectQueueCapacityCard,
  ProjectQueueDiagnosticsPanel,
  ProjectQueueInboxPanel,
  ProjectQueueMetricGrid,
  ProjectQueueOperationsPanel,
  type CloudOperationCounts,
  type CloudOperationSummary,
} from './ProjectQueuePanels';
import { SaveSimulationDialog } from './SaveSimulationDialog';
import { SavedSessionsDialog } from './SavedSessionsDialog';
import { SimulationInfoDialog } from './SimulationInfoDialog';
import { SimulatorControlPanel, type ScenarioRunStatus } from './SimulatorControlPanel';
import {
  CLOCK_STEP_MS,
  DEFAULT_LEASE_TTL_MS,
  OUTBOX_STATE_META,
  SANDBOX_CAPACITY_POLICY,
  SANDBOX_COLLECTION_ID,
  SANDBOX_CONTEXT,
  SANDBOX_INITIAL_TIME,
  SIMULATION_SCENARIOS,
  createSandboxRuntime,
  explainDependency,
  type ScenarioStepContext,
} from './scenarios';

type QueueViewMode = 'project' | 'sandbox';

interface OperationsApiResponse {
  readonly projectId: string;
  readonly operations: readonly CloudOperationSummary[];
  readonly counts?: CloudOperationCounts;
  readonly storageStatus: string;
}

const LAST_QUEUES_PROJECT_KEY = 'synclab.queues.lastProject.v1';

function readLastQueuesProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_QUEUES_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { workspaceSlug?: unknown; projectSlug?: unknown };
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastQueuesProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_QUEUES_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

const MODE_OPTIONS: readonly SegmentedOption<QueueViewMode>[] = [
  { value: 'sandbox', label: 'Sandbox' },
  { value: 'project', label: 'Project' },
];

const OUTBOX_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'in_flight', label: 'In flight' },
  { value: 'retry_waiting', label: 'Retry waiting' },
  { value: 'outcome_unknown', label: 'Outcome unknown' },
  { value: 'conflict', label: 'Conflict' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'dead_letter', label: 'Dead letter' },
] as const;

function statusTone(
  status: OutboxStatus,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' {
  switch (status) {
    case 'acknowledged':
      return 'success';
    case 'claimed':
    case 'in_flight':
      return 'info';
    case 'retry_waiting':
    case 'outcome_unknown':
    case 'conflict':
      return 'warning';
    case 'rejected':
    case 'dead_letter':
      return 'danger';
    default:
      return 'outline';
  }
}

function truncateId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

const SCENARIO_OPTIONS = SIMULATION_SCENARIOS.map((s) => ({
  value: s.id,
  label: s.label,
  group: s.category,
}));

function formatClockTime(date: Date): string {
  return `${date.toISOString().slice(11, 19)} UTC`;
}

function formatLeaseRemaining(expiresAt: string, nowMs: number): string {
  const deltaSec = Math.round((Date.parse(expiresAt) - nowMs) / 1000);
  if (deltaSec > 0) return `${deltaSec}s left`;
  if (deltaSec === 0) return 'Expiring now';
  return `Expired ${Math.abs(deltaSec)}s ago`;
}

function SandboxCapacityCard({ capacity }: { readonly capacity: QueueCapacitySnapshot }) {
  const countPct = Math.min(100, Math.round(capacity.countRatio * 100));
  const bytesPct = Math.min(100, Math.round(capacity.bytesRatio * 100));
  const opsRemaining = Math.max(0, capacity.maxPendingOperations - capacity.pendingCount);
  const bytesRemaining = Math.max(0, capacity.maxPendingBytes - capacity.pendingBytes);

  return (
    <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Queue capacity
          </h2>
          <Badge
            size="compact"
            tone={
              capacity.level === 'critical'
                ? 'danger'
                : capacity.level === 'warning'
                  ? 'warning'
                  : 'success'
            }
            className="shrink-0 whitespace-nowrap"
          >
            {capacity.level === 'ok' ? 'Normal' : capacity.level}
          </Badge>
        </div>
        <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
          {opsRemaining} op(s) · {formatReadableBytes(bytesRemaining)} free
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--foreground-muted)] tabular-nums">
            <span>
              Operations ({capacity.pendingCount} / {capacity.maxPendingOperations})
            </span>
            <span className="font-mono">{countPct}%</span>
          </div>
          <Progress value={countPct} max={100} label="Queue operation capacity" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--foreground-muted)] tabular-nums">
            <span>
              Payload bytes ({formatReadableBytes(capacity.pendingBytes)} /{' '}
              {formatReadableBytes(capacity.maxPendingBytes)})
            </span>
            <span className="font-mono">{bytesPct}%</span>
          </div>
          <Progress value={bytesPct} max={100} label="Queue byte capacity" />
        </div>
      </div>

      {!capacity.canAccept ? (
        <Alert
          tone="warning"
          title="Queue capacity reached — backpressure active"
          description={
            capacity.reason ??
            'New operations are rejected to preserve existing queued operations. Process or clear existing operations to free space.'
          }
        />
      ) : null}
    </Card>
  );
}

/**
 * Queues — unified queue management and inspection console.
 *
 * - **Project mode** (default on `/w/:workspaceSlug/p/:projectSlug/queues`, selectable on
 *   `/queues` when signed in): reads authoritative `public.sync_operations`, registered
 *   project devices, and browser OPFS SQLite table counts honestly without fabricating leases,
 *   inbox rows, or sandbox backpressure caps.
 * - **Sandbox mode** (default on standalone `/queues` for guests): runs the real `@synclab/core`
 *   `PersistentQueueEngine` and `@synclab/algorithms` scheduler inside an isolated in-memory
 *   store with progressive-disclosure controls in a responsive `Sheet`.
 */
export default function QueueStudioPage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const { workspaceSlug: routeWsSlug, projectSlug: routeProjectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const isRouteProjectScoped = Boolean(routeWsSlug && routeProjectSlug);
  const { accessMode, identity, getAccessToken } = useAuth();
  const isAuth = accessMode === 'authenticated';
  const { notify } = useToast();

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined) ??
    'http://localhost:4000'
  ).replace(/\/+$/, '');

  // Route-scoped workspace/project lookup
  const routeWorkspaceQuery = useWorkspaceQuery(isRouteProjectScoped ? routeWsSlug : undefined);
  const routeProjectQuery = useProjectQuery(
    isRouteProjectScoped ? routeWorkspaceQuery.data?.id : undefined,
    isRouteProjectScoped ? routeProjectSlug : undefined,
  );

  // Standalone /queues workspace/project selector queries (separate browsing state)
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectorWsSlug, setSelectorWsSlug] = useState<string | null>(null);
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const standaloneActiveWs: WorkspaceSummaryDto | null = useMemo(() => {
    if (isRouteProjectScoped || !isAuth) return null;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastQueuesProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, isRouteProjectScoped, workspaces, wsParam]);

  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (isRouteProjectScoped || !isAuth) return null;
    if (selectorWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectorWsSlug);
      if (m) return m;
    }
    return standaloneActiveWs;
  }, [isAuth, isRouteProjectScoped, selectorWsSlug, standaloneActiveWs, workspaces]);

  const standaloneProjectsQuery = useProjectsQuery(
    !isRouteProjectScoped && isAuth ? standaloneActiveWs?.id : undefined,
  );
  const selectorProjectsQuery = useProjectsQuery(
    !isRouteProjectScoped && isAuth ? selectorWorkspace?.id : undefined,
  );
  const standaloneProjects = useMemo(
    () => standaloneProjectsQuery.data ?? [],
    [standaloneProjectsQuery.data],
  );
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  const standaloneActiveProject: ProjectDto | null = useMemo(() => {
    if (isRouteProjectScoped || !isAuth) return null;
    if (projectParam) {
      const m = standaloneProjects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastQueuesProject();
    if (last && standaloneActiveWs && last.workspaceSlug === standaloneActiveWs.slug) {
      const m = standaloneProjects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return standaloneProjects[0] ?? null;
  }, [isAuth, isRouteProjectScoped, projectParam, standaloneActiveWs, standaloneProjects]);

  const workspace = isRouteProjectScoped ? routeWorkspaceQuery.data ?? null : standaloneActiveWs;
  const project = isRouteProjectScoped ? routeProjectQuery.data ?? null : standaloneActiveProject;
  const activeWsSlug = workspace?.slug ?? routeWsSlug ?? null;
  const activeProjectSlug = project?.slug ?? routeProjectSlug ?? null;

  const [viewMode, setViewMode] = useState<QueueViewMode>(
    isRouteProjectScoped ? 'project' : 'sandbox',
  );
  const activeMode: QueueViewMode =
    viewMode === 'project' && !isAuth && !isRouteProjectScoped ? 'sandbox' : viewMode;

  const [projectDeviceFilter, setProjectDeviceFilter] = useState<string>('all');
  const [projectTab, setProjectTab] = useState('overview');
  const [controlsSheetOpen, setControlsSheetOpen] = useState(false);

  const handleModeChange = useCallback(
    (next: QueueViewMode) => {
      if (next === activeMode) return;
      if (next === 'project' && !isAuth && !isRouteProjectScoped) {
        notify({
          title: 'Sign in required',
          description: 'Project mode requires an authenticated workspace session.',
          variant: 'info',
        });
        return;
      }
      setViewMode(next);
    },
    [activeMode, isAuth, isRouteProjectScoped, notify],
  );

  // Scoped project operations query (authoritative PostgreSQL)
  const liveOpsQuery = useQuery({
    queryKey: [
      'project-operations',
      identity?.userId ?? 'anon',
      workspace?.id ?? '',
      project?.id ?? '',
    ],
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(workspace?.id) &&
      Boolean(project?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      return apiRequest<OperationsApiResponse>(
        apiBaseUrl,
        `/v1/projects/${encodeURIComponent(project?.id ?? '')}/operations?workspaceId=${encodeURIComponent(workspace?.id ?? '')}&limit=100`,
        token,
        { signal },
      );
    },
  });

  // Scoped project devices query
  const devicesQuery = useQuery({
    queryKey: ['project-devices-options', workspace?.id ?? '', project?.id ?? ''],
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(workspace?.id) &&
      Boolean(project?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !workspace?.id || !project?.id) return [];
      return fetchProjectDeviceOptions(apiBaseUrl, token, workspace.id, project.id, signal);
    },
  });
  const projectDevices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);

  // Share the immutable UUID scope with Local Storage for real OPFS SQLite reads.
  const replica = useReplicaPicker();
  const localScope = useMemo(() => {
    const isGuest = !isAuth || !identity?.userId;
    return {
      accountId: isGuest ? 'guest-local' : identity.userId,
      workspaceId:
        replica.selected?.identity.workspaceId ??
        workspace?.id ??
        (activeWsSlug ? `ws-${activeWsSlug}` : 'local-sandbox'),
      projectId:
        replica.selected?.identity.projectId ??
        project?.id ??
        (activeProjectSlug ? `proj-${activeProjectSlug}` : 'default'),
      deviceId: replica.deviceId,
      isGuest,
    };
  }, [
    activeProjectSlug,
    activeWsSlug,
    identity?.userId,
    isAuth,
    project?.id,
    replica.deviceId,
    replica.selected?.identity.projectId,
    replica.selected?.identity.workspaceId,
    workspace?.id,
  ]);

  const localDbId = useMemo(() => {
    try {
      return deriveDatabaseId(localScope);
    } catch {
      return 'invalid-scope';
    }
  }, [localScope]);

  const localScopeResolved = Boolean(workspace?.id && project?.id);

  const localDb = useLocalDatabase({
    databaseId: localDbId,
    scope: localScope,
    autoOpen:
      !replica.blocked &&
      activeMode === 'project' &&
      localScopeResolved &&
      localDbId !== 'invalid-scope',
  });

  // Sandbox runtime state (isolated in-memory PersistentQueueEngine)
  const [simInstanceKey, setSimInstanceKey] = useState(0);
  const runtime = useMemo(() => {
    void simInstanceKey;
    return createSandboxRuntime();
  }, [simInstanceKey]);
  const { clockRef, mutStore, mutEngine, qStore, qEngine } = runtime;

  const [tick, setTick] = useState(0);
  const [seqCounter, setSeqCounter] = useState(1);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [inspectOp, setInspectOp] = useState<QueueOperationRecord | null>(null);
  const [simInfoOpen, setSimInfoOpen] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [sessionsDialogOpen, setSessionsDialogOpen] = useState(false);
  const [savedSessions, setSavedSessions] = useState<readonly SimulationSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsWarning, setSessionsWarning] = useState<string | null>(null);
  const [savingSim, setSavingSim] = useState(false);
  const [activeSession, setActiveSession] = useState<SimulationSessionRecord | null>(null);
  const [saveStatus, setSaveStatus] = useState<
    'temporary' | 'saving_local' | 'saved_local' | 'syncing' | 'saved_cloud' | 'save_failed'
  >('temporary');
  const [lastRecordId, setLastRecordId] = useState<string | null>(null);
  const [lastRecordRev, setLastRecordRev] = useState<number>(0);
  const [outboxSearch, setOutboxSearch] = useState('');
  const [outboxStatusFilter, setOutboxStatusFilter] = useState<'all' | OutboxStatus>('all');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    SIMULATION_SCENARIOS[0]?.id ?? 'basic-lifecycle',
  );
  const [scenarioStepIdx, setScenarioStepIdx] = useState(0);
  const [scenarioRunning, setScenarioRunning] = useState(false);
  const [scenarioSpeedMs, setScenarioSpeedMs] = useState('850');
  const [scenarioLastSummary, setScenarioLastSummary] = useState<string | null>(null);

  const scenarioStateRef = useRef<ScenarioStepContext['state']>({
    lastRecordId: null,
    lastRecordRev: 0,
    lastOperationId: null,
    lastClaimedOpId: null,
    lastClaimedOwner: null,
    lastFencingToken: 0,
    seqCounter: 1,
  });
  const stepLockRef = useRef(false);
  const autoTimerRef = useRef<number | null>(null);

  const bump = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const unsubscribe = qEngine.events.subscribe(() => {
      setTick((t) => t + 1);
    });
    return () => {
      unsubscribe();
    };
  }, [qEngine]);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [simInstanceKey]);

  const snapshot = useMemo(() => {
    void tick;
    return qEngine.getSnapshot();
  }, [qEngine, tick]);

  const operations = useMemo(() => {
    void tick;
    return qStore.listOperations();
  }, [qStore, tick]);

  const operationsById = useMemo(
    () => new Map(operations.map((op) => [op.operationId, op])),
    [operations],
  );

  const filteredOperations = useMemo(() => {
    const q = outboxSearch.trim().toLowerCase();
    return operations.filter((op) => {
      if (outboxStatusFilter !== 'all' && op.status !== outboxStatusFilter) return false;
      if (!q) return true;
      return (
        op.operationId.toLowerCase().includes(q) ||
        op.operationType.toLowerCase().includes(q) ||
        op.recordId.toLowerCase().includes(q) ||
        String(op.localSequence).includes(q)
      );
    });
  }, [operations, outboxSearch, outboxStatusFilter]);

  const leases = useMemo(() => {
    void tick;
    return qStore.listLeases();
  }, [qStore, tick]);

  const events = useMemo(() => {
    void tick;
    return [...qStore.listEvents(100)].reverse();
  }, [qStore, tick]);

  const inspectOpEvents = useMemo(() => {
    if (!inspectOp) return [];
    return events.filter((e) => e.operationId === inspectOp.operationId);
  }, [events, inspectOp]);

  const inboxEntries = useMemo(() => {
    void tick;
    return qStore.listInboxEntries();
  }, [qStore, tick]);

  const consistency = useMemo(() => {
    void tick;
    return qEngine.checkConsistency();
  }, [qEngine, tick]);

  const previewBatch = useMemo(() => {
    void tick;
    return qEngine.previewNextBatch({ maxOperations: 5 });
  }, [qEngine, tick]);

  const deadLetters = operations.filter((o) => o.status === 'dead_letter');
  const nowMs = clockRef.now.getTime();
  const expiredLeaseCount = leases.filter(
    (l) => l.status === 'active' && Date.parse(l.expiresAt) <= nowMs,
  ).length;
  const hasProgress = operations.length > 0 || inboxEntries.length > 0 || leases.length > 0;

  const selectedScenario =
    SIMULATION_SCENARIOS.find((s) => s.id === selectedScenarioId) ?? SIMULATION_SCENARIOS[0];

  const enqueueOperation = useCallback(
    async (input: {
      readonly type: 'create' | 'update' | 'delete';
      readonly item: string;
      readonly qty: number;
      readonly chainOnLast: boolean;
      readonly priority?: number;
    }): Promise<{ ok: boolean; recordId?: string; localRevision?: number; message: string }> => {
      const useChained =
        input.chainOnLast &&
        (scenarioStateRef.current.lastRecordId !== null || lastRecordId !== null);
      const recordId = useChained
        ? (scenarioStateRef.current.lastRecordId ?? lastRecordId ?? generateOperationId())
        : generateOperationId();
      const expectedRev = scenarioStateRef.current.lastRecordRev || lastRecordRev || 1;
      const opId = generateOperationId();

      const mutationInput =
        useChained && input.type === 'delete'
          ? {
              type: 'delete' as const,
              operationId: opId,
              collectionId: SANDBOX_COLLECTION_ID,
              recordId,
              expectedLocalRevision: expectedRev,
              schemaVersion: 1,
            }
          : useChained && input.type === 'update'
            ? {
                type: 'update' as const,
                operationId: opId,
                collectionId: SANDBOX_COLLECTION_ID,
                recordId,
                expectedLocalRevision: expectedRev,
                payload: { item: input.item, qty: input.qty },
                schemaVersion: 1,
              }
            : {
                type: 'create' as const,
                operationId: opId,
                collectionId: SANDBOX_COLLECTION_ID,
                recordId,
                payload: { item: input.item, qty: input.qty },
                schemaVersion: 1,
              };

      const res = await mutEngine.execute(SANDBOX_CONTEXT, mutationInput, {
        policy: { role: 'editor', authState: 'guest-local' },
        checkQueueCapacity: (bytes) => {
          const cap = qEngine.checkCapacity(bytes);
          return cap.canAccept
            ? null
            : { code: 'QUEUE_CAPACITY_EXCEEDED', message: cap.reason ?? 'Queue is full.' };
        },
      });

      if (res.status === 'committed') {
        const entry = mutStore.getOutboxEntry(opId);
        if (entry) {
          qStore.seedFromOutboxEntry(entry, input.priority ?? (useChained ? 5 : 10));
        }
        scenarioStateRef.current.lastRecordId = res.recordId;
        scenarioStateRef.current.lastRecordRev = res.localRevision;
        scenarioStateRef.current.lastOperationId = opId;
        setLastRecordId(res.recordId);
        setLastRecordRev(res.localRevision);
        bump();
        return {
          ok: true,
          recordId: res.recordId,
          localRevision: res.localRevision,
          message: `${useChained ? `Chained ${input.type}` : 'Create'} queued (seq #${res.localSequence}).`,
        };
      }
      return { ok: false, message: `${res.error.code}: ${res.error.message}` };
    },
    [bump, lastRecordId, lastRecordRev, mutEngine, mutStore, qEngine, qStore],
  );

  const enqueueMutation = async (chainOnLast: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await enqueueOperation({
        type: chainOnLast ? 'update' : 'create',
        item: 'Stock batch',
        qty: chainOnLast ? Math.max(1, lastRecordRev) * 10 : 10,
        chainOnLast,
      });
      notify({
        title: outcome.ok
          ? chainOnLast
            ? 'Dependent update queued'
            : 'Operation queued'
          : 'Backpressure rejected operation',
        description: outcome.message,
        variant: outcome.ok ? 'success' : 'warning',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = () => {
    const claimed = qEngine.claimNextBatch({
      ownerId: 'sandbox-worker-1',
      ttlMs: DEFAULT_LEASE_TTL_MS,
      maxOperations: 5,
    });
    bump();
    if (claimed.status === 'claimed') {
      notify({
        title: `Claimed ${claimed.operations.length} op(s)`,
        description: `Lease acquired · fencing token #${claimed.lease.fencingToken}`,
        variant: 'info',
      });
    } else {
      notify({
        title: 'No eligible operations to claim',
        description:
          claimed.skipped.length > 0
            ? `${claimed.skipped.length} op(s) skipped (${claimed.skipped[0]?.reason ?? 'blocked'}).`
            : 'Add an operation or clear dependencies first.',
        variant: 'info',
      });
    }
  };

  const handleAdvanceClockMs = (deltaMs: number) => {
    const safeDelta = Math.max(1000, Math.round(deltaMs));
    clockRef.now = new Date(clockRef.now.getTime() + safeDelta);
    bump();
    const secs = Math.round(safeDelta / 1000);
    const label = secs >= 60 && secs % 60 === 0 ? `+${secs / 60}m` : `+${secs}s`;
    notify({
      title: `Simulation clock advanced ${label}`,
      description: formatClockTime(clockRef.now),
      variant: 'info',
    });
  };

  const handleCopySimState = () => {
    const summary = {
      mode: 'isolated-sandbox',
      clockIso: clockRef.now.toISOString(),
      scenario: selectedScenarioId,
      step: scenarioStepIdx,
      counts: snapshot.countsByStatus,
      activeLeases: snapshot.activeLeaseCount,
      inboxCount: inboxEntries.length,
    };
    void navigator.clipboard?.writeText(JSON.stringify(summary, null, 2));
    notify({
      title: 'Simulation state copied',
      description: 'Sanitized sandbox snapshot copied to clipboard.',
      variant: 'success',
    });
  };

  const handleRecoverExpired = () => {
    const recovered = qEngine.recoverStaleClaims();
    bump();
    notify({
      title: 'Expired claim recovery finished',
      description: `${recovered.recoveredToPending.length} to pending · ${recovered.markedOutcomeUnknown.length} outcome_unknown`,
      variant: recovered.markedOutcomeUnknown.length > 0 ? 'warning' : 'success',
    });
  };

  const simScope: SimulationScopeKey = useMemo(
    () => ({
      accountId: isAuth && identity?.userId ? identity.userId : 'guest-local',
      workspaceId: workspace?.id ?? activeWsSlug ?? 'local',
      projectId: project?.id ?? activeProjectSlug ?? 'default',
      studioId: QUEUE_SIM_STUDIO_ID,
    }),
    [activeProjectSlug, activeWsSlug, identity?.userId, isAuth, project?.id, workspace?.id],
  );

  const cloudSimAvailable = isAuth && Boolean(workspace?.id && project?.id);

  const fetchCloudSessionDetail = useCallback(
    async (sessionId: string) => {
      if (!cloudSimAvailable || !workspace?.id || !project?.id) {
        throw new Error('Sign in to access team cloud simulations.');
      }
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required to access team cloud simulations.');
      return apiRequest<{
        session: SimulationSessionRecord;
        latestCheckpoint: {
          id: string;
          sessionId: string;
          sequenceNumber: number;
          simulationClockIso: string;
          engineVersion: string;
          stateSchemaVersion: number;
          checksum: string;
          statePayload: unknown;
          createdAt: string;
        } | null;
      }>(
        apiBaseUrl,
        `/v1/projects/${encodeURIComponent(project.id)}/simulations/${encodeURIComponent(sessionId)}?workspaceId=${encodeURIComponent(workspace.id)}`,
        token,
      );
    },
    [apiBaseUrl, cloudSimAvailable, getAccessToken, project?.id, workspace?.id],
  );

  const refreshSavedSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    setSessionsWarning(null);
    try {
      const localList = await listLocalSimulations(simScope);
      let cloudList: readonly SimulationSessionRecord[] = [];
      let cloudWarn: string | null = null;

      if (cloudSimAvailable && workspace?.id && project?.id) {
        try {
          const token = await getAccessToken();
          if (token) {
            const res = await apiRequest<{
              sessions: readonly SimulationSessionRecord[];
              storageStatus: 'live' | 'not_enabled_live';
            }>(
              apiBaseUrl,
              `/v1/projects/${encodeURIComponent(project.id)}/simulations?workspaceId=${encodeURIComponent(workspace.id)}&studioId=${encodeURIComponent(QUEUE_SIM_STUDIO_ID)}&limit=50`,
              token,
            );
            cloudList = res.sessions;
            if (res.storageStatus === 'not_enabled_live') {
              cloudWarn =
                'Team cloud storage is not configured on the API server; showing local sessions only.';
            }
          }
        } catch (err) {
          cloudWarn =
            err instanceof Error
              ? `Could not load team cloud sessions (${err.message}). Showing local sessions.`
              : 'Could not load team cloud sessions. Showing local sessions.';
        }
      }

      const merged = [...cloudList, ...localList].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
      setSavedSessions(merged);
      setSessionsWarning(cloudWarn);
    } catch (err) {
      setSessionsError(
        err instanceof Error ? err.message : 'Unable to read local simulation storage.',
      );
    } finally {
      setSessionsLoading(false);
    }
  }, [apiBaseUrl, cloudSimAvailable, getAccessToken, project?.id, simScope, workspace?.id]);

  const applyRestoredQueueState = useCallback(
    (payload: QueueSimulationStatePayload, session: SimulationSessionRecord | null) => {
      setScenarioRunning(false);
      qStore.restoreSnapshot({
        operations: payload.operations,
        leases: payload.leases,
        events: payload.events,
        inbox: payload.inbox,
        fencingCounter: payload.fencingCounter,
      });
      clockRef.now = new Date(payload.clockIso);
      if (payload.scenarioId) setSelectedScenarioId(payload.scenarioId);
      setScenarioStepIdx(payload.scenarioStepIdx);
      setLastRecordId(payload.lastRecordId);
      setLastRecordRev(payload.lastRecordRev);
      setSeqCounter(payload.seqCounter || 1);
      scenarioStateRef.current = {
        lastRecordId: payload.lastRecordId,
        lastRecordRev: payload.lastRecordRev,
        lastOperationId: payload.operations[payload.operations.length - 1]?.operationId ?? null,
        lastClaimedOpId: null,
        lastClaimedOwner: null,
        lastFencingToken: payload.fencingCounter,
        seqCounter: payload.seqCounter || 1,
      };
      setActiveSession(session);
      setSaveStatus(session?.persistenceMode === 'cloud' ? 'saved_cloud' : 'saved_local');
      bump();
    },
    [bump, clockRef, qStore],
  );

  const handleSaveSimulation = useCallback(
    async (input: {
      readonly name: string;
      readonly description: string | null;
      readonly mode: 'local' | 'cloud';
    }) => {
      setSavingSim(true);
      setSaveStatus(input.mode === 'cloud' ? 'syncing' : 'saving_local');
      try {
        const checkpoint = await serializeQueueSimulationState({
          qStore,
          clockIso: clockRef.now.toISOString(),
          scenarioId: selectedScenarioId,
          scenarioStepIdx,
          lastRecordId,
          lastRecordRev,
          seqCounter,
        });
        const actorId = simScope.accountId;

        if (input.mode === 'cloud' && cloudSimAvailable && workspace?.id && project?.id) {
          const token = await getAccessToken();
          if (!token) throw new Error('Sign in required to save to cloud storage.');

          const appendToExisting =
            activeSession !== null &&
            activeSession.persistenceMode === 'cloud' &&
            activeSession.name === input.name;

          if (appendToExisting) {
            const nextSeq = activeSession.latestCheckpointSeq + 1;
            await apiRequest<{
              deduplicated: boolean;
              sequenceNumber: number;
              checksum: string;
            }>(
              apiBaseUrl,
              `/v1/projects/${encodeURIComponent(project.id)}/simulations/${encodeURIComponent(activeSession.id)}/checkpoints`,
              token,
              {
                method: 'POST',
                body: JSON.stringify({
                  workspaceId: workspace.id,
                  checkpoint: {
                    sequenceNumber: nextSeq,
                    simulationClockIso: checkpoint.payload.clockIso,
                    engineVersion: checkpoint.engineVersion,
                    stateSchemaVersion: checkpoint.stateSchemaVersion,
                    checksum: checkpoint.checksum,
                    statePayload: checkpoint.payload as unknown as Record<string, unknown>,
                  },
                }),
              },
            );
            let updatedSession: SimulationSessionRecord = {
              ...activeSession,
              latestCheckpointSeq: Math.max(activeSession.latestCheckpointSeq, nextSeq),
              updatedBy: actorId,
              updatedAt: new Date().toISOString(),
            };
            if (input.description !== activeSession.description) {
              const patched = await apiRequest<{ session: SimulationSessionRecord }>(
                apiBaseUrl,
                `/v1/projects/${encodeURIComponent(project.id)}/simulations/${encodeURIComponent(activeSession.id)}`,
                token,
                {
                  method: 'PATCH',
                  body: JSON.stringify({
                    workspaceId: workspace.id,
                    expectedRevision: activeSession.revision,
                    description: input.description,
                  }),
                },
              );
              updatedSession = patched.session;
            }
            setActiveSession(updatedSession);
            setSaveStatus('saved_cloud');
            notify({
              title: 'Checkpoint saved to team',
              description: `Checkpoint #${nextSeq} verified (SHA-256) in PostgreSQL.`,
              variant: 'success',
            });
            void refreshSavedSessions();
            return;
          }

          const res = await apiRequest<{ session: SimulationSessionRecord }>(
            apiBaseUrl,
            `/v1/projects/${encodeURIComponent(project.id)}/simulations`,
            token,
            {
              method: 'POST',
              body: JSON.stringify({
                workspaceId: workspace.id,
                studioId: QUEUE_SIM_STUDIO_ID,
                name: input.name,
                description: input.description,
                scenarioId: selectedScenarioId,
                status: 'paused',
                engineVersion: checkpoint.engineVersion,
                stateSchemaVersion: checkpoint.stateSchemaVersion,
                initialCheckpoint: {
                  sequenceNumber: 1,
                  simulationClockIso: checkpoint.payload.clockIso,
                  engineVersion: checkpoint.engineVersion,
                  stateSchemaVersion: checkpoint.stateSchemaVersion,
                  checksum: checkpoint.checksum,
                  statePayload: checkpoint.payload as unknown as Record<string, unknown>,
                },
              }),
            },
          );
          setActiveSession(res.session);
          setSaveStatus('saved_cloud');
          notify({
            title: 'Saved to team cloud',
            description: 'Teammates in this project can now view and resume this checkpoint.',
            variant: 'success',
          });
          void refreshSavedSessions();
          return;
        }

        const saved = await saveLocalSimulation({
          scope: simScope,
          ...(activeSession && activeSession.persistenceMode === 'local'
            ? { existingSessionId: activeSession.id }
            : {}),
          name: input.name,
          description: input.description,
          scenarioId: selectedScenarioId,
          engineVersion: checkpoint.engineVersion,
          stateSchemaVersion: checkpoint.stateSchemaVersion,
          status: 'paused',
          simulationClockIso: checkpoint.payload.clockIso,
          checksum: checkpoint.checksum,
          statePayload: checkpoint.payload,
          actorId,
        });
        setActiveSession(saved.session);
        setSaveStatus('saved_local');
        notify({
          title: 'Saved locally',
          description: `Checkpoint #${saved.checkpoint.sequenceNumber} persisted in isolated IndexedDB.`,
          variant: 'success',
        });
        void refreshSavedSessions();
      } catch (err) {
        setSaveStatus('save_failed');
        notify({
          title: 'Save failed',
          description:
            err instanceof Error ? err.message : 'Unable to persist simulation checkpoint.',
          variant: 'error',
        });
      } finally {
        setSavingSim(false);
      }
    },
    [
      activeSession,
      apiBaseUrl,
      clockRef,
      cloudSimAvailable,
      getAccessToken,
      lastRecordId,
      lastRecordRev,
      notify,
      project?.id,
      qStore,
      refreshSavedSessions,
      scenarioStepIdx,
      selectedScenarioId,
      seqCounter,
      simScope,
      workspace?.id,
    ],
  );

  const handleExportCurrent = useCallback(async () => {
    try {
      const checkpoint = await serializeQueueSimulationState({
        qStore,
        clockIso: clockRef.now.toISOString(),
        scenarioId: selectedScenarioId,
        scenarioStepIdx,
        lastRecordId,
        lastRecordRev,
        seqCounter,
      });
      const env = await buildQueueSimulationExport({
        name: activeSession?.name ?? `Queue ${selectedScenarioId}`,
        description: activeSession?.description ?? null,
        checkpoint,
      });
      const blob = new Blob([JSON.stringify(env, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `synclab-queue-sim-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify({
        title: 'Simulation exported',
        description: 'Validated JSON bundle with SHA-256 checksum downloaded.',
        variant: 'success',
      });
    } catch {
      notify({
        title: 'Export failed',
        description: 'Unable to serialize current simulation state.',
        variant: 'error',
      });
    }
  }, [
    activeSession,
    clockRef,
    lastRecordId,
    lastRecordRev,
    notify,
    qStore,
    scenarioStepIdx,
    selectedScenarioId,
    seqCounter,
  ]);

  const handleResumeSession = useCallback(
    async (session: SimulationSessionRecord) => {
      try {
        let targetSession: SimulationSessionRecord;
        let cp: {
          stateSchemaVersion: number;
          checksum: string;
          statePayload: unknown;
        } | null;

        if (session.persistenceMode === 'cloud') {
          const loaded = await fetchCloudSessionDetail(session.id);
          targetSession = loaded.session;
          cp = loaded.latestCheckpoint;
        } else {
          const loaded = await loadLocalSimulation<QueueSimulationStatePayload>(session.id);
          if (!loaded) {
            notify({
              title: 'Session missing',
              description: 'No local session data was found in this browser.',
              variant: 'error',
            });
            return;
          }
          targetSession = loaded.session;
          cp = loaded.checkpoint;
        }

        if (!cp) {
          notify({
            title: 'Checkpoint missing',
            description: 'No restorable checkpoint found for this session.',
            variant: 'error',
          });
          return;
        }
        const valid = await validateQueueSimulationCheckpoint({
          stateSchemaVersion: cp.stateSchemaVersion,
          checksum: cp.checksum,
          statePayload: cp.statePayload,
        });
        if (!valid.ok) {
          notify({ title: valid.code, description: valid.message, variant: 'error' });
          return;
        }
        applyRestoredQueueState(valid.payload, targetSession);
        setSessionsDialogOpen(false);
        notify({
          title: 'Simulation restored',
          description: `Restored "${targetSession.name}" in paused state.`,
          variant: 'success',
        });
      } catch (err) {
        notify({
          title: 'Unable to resume simulation',
          description: err instanceof Error ? err.message : 'Checkpoint could not be loaded.',
          variant: 'error',
        });
      }
    },
    [applyRestoredQueueState, fetchCloudSessionDetail, notify],
  );

  const handleImportJson = useCallback(
    async (rawJson: string) => {
      const parsed = await parseQueueSimulationImport(rawJson);
      if (!parsed.ok) {
        notify({ title: parsed.code, description: parsed.message, variant: 'error' });
        return;
      }
      const saved = await saveLocalSimulation({
        scope: simScope,
        name: parsed.envelope.name,
        description: parsed.envelope.description,
        scenarioId: parsed.envelope.scenarioId,
        engineVersion: parsed.envelope.engineVersion,
        stateSchemaVersion: parsed.envelope.stateSchemaVersion,
        status: 'paused',
        simulationClockIso: parsed.envelope.simulationClockIso,
        checksum: parsed.envelope.checksum,
        statePayload: parsed.envelope.statePayload,
        actorId: simScope.accountId,
      });
      applyRestoredQueueState(parsed.envelope.statePayload, saved.session);
      setSessionsDialogOpen(false);
      notify({
        title: 'Simulation imported',
        description: `Verified SHA-256 and saved "${saved.session.name}" locally.`,
        variant: 'success',
      });
    },
    [applyRestoredQueueState, notify, simScope],
  );

  const executeReset = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setScenarioRunning(false);
    setScenarioStepIdx(0);
    setScenarioLastSummary(null);
    setSeqCounter(1);
    setLastRecordId(null);
    setLastRecordRev(0);
    setInspectOp(null);
    setOutboxSearch('');
    setOutboxStatusFilter('all');
    scenarioStateRef.current = {
      lastRecordId: null,
      lastRecordRev: 0,
      lastOperationId: null,
      lastClaimedOpId: null,
      lastClaimedOwner: null,
      lastFencingToken: 0,
      seqCounter: 1,
    };
    setSimInstanceKey((k) => k + 1);
    setResetConfirmOpen(false);
    notify({
      title: 'Sandbox reset',
      description: 'Isolated in-memory state cleared. Cloud project data untouched.',
      variant: 'info',
    });
  }, [notify]);

  const runScenarioStep = useCallback(async (): Promise<boolean> => {
    if (!selectedScenario || stepLockRef.current) return false;
    const step = selectedScenario.steps[scenarioStepIdx];
    if (!step) {
      setScenarioRunning(false);
      return false;
    }
    stepLockRef.current = true;
    setBusy(true);
    try {
      const summary = await step.run({
        runtime,
        state: scenarioStateRef.current,
        enqueueOperation,
        setTab: setActiveTab,
      });
      setScenarioLastSummary(`Step ${scenarioStepIdx + 1}: ${summary}`);
      const nextIdx = scenarioStepIdx + 1;
      setScenarioStepIdx(nextIdx);
      bump();
      if (nextIdx >= selectedScenario.steps.length) {
        setScenarioRunning(false);
        return false;
      }
      return true;
    } finally {
      stepLockRef.current = false;
      setBusy(false);
    }
  }, [bump, enqueueOperation, runtime, scenarioStepIdx, selectedScenario]);

  useEffect(() => {
    if (!scenarioRunning) return;
    if (!selectedScenario || scenarioStepIdx >= selectedScenario.steps.length) {
      setScenarioRunning(false);
      return;
    }
    autoTimerRef.current = window.setTimeout(() => {
      void runScenarioStep();
    }, Number(scenarioSpeedMs));
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [runScenarioStep, scenarioRunning, scenarioSpeedMs, scenarioStepIdx, selectedScenario]);

  const handleIngest = async (mode: 'valid' | 'duplicate' | 'conflict') => {
    const seq = mode === 'valid' ? String(seqCounter) : '1';
    const qty = mode === 'conflict' ? 999 : 10;
    const result = await qEngine.ingestInboxChange({
      workspaceId: SANDBOX_CONTEXT.workspaceId,
      projectId: SANDBOX_CONTEXT.projectId,
      streamId: 'main',
      change: {
        sequence: seq,
        collectionId: SANDBOX_COLLECTION_ID,
        recordId: '00000000-0000-4000-8000-000000000f01',
        operationId: '00000000-0000-4000-8000-000000000f02',
        changeType: 'create',
        recordRevision: seq,
        schemaVersion: 1,
        payload: { item: 'Demo item', qty },
        committedAt: SANDBOX_INITIAL_TIME,
      },
    });
    if (mode === 'valid' && result.status === 'received') {
      setSeqCounter((s) => s + 1);
    }
    bump();
    notify({
      title: `Inbox: ${result.status}`,
      description:
        result.status === 'quarantined' ? result.error.message : `stream main seq ${seq}`,
      variant: result.status === 'quarantined' ? 'warning' : 'info',
    });
  };

  // Cloud derived state
  const isCloudLive = liveOpsQuery.data?.storageStatus === 'live';
  const isCloudUnconfigured = liveOpsQuery.data?.storageStatus === 'not_enabled_live';
  const cloudOperations = useMemo(
    () => (isCloudLive ? (liveOpsQuery.data?.operations ?? []) : []),
    [isCloudLive, liveOpsQuery.data?.operations],
  );
  const cloudCounts: CloudOperationCounts | null = useMemo(() => {
    if (!isCloudLive) return null;
    if (liveOpsQuery.data?.counts) return liveOpsQuery.data.counts;
    let pending = 0;
    let applied = 0;
    let conflicted = 0;
    let rejected = 0;
    for (const op of cloudOperations) {
      if (op.status === 'pending') pending += 1;
      else if (op.status === 'applied') applied += 1;
      else if (op.status === 'conflicted') conflicted += 1;
      else if (op.status === 'rejected') rejected += 1;
    }
    return { total: cloudOperations.length, pending, applied, conflicted, rejected };
  }, [cloudOperations, isCloudLive, liveOpsQuery.data?.counts]);

  const recoveryCount = cloudCounts ? cloudCounts.conflicted + cloudCounts.rejected : 0;

  const localCounts = localDb.tableCounts;
  const localOutboxCount = localDb.status === 'ready' ? (localCounts?.['local_outbox'] ?? 0) : null;
  const localInboxCount = localDb.status === 'ready' ? (localCounts?.['local_inbox'] ?? 0) : null;

  const cloudBadge = (() => {
    if (!isAuth) return { tone: 'neutral' as const, label: 'Guest mode' };
    if (liveOpsQuery.isLoading) return { tone: 'outline' as const, label: 'Checking cloud…' };
    if (liveOpsQuery.isError) return { tone: 'danger' as const, label: 'Cloud error' };
    if (isCloudUnconfigured) return { tone: 'neutral' as const, label: 'Cloud unconfigured' };
    if (isCloudLive) return { tone: 'success' as const, label: 'Cloud live' };
    return { tone: 'outline' as const, label: 'Cloud idle' };
  })();

  const localBadge = (() => {
    switch (localDb.status) {
      case 'ready':
        return {
          tone: 'success' as const,
          label: localDb.persistenceMode === 'opfs' ? 'OPFS active' : 'Local DB active',
        };
      case 'initializing':
        return { tone: 'outline' as const, label: 'Opening DB…' };
      case 'locked':
        return { tone: 'warning' as const, label: 'DB locked' };
      case 'unsupported':
        return { tone: 'neutral' as const, label: 'OPFS unsupported' };
      case 'failed':
        return { tone: 'danger' as const, label: 'DB error' };
      default:
        return { tone: 'outline' as const, label: 'DB idle' };
    }
  })();

  const handleRefreshLive = () => {
    if (isAuth) {
      void liveOpsQuery.refetch();
      void devicesQuery.refetch();
    }
    if (localDb.status === 'ready') {
      void localDb.refreshDiagnostics();
    } else if (
      localDb.status === 'idle' ||
      localDb.status === 'failed' ||
      localDb.status === 'locked'
    ) {
      void localDb.openDatabase(false);
    }
  };

  const links = useMemo(() => {
    if (activeWsSlug && activeProjectSlug) {
      const base = `/w/${activeWsSlug}/p/${activeProjectSlug}`;
      return {
        localStorage: `${base}/storage`,
        dataFoundation: `${base}/data`,
        sync: `${base}/sync`,
        devices: `${base}/devices`,
        conflicts: `${base}/conflicts`,
        operations: `/operations?ws=${encodeURIComponent(activeWsSlug)}&project=${encodeURIComponent(activeProjectSlug)}`,
        mutations: `/mutations?ws=${encodeURIComponent(activeWsSlug)}&project=${encodeURIComponent(activeProjectSlug)}`,
      };
    }
    return {
      localStorage: '/storage',
      dataFoundation: '/datasets',
      sync: '/sync',
      devices: '/devices',
      conflicts: '/conflicts',
      operations: '/operations',
      mutations: '/mutations',
    };
  }, [activeProjectSlug, activeWsSlug]);

  const modePopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={
            activeMode === 'sandbox' ? 'Sandbox mode information' : 'Project mode information'
          }
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full p-0 sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5"
        >
          <Icon
            name={activeMode === 'sandbox' ? 'testTube' : 'shield'}
            size={15}
            className="text-[var(--foreground-muted)]"
          />
          <span className="hidden text-xs font-medium whitespace-nowrap sm:inline">
            {activeMode === 'sandbox' ? 'Sandbox' : 'Live project'}
          </span>
          <Icon
            name="info"
            size={13}
            className="hidden text-[var(--foreground-subtle)] sm:inline"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2.5 p-3.5 text-xs">
        <div className="flex items-center gap-2">
          <Badge tone={activeMode === 'sandbox' ? 'info' : 'success'} size="compact">
            {activeMode === 'sandbox' ? 'Sandbox mode' : 'Project mode'}
          </Badge>
          <Badge tone="outline" size="compact">
            {activeMode === 'sandbox' ? 'In-memory' : cloudBadge.label}
          </Badge>
        </div>
        {activeMode === 'sandbox' ? (
          <p className="leading-relaxed text-[var(--foreground-muted)]">
            Runs the real <span className="font-mono">@synclab/core PersistentQueueEngine</span>{' '}
            in an isolated browser store. No cloud data is modified and resets clear memory only.
          </p>
        ) : (
          <p className="leading-relaxed text-[var(--foreground-muted)]">
            Reads authoritative <span className="font-mono">public.sync_operations</span> rows and
            browser OPFS SQLite table counts for the selected project. Browser worker leases and
            queue writes are not fabricated (QUE-001, QUE-028).
          </p>
        )}
      </PopoverContent>
    </Popover>
  );

  const scenarioCompleted =
    selectedScenario !== undefined && scenarioStepIdx >= selectedScenario.steps.length;
  const scenarioRunStatus: ScenarioRunStatus = scenarioRunning
    ? 'running'
    : scenarioCompleted
      ? 'completed'
      : scenarioStepIdx > 0
        ? 'paused'
        : 'idle';

  const modeToolbar = (
    <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
        <SegmentedControl<QueueViewMode>
          aria-label="Queue mode"
          value={activeMode}
          onValueChange={handleModeChange}
          options={MODE_OPTIONS}
        />
        {activeMode === 'sandbox' ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--foreground-muted)]">
            <span className="truncate font-medium text-[var(--foreground)]">
              {selectedScenario?.label ?? 'Sandbox'}
            </span>
            <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
              Step {Math.min(scenarioStepIdx, selectedScenario?.steps.length ?? 0)}/
              {selectedScenario?.steps.length ?? 0} · {formatClockTime(clockRef.now)}
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge tone={cloudBadge.tone} size="compact" className="whitespace-nowrap">
              {cloudBadge.label}
            </Badge>
            <Badge tone={localBadge.tone} size="compact" className="whitespace-nowrap">
              {localBadge.label}
            </Badge>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2">
        {activeMode === 'sandbox' ? (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setControlsSheetOpen(true)}
              className="whitespace-nowrap"
            >
              <Icon name="settings" size={14} />
              Controls
            </Button>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                if (scenarioRunning) {
                  setScenarioRunning(false);
                } else {
                  if (scenarioCompleted) {
                    setScenarioStepIdx(0);
                    setScenarioLastSummary(null);
                  }
                  setScenarioRunning(true);
                }
              }}
              className="whitespace-nowrap"
            >
              <Icon name={scenarioRunning ? 'pause' : 'play'} size={14} />
              {scenarioRunning ? 'Pause' : scenarioCompleted ? 'Replay' : 'Run scenario'}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="outline"
            loading={liveOpsQuery.isFetching || localDb.status === 'initializing'}
            loadingText="Refreshing…"
            onClick={handleRefreshLive}
            className="whitespace-nowrap"
          >
            <Icon name="refresh" size={14} />
            Refresh
          </Button>
        )}
      </div>
    </Card>
  );

  const inspectOpEnvelopeJson = useMemo(() => {
    if (!inspectOp) return '';
    try {
      return JSON.stringify(JSON.parse(inspectOp.canonicalEnvelope), null, 2);
    } catch {
      return inspectOp.canonicalEnvelope;
    }
  }, [inspectOp]);

  const projectModeBody = replica.lab ? (
    <div className="w-full min-w-0 space-y-4">
      {replica.picker}
      {replica.panel}
    </div>
  ) : (
    <div className="w-full min-w-0 space-y-4">
      {replica.hasDevices && replica.picker}
      {modeToolbar}

      <ProjectQueueMetricGrid
        counts={cloudCounts}
        cloudStatusLabelText={cloudBadge.label}
        localOutboxCount={localOutboxCount}
        localInboxCount={localInboxCount}
        localStatusLabelText={localBadge.label}
      />

      <ProjectQueueCapacityCard
        cloudCount={cloudCounts ? cloudCounts.total : null}
        localOutboxCount={localOutboxCount}
        localInboxCount={localInboxCount}
        deviceCount={projectDevices.length}
        schemaVersion={localDb.schema?.schemaVersion ?? null}
        onOpenLocalStorage={() => void navigate(links.localStorage)}
      />

      <Tabs value={projectTab} onValueChange={setProjectTab} className="min-w-0 w-full space-y-4">
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="overview" className="whitespace-nowrap">
                Overview
              </TabsTrigger>
              <TabsTrigger value="outbox" className="whitespace-nowrap">
                Outbox ({cloudCounts ? cloudCounts.total : 0})
              </TabsTrigger>
              <TabsTrigger value="inbox" className="whitespace-nowrap">
                Inbox ({localInboxCount ?? 0})
              </TabsTrigger>
              <TabsTrigger value="recovery" className="whitespace-nowrap">
                Recovery ({recoveryCount})
              </TabsTrigger>
              <TabsTrigger value="diagnostics" className="whitespace-nowrap">
                Diagnostics
              </TabsTrigger>
            </TabsList>
          </div>
          {modePopover}
        </div>

        <TabsContent value="overview" className="space-y-4">
          <ProjectQueueOperationsPanel
            isAuthenticated={isAuth}
            isLoading={liveOpsQuery.isLoading}
            isError={liveOpsQuery.isError}
            error={liveOpsQuery.error}
            isCloudUnconfigured={isCloudUnconfigured}
            operations={cloudOperations}
            devices={projectDevices}
            selectedDeviceId={projectDeviceFilter}
            onDeviceFilterChange={setProjectDeviceFilter}
            onRetry={() => void liveOpsQuery.refetch()}
            onNavigate={(path) => void navigate(path)}
            links={links}
          />
          <ProjectQueueInboxPanel
            localDb={localDb}
            localBadge={localBadge}
            onOpenLocalStorage={() => void navigate(links.localStorage)}
          />
        </TabsContent>

        <TabsContent value="outbox" className="space-y-4">
          <ProjectQueueOperationsPanel
            isAuthenticated={isAuth}
            isLoading={liveOpsQuery.isLoading}
            isError={liveOpsQuery.isError}
            error={liveOpsQuery.error}
            isCloudUnconfigured={isCloudUnconfigured}
            operations={cloudOperations}
            devices={projectDevices}
            selectedDeviceId={projectDeviceFilter}
            onDeviceFilterChange={setProjectDeviceFilter}
            onRetry={() => void liveOpsQuery.refetch()}
            onNavigate={(path) => void navigate(path)}
            links={links}
          />
        </TabsContent>

        <TabsContent value="inbox" className="space-y-4">
          <ProjectQueueInboxPanel
            localDb={localDb}
            localBadge={localBadge}
            onOpenLocalStorage={() => void navigate(links.localStorage)}
          />
        </TabsContent>

        <TabsContent value="recovery" className="space-y-4">
          <ProjectQueueOperationsPanel
            isAuthenticated={isAuth}
            isLoading={liveOpsQuery.isLoading}
            isError={liveOpsQuery.isError}
            error={liveOpsQuery.error}
            isCloudUnconfigured={isCloudUnconfigured}
            operations={cloudOperations}
            devices={projectDevices}
            selectedDeviceId={projectDeviceFilter}
            onDeviceFilterChange={setProjectDeviceFilter}
            onRetry={() => void liveOpsQuery.refetch()}
            onNavigate={(path) => void navigate(path)}
            links={links}
            filterMode="recovery"
          />
        </TabsContent>

        <TabsContent value="diagnostics" className="space-y-4">
          <ProjectQueueDiagnosticsPanel
            cloudBadge={cloudBadge}
            localBadge={localBadge}
            storageStatus={liveOpsQuery.data?.storageStatus}
            schemaVersion={localDb.schema?.schemaVersion ?? null}
            deviceCount={projectDevices.length}
            persistenceMode={localDb.persistenceMode ?? null}
            links={links}
            onNavigate={(path) => void navigate(path)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );

  const renderSandboxOpActions = (op: QueueOperationRecord) => (
    <>
      {op.status === 'claimed' && op.claimOwner ? (
        <Button
          size="compact"
          variant="outline"
          className="shrink-0 whitespace-nowrap"
          onClick={() => {
            qEngine.transitionOperation({
              operationId: op.operationId,
              toStatus: 'in_flight',
              actor: op.claimOwner ?? 'worker',
              leaseOwnerId: op.claimOwner ?? 'worker',
              fencingToken: op.fencingToken,
            });
            bump();
          }}
        >
          Dispatch
        </Button>
      ) : null}
      {op.status === 'in_flight' && op.claimOwner ? (
        <>
          <Button
            size="compact"
            variant="outline"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              const receiptId = `rcpt_${generateOperationId().slice(0, 8)}`;
              qEngine.transitionOperation({
                operationId: op.operationId,
                toStatus: 'acknowledged',
                actor: 'sim-server',
                leaseOwnerId: op.claimOwner ?? 'worker',
                fencingToken: op.fencingToken,
                authoritativeEvidence: {
                  receiptId,
                  serverSequence: String(op.localSequence + 100),
                },
              });
              bump();
            }}
          >
            Confirm receipt
          </Button>
          <Button
            size="compact"
            variant="ghost"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              qEngine.transitionOperation({
                operationId: op.operationId,
                toStatus: 'retry_waiting',
                actor: 'sim-transport',
                leaseOwnerId: op.claimOwner ?? 'worker',
                fencingToken: op.fencingToken,
                nextEligibleAt: new Date(clockRef.now.getTime() + CLOCK_STEP_MS).toISOString(),
                errorCode: 'SIMULATED_NETWORK_TIMEOUT',
                errorCategory: 'transport',
              });
              bump();
            }}
          >
            Retry
          </Button>
        </>
      ) : null}
      {op.status === 'outcome_unknown' ? (
        <Button
          size="compact"
          variant="outline"
          className="shrink-0 whitespace-nowrap"
          onClick={() => {
            const receiptId = `rcpt_${generateOperationId().slice(0, 8)}`;
            qEngine.transitionOperation({
              operationId: op.operationId,
              toStatus: 'acknowledged',
              actor: 'receipt-reconciler',
              authoritativeEvidence: {
                receiptId,
                serverSequence: String(op.localSequence + 100),
              },
              reason: 'Simulated receipt verified applied outcome',
            });
            bump();
          }}
        >
          Reconcile
        </Button>
      ) : null}
      {op.status === 'pending' || op.status === 'outcome_unknown' ? (
        <Button
          size="compact"
          variant="ghost"
          className="shrink-0 whitespace-nowrap"
          onClick={() => {
            qEngine.transitionOperation({
              operationId: op.operationId,
              toStatus: 'dead_letter',
              actor: 'sandbox-operator',
              errorCode: 'SIMULATED_EXHAUSTION',
              errorCategory: 'operator',
            });
            bump();
          }}
        >
          Dead-letter
        </Button>
      ) : null}
      <Button
        size="compact"
        variant="secondary"
        className="shrink-0 whitespace-nowrap"
        onClick={() => setInspectOp(op)}
      >
        Inspect
      </Button>
    </>
  );

  const sandboxBody = (
    <div className="min-w-0 space-y-4">
      {modeToolbar}

      {/* 4 balanced clickable metric cards */}
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setOutboxStatusFilter('pending');
            setActiveTab('outbox');
          }}
          className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-4"
        >
          <span className="truncate text-xs text-[var(--foreground-muted)]">Pending</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {snapshot.countsByStatus.pending}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Next batch: {previewBatch.operations.length} op(s)
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leases')}
          className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-4"
        >
          <span className="truncate text-xs text-[var(--foreground-muted)]">Processing</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {snapshot.countsByStatus.claimed + snapshot.countsByStatus.in_flight}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Active leases: {snapshot.activeLeaseCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOutboxStatusFilter('outcome_unknown');
            setActiveTab('outbox');
          }}
          className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-4"
        >
          <span className="truncate text-xs text-[var(--foreground-muted)]">Unknown outcomes</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {snapshot.outcomeUnknownCount}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Receipt check required
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dead-letters')}
          className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-4"
        >
          <span className="truncate text-xs text-[var(--foreground-muted)]">Dead letters</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {snapshot.deadLetterCount}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Acknowledged: {snapshot.countsByStatus.acknowledged}
          </span>
        </button>
      </div>

      <SandboxCapacityCard capacity={snapshot.capacity} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 w-full space-y-4">
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="overview" className="whitespace-nowrap">
                Overview
              </TabsTrigger>
              <TabsTrigger value="outbox" className="whitespace-nowrap">
                Outbox ({operations.length})
              </TabsTrigger>
              <TabsTrigger value="inbox" className="whitespace-nowrap">
                Inbox ({inboxEntries.length})
              </TabsTrigger>
              <TabsTrigger value="dependencies" className="whitespace-nowrap">
                Dependencies
              </TabsTrigger>
              <TabsTrigger value="dead-letters" className="whitespace-nowrap">
                Dead Letters ({deadLetters.length})
              </TabsTrigger>
              <TabsTrigger value="leases" className="whitespace-nowrap">
                Leases ({leases.length})
              </TabsTrigger>
              <TabsTrigger value="diagnostics" className="whitespace-nowrap">
                Diagnostics
              </TabsTrigger>
            </TabsList>
          </div>
          {modePopover}
        </div>

        <TabsContent value="overview" className="space-y-4">
          <LifecycleInspector
            countsByStatus={snapshot.countsByStatus}
            selectedStatus={outboxStatusFilter}
            onSelectStatus={(status) => {
              setOutboxStatusFilter(status);
              setActiveTab('outbox');
            }}
          />

          <EventTimeline
            events={events}
            invariantStatus={consistency.ok ? 'passed' : 'failed'}
            onViewDiagnostics={() => setActiveTab('diagnostics')}
            onInspectOperation={(opId) => {
              const found = operationsById.get(opId);
              if (found) setInspectOp(found);
            }}
          />
        </TabsContent>

        <TabsContent value="outbox" className="space-y-3">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <SearchInput
                value={outboxSearch}
                onChange={(e) => setOutboxSearch(e.target.value)}
                onClear={() => setOutboxSearch('')}
                placeholder="Search operation ID, record, or sequence…"
                aria-label="Search outbox operations"
              />
            </div>
            <div className="w-full shrink-0 sm:w-44">
              <Select
                aria-label="Filter outbox by status"
                value={outboxStatusFilter}
                onValueChange={(v) => setOutboxStatusFilter(v as 'all' | OutboxStatus)}
                options={OUTBOX_STATUS_FILTER_OPTIONS}
              />
            </div>
          </div>

          {filteredOperations.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-col items-center gap-3">
                <EmptyState
                  icon="queue"
                  title={operations.length === 0 ? 'Outbox is empty' : 'No matching operations'}
                  description={
                    operations.length === 0
                      ? 'Add an operation or run a scenario to inspect state transitions.'
                      : 'Adjust your search or status filter.'
                  }
                />
                {operations.length === 0 ? (
                  <Button size="sm" onClick={() => setAddDialogOpen(true)}>
                    Add operation
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setOutboxSearch('');
                      setOutboxStatusFilter('all');
                    }}
                  >
                    Clear filters
                  </Button>
                )}
              </div>
            </Card>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="grid gap-2.5 sm:hidden">
                {filteredOperations.map((op) => (
                  <Card
                    key={op.operationId}
                    className="min-w-0 space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                          {truncateId(op.operationId)}
                        </p>
                        <p className="text-xs text-[var(--foreground-muted)]">
                          {op.operationType} · seq #{op.localSequence} · p{op.priority}
                        </p>
                      </div>
                      <Badge
                        tone={statusTone(op.status)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {OUTBOX_STATE_META[op.status].label}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)]/60 pt-2 text-xs">
                      <div>
                        <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Attempts</p>
                        <p className="font-mono text-[var(--foreground)] tabular-nums">
                          {op.dispatchAttemptCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Token</p>
                        <p className="font-mono text-[var(--foreground)] tabular-nums">
                          {op.fencingToken > 0 ? `#${op.fencingToken}` : '—'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border)]/60 pt-2.5">
                      {renderSandboxOpActions(op)}
                    </div>
                  </Card>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Simulated outbox (${filteredOperations.length} of ${operations.length})`}
                  description="Durable envelope remains immutable across retries, leases, and dead-letter recovery."
                >
                  <Table className="min-w-[44rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Priority</TableHead>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Type</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap">Attempts</TableHead>
                        <TableHead className="whitespace-nowrap">Token</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredOperations.map((op) => (
                        <TableRow key={op.operationId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.localSequence}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.priority}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.operationId.slice(0, 8)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.operationType}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              tone={statusTone(op.status)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {OUTBOX_STATE_META[op.status].label}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.dispatchAttemptCount}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.fencingToken > 0 ? `#${op.fencingToken}` : '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <div className="inline-flex shrink-0 flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                              {renderSandboxOpActions(op)}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="inbox" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void handleIngest('valid')}>
              Ingest seq #{seqCounter}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void handleIngest('duplicate')}>
              Send duplicate seq #1
            </Button>
            <Button size="sm" variant="outline" onClick={() => void handleIngest('conflict')}>
              Send conflicting seq #1
            </Button>
          </div>

          {inboxEntries.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <EmptyState
                icon="database"
                title="No incoming changes staged"
                description="Ingest a sequence above to verify BigInt deduplication and incompatible duplicate quarantine."
              />
            </Card>
          ) : (
            <>
              <div className="grid gap-2.5 sm:hidden">
                {inboxEntries.map((entry) => (
                  <Card
                    key={entry.id}
                    className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                        {entry.streamId} · seq {entry.changeSequence}
                      </p>
                      <Badge
                        size="compact"
                        tone={
                          entry.status === 'applied'
                            ? 'success'
                            : entry.status === 'quarantined'
                              ? 'danger'
                              : 'info'
                        }
                        className="shrink-0 whitespace-nowrap"
                      >
                        {entry.status}
                      </Badge>
                    </div>
                    {entry.errorCode ? (
                      <p className="font-mono text-xs text-[var(--danger)]">{entry.errorCode}</p>
                    ) : null}
                    {entry.status === 'received' ? (
                      <div className="flex justify-end pt-1">
                        <Button
                          size="compact"
                          variant="outline"
                          onClick={() => {
                            qEngine.transitionInboxEntry(entry.id, 'validated');
                            qEngine.transitionInboxEntry(entry.id, 'ready');
                            qEngine.transitionInboxEntry(entry.id, 'applied');
                            bump();
                          }}
                        >
                          Mark applied
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                ))}
              </div>

              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Simulated inbox (${inboxEntries.length})`}
                  description="Verifies BigInt sequence deduplication and incompatible duplicate quarantine."
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Stream</TableHead>
                        <TableHead className="whitespace-nowrap">Sequence</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap">Error</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {inboxEntries.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {entry.streamId}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {entry.changeSequence}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              size="compact"
                              tone={
                                entry.status === 'applied'
                                  ? 'success'
                                  : entry.status === 'quarantined'
                                    ? 'danger'
                                    : 'info'
                              }
                            >
                              {entry.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {entry.errorCode ?? '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            {entry.status === 'received' ? (
                              <Button
                                size="compact"
                                variant="outline"
                                className="shrink-0 whitespace-nowrap"
                                onClick={() => {
                                  qEngine.transitionInboxEntry(entry.id, 'validated');
                                  qEngine.transitionInboxEntry(entry.id, 'ready');
                                  qEngine.transitionInboxEntry(entry.id, 'applied');
                                  bump();
                                }}
                              >
                                Mark applied
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="dependencies">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Dependency execution order
              </h2>
              <Badge
                tone={previewBatch.hasCycle ? 'danger' : 'success'}
                size="compact"
                className="shrink-0 whitespace-nowrap"
              >
                {previewBatch.hasCycle ? 'Cycle detected' : 'Acyclic DAG'}
              </Badge>
            </div>
            {previewBatch.hasCycle ? (
              <Alert
                tone="danger"
                title="Dependency cycle detected"
                description={`Blocked operation IDs: ${previewBatch.cycleBlockedIds.join(', ')}`}
              />
            ) : null}
            {operations.length === 0 ? (
              <EmptyState
                icon="hierarchy"
                title="No dependencies queued"
                description="Run the Chained operations scenario or add a dependent update to inspect execution order."
                className="py-6"
              />
            ) : (
              <ol className="space-y-2 text-xs">
                {operations.map((op) => {
                  const dep = explainDependency(op, operationsById);
                  return (
                    <li
                      key={op.operationId}
                      className="flex flex-col gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-wrap items-center gap-2 font-mono">
                        <span className="font-semibold text-[var(--foreground)]">
                          #{op.localSequence} · {op.operationId.slice(0, 8)}
                        </span>
                        <Badge
                          tone={statusTone(op.status)}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {OUTBOX_STATE_META[op.status].label}
                        </Badge>
                        <span className="text-[var(--foreground-muted)]">
                          {op.operationType} · p{op.priority}
                        </span>
                      </div>
                      <span
                        className={
                          dep.blocked
                            ? 'text-[0.6875rem] text-[var(--warning-foreground)]'
                            : 'text-[0.6875rem] text-[var(--foreground-muted)]'
                        }
                      >
                        {dep.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="dead-letters">
          {deadLetters.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <EmptyState
                icon="alert"
                title="Dead-letter queue is empty"
                description="Failed operations preserved with immutable operationId and SHA-256 fingerprint appear here."
              />
            </Card>
          ) : (
            <>
              <div className="grid gap-2.5 sm:hidden">
                {deadLetters.map((op) => (
                  <Card
                    key={op.operationId}
                    className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                        {truncateId(op.operationId)}
                      </p>
                      <Badge tone="danger" size="compact" className="shrink-0 whitespace-nowrap">
                        Dead letter
                      </Badge>
                    </div>
                    <p className="font-mono text-xs text-[var(--foreground-muted)]">
                      {op.lastErrorCode ?? '—'} · {op.dispatchAttemptCount} attempts
                    </p>
                    <div className="flex justify-end pt-1">
                      <Button
                        size="compact"
                        variant="outline"
                        onClick={() => {
                          qEngine.reprocessDeadLetter(op.operationId, 'sandbox-operator');
                          bump();
                          notify({
                            title: 'Reprocessed to pending',
                            description: 'Immutable operationId preserved.',
                            variant: 'success',
                          });
                        }}
                      >
                        Reprocess
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Dead-letter queue (${deadLetters.length})`}
                  description="Failed operations preserved with immutable operationId and SHA-256 fingerprint."
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Error code</TableHead>
                        <TableHead className="whitespace-nowrap">Attempts</TableHead>
                        <TableHead className="whitespace-nowrap">Fingerprint</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Recovery</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {deadLetters.map((op) => (
                        <TableRow key={op.operationId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.operationId.slice(0, 8)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.lastErrorCode ?? '—'}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {op.dispatchAttemptCount}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.fingerprint.slice(0, 12)}…
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Button
                              size="compact"
                              variant="outline"
                              className="shrink-0 whitespace-nowrap"
                              onClick={() => {
                                qEngine.reprocessDeadLetter(op.operationId, 'sandbox-operator');
                                bump();
                                notify({
                                  title: 'Reprocessed to pending',
                                  description: 'Immutable operationId preserved.',
                                  variant: 'success',
                                });
                              }}
                            >
                              Reprocess
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="leases">
          {leases.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <EmptyState
                icon="lock"
                title="No leases issued"
                description="Process a batch inside Sandbox Controls to inspect monotonic fencing tokens."
              />
            </Card>
          ) : (
            <>
              <div className="grid gap-2.5 sm:hidden">
                {leases.map((lease) => {
                  const expired = lease.status === 'active' && Date.parse(lease.expiresAt) <= nowMs;
                  return (
                    <Card
                      key={lease.leaseId}
                      className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                          Token #{lease.fencingToken} · {lease.ownerId}
                        </p>
                        <Badge
                          size="compact"
                          tone={lease.status === 'active' ? (expired ? 'warning' : 'info') : 'outline'}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {expired ? 'expired' : lease.status}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                        {lease.operationIds.length} op(s) ·{' '}
                        {lease.status === 'active'
                          ? formatLeaseRemaining(lease.expiresAt, nowMs)
                          : 'Released'}
                      </p>
                    </Card>
                  );
                })}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Fencing leases (${leases.length})`}
                  description="Monotonic fencing tokens prevent stale workers from overwriting newer claims."
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Fencing Token</TableHead>
                        <TableHead className="whitespace-nowrap">Owner</TableHead>
                        <TableHead className="whitespace-nowrap">Ops</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap">Simulated TTL</TableHead>
                        <TableHead className="whitespace-nowrap">Expires</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {leases.map((lease) => (
                        <TableRow key={lease.leaseId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            #{lease.fencingToken}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {lease.ownerId}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {lease.operationIds.length}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              size="compact"
                              tone={
                                lease.status === 'active'
                                  ? Date.parse(lease.expiresAt) <= nowMs
                                    ? 'warning'
                                    : 'info'
                                  : 'outline'
                              }
                            >
                              {lease.status === 'active' && Date.parse(lease.expiresAt) <= nowMs
                                ? 'expired'
                                : lease.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {lease.status === 'active'
                              ? formatLeaseRemaining(lease.expiresAt, nowMs)
                              : '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Timestamp value={lease.expiresAt} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="diagnostics" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Runtime configuration
                </h2>
                <Badge tone="info" size="compact">
                  Isolated sandbox
                </Badge>
              </div>
              <KeyValueList
                items={[
                  { label: 'Engine', value: 'PersistentQueueEngine', mono: true },
                  { label: 'Storage adapter', value: 'MemoryQueueStore (in-memory)', mono: true },
                  { label: 'Scheduler', value: 'buildDeterministicBatch (Kahn DAG)', mono: true },
                  { label: 'Simulation clock', value: clockRef.now.toISOString(), mono: true },
                  {
                    label: 'Capacity cap',
                    value: `${SANDBOX_CAPACITY_POLICY.maxPendingOperations} ops / ${formatReadableBytes(SANDBOX_CAPACITY_POLICY.maxPendingBytes)}`,
                    mono: true,
                  },
                  {
                    label: 'Lease TTL default',
                    value: `${DEFAULT_LEASE_TTL_MS / 1000}s (simulated)`,
                    mono: true,
                  },
                ]}
              />
            </Card>

            <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Read-only consistency audit
                </h2>
                <Badge size="compact" tone={consistency.ok ? 'success' : 'danger'}>
                  {consistency.ok ? 'Consistent' : 'Integrity errors found'}
                </Badge>
              </div>
              {consistency.issues.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Zero consistency issues across {consistency.operationCount} outbox operation(s),{' '}
                  {consistency.activeLeaseCount} active lease(s), and {consistency.inboxCount} inbox
                  entry/entries.
                </p>
              ) : (
                <ul className="space-y-1 font-mono text-xs text-[var(--foreground-muted)]">
                  {consistency.issues.map((issue, idx) => (
                    <li key={`${issue.code}-${idx}`}>
                      [{issue.severity}] {issue.code}: {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <EventTimeline
            events={events}
            invariantStatus={consistency.ok ? 'passed' : 'failed'}
            onViewDiagnostics={() => setActiveTab('diagnostics')}
            onInspectOperation={(opId) => {
              const found = operationsById.get(opId);
              if (found) setInspectOp(found);
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );

  // Shared overlays (Sandbox controls Sheet + Envelope Sheet + Dialogs)
  const sharedOverlays = (
    <>
      <Sheet open={controlsSheetOpen} onOpenChange={setControlsSheetOpen}>
        <SheetContent
          side="right"
          title="Sandbox controls"
          description="Configure scenarios, playback speed, manual queue operations, and virtual clock."
          className="w-full max-w-2xl"
        >
          <SimulatorControlPanel
            scenarioOptions={SCENARIO_OPTIONS}
            selectedScenarioId={selectedScenarioId}
            selectedScenarioSummary={selectedScenario?.summary ?? ''}
            onScenarioChange={(nextId) => {
              setScenarioRunning(false);
              setSelectedScenarioId(nextId);
              setScenarioStepIdx(0);
              setScenarioLastSummary(null);
              const target = SIMULATION_SCENARIOS.find((s) => s.id === nextId)?.targetTab;
              if (target) setActiveTab(target);
            }}
            runStatus={scenarioRunStatus}
            stepIndex={scenarioStepIdx}
            totalSteps={selectedScenario?.steps.length ?? 0}
            lastStepSummary={scenarioLastSummary}
            speedMs={scenarioSpeedMs}
            onSpeedChange={setScenarioSpeedMs}
            busy={busy}
            onRunOrResume={() => {
              if (scenarioCompleted) {
                setScenarioStepIdx(0);
                setScenarioLastSummary(null);
              }
              setScenarioRunning(true);
            }}
            onPause={() => setScenarioRunning(false)}
            onStep={() => void runScenarioStep()}
            onReset={() => {
              if (hasProgress) setResetConfirmOpen(true);
              else executeReset();
            }}
            clockDisplay={formatClockTime(clockRef.now)}
            clockIso={clockRef.now.toISOString()}
            hasRootRecord={lastRecordId !== null}
            eligibleBatchCount={previewBatch.operations.length}
            expiredLeaseCount={expiredLeaseCount}
            onAddOperation={() => void enqueueMutation(false)}
            onAddDependentOperation={() => void enqueueMutation(true)}
            onOpenCustomOperation={() => setAddDialogOpen(true)}
            onProcessNextBatch={handleClaim}
            onAdvanceClockMs={handleAdvanceClockMs}
            onRecoverExpiredClaims={handleRecoverExpired}
            onOpenEngineInfo={() => setSimInfoOpen(true)}
            onInspectDiagnostics={() => {
              setActiveTab('diagnostics');
              setControlsSheetOpen(false);
            }}
            onCopyState={handleCopySimState}
            saveStatus={saveStatus}
            activeSessionName={activeSession?.name ?? null}
            onSaveSession={() => setSaveDialogOpen(true)}
            onOpenSavedSessions={() => {
              setSessionsDialogOpen(true);
              void refreshSavedSessions();
            }}
            onExportCurrent={() => void handleExportCurrent()}
          />
        </SheetContent>
      </Sheet>

      <Sheet open={inspectOp !== null} onOpenChange={(open) => !open && setInspectOp(null)}>
        <SheetContent
          side="right"
          title="Immutable Outbox Envelope"
          description="Read-only operation envelope separated from mutable delivery metadata (QUE-003)."
          className="w-full max-w-2xl"
        >
          {inspectOp ? (
            <Tabs defaultValue="envelope" className="min-w-0 space-y-3.5">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="envelope" className="px-2 text-xs whitespace-nowrap sm:px-3">
                  Envelope
                </TabsTrigger>
                <TabsTrigger value="details" className="px-2 text-xs whitespace-nowrap sm:px-3">
                  Metadata
                </TabsTrigger>
                <TabsTrigger value="timeline" className="px-2 text-xs whitespace-nowrap sm:px-3">
                  Timeline ({inspectOpEvents.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="envelope" className="min-w-0 space-y-3">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <CopyableValue
                    value={inspectOp.fingerprint}
                    displayValue={`SHA-256: ${truncateId(inspectOp.fingerprint)}`}
                    label="Copy SHA-256 fingerprint"
                  />
                  <Badge
                    tone={statusTone(inspectOp.status)}
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {OUTBOX_STATE_META[inspectOp.status].label}
                  </Badge>
                </div>
                <CodeBlock
                  title="Canonical envelope"
                  language="json"
                  code={inspectOpEnvelopeJson}
                  allowCopy
                  allowWrapToggle
                  allowDownload
                  filename={`envelope-${inspectOp.operationId.slice(0, 8)}.json`}
                />
              </TabsContent>

              <TabsContent value="details" className="min-w-0">
                <KeyValueList
                  items={[
                    {
                      label: 'Operation ID',
                      value: (
                        <CopyableValue
                          value={inspectOp.operationId}
                          displayValue={truncateId(inspectOp.operationId)}
                          label="Copy operation ID"
                        />
                      ),
                    },
                    {
                      label: 'Record ID',
                      value: (
                        <CopyableValue
                          value={inspectOp.recordId}
                          displayValue={truncateId(inspectOp.recordId)}
                          label="Copy record ID"
                        />
                      ),
                    },
                    {
                      label: 'Status',
                      value: (
                        <Badge tone={statusTone(inspectOp.status)} size="compact">
                          {OUTBOX_STATE_META[inspectOp.status].label}
                        </Badge>
                      ),
                    },
                    { label: 'Sequence', value: `#${inspectOp.localSequence}`, mono: true },
                    {
                      label: 'Fencing token',
                      value: inspectOp.fencingToken > 0 ? `#${inspectOp.fencingToken}` : '—',
                      mono: true,
                    },
                    { label: 'Attempts', value: String(inspectOp.dispatchAttemptCount), mono: true },
                    { label: 'Error code', value: inspectOp.lastErrorCode ?? 'None', mono: true },
                  ]}
                />
              </TabsContent>

              <TabsContent value="timeline" className="min-w-0">
                {inspectOpEvents.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--foreground-muted)]">
                    No transitions recorded for this operation.
                  </p>
                ) : (
                  <ol className="relative space-y-3 pl-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-[0.3125rem] before:w-px before:bg-[var(--border)]">
                    {inspectOpEvents.map((evt) => (
                      <li key={evt.id} className="relative space-y-0.5 text-xs">
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 -left-4 size-2.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-medium text-[var(--foreground)]">
                            {evt.fromStatus ?? 'init'} → {evt.toStatus}
                          </span>
                          <Timestamp
                            value={evt.createdAt}
                            className="text-[0.6875rem] text-[var(--foreground-subtle)]"
                          />
                        </div>
                        <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                          {evt.actor}
                          {evt.reason ? ` · ${evt.reason}` : ''}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </TabsContent>
            </Tabs>
          ) : null}
        </SheetContent>
      </Sheet>

      <SimulationInfoDialog
        open={simInfoOpen}
        onOpenChange={setSimInfoOpen}
        clockIso={clockRef.now.toISOString()}
      />

      <SaveSimulationDialog
        open={saveDialogOpen}
        onOpenChange={setSaveDialogOpen}
        defaultName={activeSession?.name ?? selectedScenario?.label ?? 'Queue simulation'}
        cloudAvailable={cloudSimAvailable}
        saving={savingSim}
        onSave={handleSaveSimulation}
      />

      <SavedSessionsDialog
        open={sessionsDialogOpen}
        onOpenChange={setSessionsDialogOpen}
        sessions={savedSessions}
        loading={sessionsLoading}
        error={sessionsError}
        warning={sessionsWarning}
        cloudAvailable={cloudSimAvailable}
        currentUserId={identity?.userId ?? null}
        activeSessionId={activeSession?.id ?? null}
        onRefresh={refreshSavedSessions}
        onResume={handleResumeSession}
        onShareToCloud={async (session) => {
          if (!cloudSimAvailable || !workspace?.id || !project?.id) return;
          try {
            const loaded = await loadLocalSimulation<QueueSimulationStatePayload>(session.id);
            if (!loaded?.checkpoint) {
              notify({
                title: 'Checkpoint missing',
                description: 'Cannot share a local session with no checkpoint.',
                variant: 'error',
              });
              return;
            }
            const token = await getAccessToken();
            if (!token) throw new Error('Sign in required to share to team cloud.');
            await apiRequest<{ session: SimulationSessionRecord }>(
              apiBaseUrl,
              `/v1/projects/${encodeURIComponent(project.id)}/simulations`,
              token,
              {
                method: 'POST',
                body: JSON.stringify({
                  workspaceId: workspace.id,
                  studioId: QUEUE_SIM_STUDIO_ID,
                  name: loaded.session.name,
                  description: loaded.session.description,
                  scenarioId: loaded.session.scenarioId,
                  status: 'paused',
                  engineVersion: loaded.checkpoint.engineVersion,
                  stateSchemaVersion: loaded.checkpoint.stateSchemaVersion,
                  initialCheckpoint: {
                    sequenceNumber: 1,
                    simulationClockIso: loaded.checkpoint.simulationClockIso,
                    engineVersion: loaded.checkpoint.engineVersion,
                    stateSchemaVersion: loaded.checkpoint.stateSchemaVersion,
                    checksum: loaded.checkpoint.checksum,
                    statePayload: loaded.checkpoint.statePayload as unknown as Record<
                      string,
                      unknown
                    >,
                  },
                }),
              },
            );
            await refreshSavedSessions();
            notify({
              title: 'Shared to team',
              description: `"${loaded.session.name}" is now visible to everyone in this project.`,
              variant: 'success',
            });
          } catch (err) {
            notify({
              title: 'Share failed',
              description: err instanceof Error ? err.message : 'Unable to upload to team cloud.',
              variant: 'error',
            });
          }
        }}
        onDuplicate={async (session) => {
          try {
            if (
              session.persistenceMode === 'cloud' &&
              cloudSimAvailable &&
              workspace?.id &&
              project?.id
            ) {
              const loaded = await fetchCloudSessionDetail(session.id);
              if (!loaded.latestCheckpoint) {
                notify({ title: 'Checkpoint missing', variant: 'error' });
                return;
              }
              const token = await getAccessToken();
              if (!token) throw new Error('Sign in required to duplicate team simulation.');
              await apiRequest<{ session: SimulationSessionRecord }>(
                apiBaseUrl,
                `/v1/projects/${encodeURIComponent(project.id)}/simulations`,
                token,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    workspaceId: workspace.id,
                    studioId: QUEUE_SIM_STUDIO_ID,
                    name: `${loaded.session.name} (copy)`.slice(0, 120),
                    description: loaded.session.description,
                    scenarioId: loaded.session.scenarioId,
                    status: 'paused',
                    engineVersion: loaded.latestCheckpoint.engineVersion,
                    stateSchemaVersion: loaded.latestCheckpoint.stateSchemaVersion,
                    initialCheckpoint: {
                      sequenceNumber: 1,
                      simulationClockIso: loaded.latestCheckpoint.simulationClockIso,
                      engineVersion: loaded.latestCheckpoint.engineVersion,
                      stateSchemaVersion: loaded.latestCheckpoint.stateSchemaVersion,
                      checksum: loaded.latestCheckpoint.checksum,
                      statePayload: loaded.latestCheckpoint.statePayload as Record<string, unknown>,
                    },
                  }),
                },
              );
            } else {
              await duplicateLocalSimulation(session.id, simScope.accountId);
            }
            await refreshSavedSessions();
            notify({ title: 'Simulation duplicated', variant: 'success' });
          } catch (err) {
            notify({
              title: 'Duplicate failed',
              description: err instanceof Error ? err.message : 'Unable to duplicate simulation.',
              variant: 'error',
            });
          }
        }}
        onExport={async (session) => {
          try {
            const loaded =
              session.persistenceMode === 'cloud'
                ? await fetchCloudSessionDetail(session.id).then((d) => ({
                    session: d.session,
                    checkpoint: d.latestCheckpoint
                      ? {
                          statePayload: d.latestCheckpoint
                            .statePayload as QueueSimulationStatePayload,
                          checksum: d.latestCheckpoint.checksum,
                          engineVersion: d.latestCheckpoint.engineVersion,
                          stateSchemaVersion: d.latestCheckpoint.stateSchemaVersion,
                        }
                      : null,
                  }))
                : await loadLocalSimulation<QueueSimulationStatePayload>(session.id);
            if (!loaded?.checkpoint) return;
            const env = await buildQueueSimulationExport({
              name: loaded.session.name,
              description: loaded.session.description,
              checkpoint: {
                payload: loaded.checkpoint.statePayload,
                checksum: loaded.checkpoint.checksum,
                engineVersion: loaded.checkpoint.engineVersion,
                stateSchemaVersion: loaded.checkpoint.stateSchemaVersion,
              },
            });
            const blob = new Blob([JSON.stringify(env, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `synclab-${session.id.slice(0, 8)}.json`;
            a.click();
            URL.revokeObjectURL(url);
          } catch (err) {
            notify({
              title: 'Export failed',
              description: err instanceof Error ? err.message : 'Unable to export simulation.',
              variant: 'error',
            });
          }
        }}
        onDelete={async (session) => {
          try {
            if (
              session.persistenceMode === 'cloud' &&
              cloudSimAvailable &&
              workspace?.id &&
              project?.id
            ) {
              const token = await getAccessToken();
              if (!token) throw new Error('Sign in required to delete team simulation.');
              await apiRequest<{ deleted: boolean }>(
                apiBaseUrl,
                `/v1/projects/${encodeURIComponent(project.id)}/simulations/${encodeURIComponent(session.id)}?workspaceId=${encodeURIComponent(workspace.id)}`,
                token,
                { method: 'DELETE' },
              );
            } else {
              await deleteLocalSimulation(session.id);
            }
            if (activeSession?.id === session.id) {
              setActiveSession(null);
              setSaveStatus('temporary');
            }
            await refreshSavedSessions();
            notify({ title: 'Simulation deleted', variant: 'info' });
          } catch (err) {
            notify({
              title: 'Delete failed',
              description: err instanceof Error ? err.message : 'Unable to delete simulation.',
              variant: 'error',
            });
          }
        }}
        onImportFile={handleImportJson}
      />

      <AddOperationDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        hasRootRecord={lastRecordId !== null}
        lastRecordId={lastRecordId}
        busy={busy}
        onSubmit={async (input) => {
          setBusy(true);
          try {
            const outcome = await enqueueOperation(input);
            notify({
              title: outcome.ok ? 'Operation queued' : 'Backpressure rejected operation',
              description: outcome.message,
              variant: outcome.ok ? 'success' : 'warning',
            });
          } finally {
            setBusy(false);
          }
        }}
      />

      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent
          title="Reset sandbox state?"
          description="This clears all simulated outbox operations, inbox entries, leases, and events in memory. Actual cloud project data is never touched."
          confirmLabel="Reset sandbox"
          cancelLabel="Cancel"
          destructive
          onConfirm={executeReset}
        />
      </AlertDialog>
    </>
  );

  if (isRouteProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell workspace={workspace} project={project} active="queues">
        {activeMode === 'project' ? projectModeBody : sandboxBody}
        {sharedOverlays}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Queues"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectorWorkspace}
                projects={selectorProjects}
                selectedProject={
                  selectorWorkspace?.id === standaloneActiveWs?.id ? standaloneActiveProject : null
                }
                loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                onSelectWorkspace={(ws) => setSelectorWsSlug(ws.slug)}
                onSelectProject={(ws, proj) => {
                  writeLastQueuesProject(ws.slug, proj.slug);
                  setSelectorWsSlug(ws.slug);
                  setProjectDeviceFilter('all');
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
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
              />
            ) : null}

            <ContextualHelpButton
              articleId="studio-queues"
              troubleshootingArticleId="troubleshoot-queues"
              label="Queues help"
            />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Queue actions"
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={16} />
                  <span className="hidden text-xs sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {activeMode === 'sandbox' ? (
                  <>
                    <DropdownMenuItem onSelect={() => setControlsSheetOpen(true)}>
                      <Icon name="settings" size={14} />
                      Sandbox controls…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setAddDialogOpen(true)}>
                      <Icon name="add" size={14} />
                      Add operation…
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        if (hasProgress) setResetConfirmOpen(true);
                        else executeReset();
                      }}
                    >
                      <Icon name="refresh" size={14} />
                      Reset sandbox
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : (
                  <>
                    <DropdownMenuItem onSelect={handleRefreshLive}>
                      <Icon name="refresh" size={14} />
                      Refresh project queue
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onSelect={() => void navigate(links.mutations)}>
                  <Icon name="edit" size={14} />
                  Open Mutations
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.operations)}>
                  <Icon name="queue" size={14} />
                  Open Operation Inspector
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.sync)}>
                  <Icon name="syncArrows" size={14} />
                  Open Synchronization
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.localStorage)}>
                  <Icon name="database" size={14} />
                  Open Local Storage
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />
      {replica.lab ? (
        <div className="space-y-4">
          {replica.hasDevices && replica.picker}
          {replica.panel}
        </div>
      ) : activeMode === 'project' ? (
        projectModeBody
      ) : (
        sandboxBody
      )}
      {sharedOverlays}
    </PageLayout>
  );
}
