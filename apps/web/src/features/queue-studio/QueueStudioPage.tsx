import { useReplicaPicker } from '../devices/ReplicaPicker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  Card,
  ContextualEmptyState,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  Input,
  JsonPreview,
  KeyValueList,
  LoadingState,
  Progress,
  ProjectAvatar,
  SegmentedControl,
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
  Timestamp,
  Tooltip,
  WorkspaceAvatar,
  cn,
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
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { formatReadableBytes } from '../local-storage/schema-parser';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { avatarConfigToPreferences } from '../workspaces/useWorkspaceAvatarPreferences';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';
import { AddOperationDialog } from './AddOperationDialog';
import { EventTimeline } from './EventTimeline';
import { LifecycleInspector } from './LifecycleInspector';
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

type QueueViewMode = 'live' | 'sandbox';
type CloudOperationStatus = 'pending' | 'applied' | 'conflicted' | 'rejected';

interface CloudOperationCounts {
  readonly total: number;
  readonly pending: number;
  readonly applied: number;
  readonly conflicted: number;
  readonly rejected: number;
}

interface CloudOperationSummary {
  readonly operationId: string;
  readonly collectionId: string;
  readonly collectionName: string | null;
  readonly collectionSlug: string | null;
  readonly recordId: string;
  readonly deviceId: string | null;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly baseRevision: number | null;
  readonly resultRevision: number | null;
  readonly protocolVersion: number;
  readonly status: CloudOperationStatus;
  readonly payloadHash: string;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly errorCode: string | null;
}

interface OperationsApiResponse {
  readonly projectId: string;
  readonly operations: readonly CloudOperationSummary[];
  readonly counts?: CloudOperationCounts;
  readonly storageStatus: string;
}

const CLOUD_STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'applied', label: 'Applied' },
  { value: 'conflicted', label: 'Conflicted' },
  { value: 'rejected', label: 'Rejected' },
] as const;

function cloudStatusTone(
  status: CloudOperationStatus,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' {
  switch (status) {
    case 'applied':
      return 'success';
    case 'pending':
      return 'info';
    case 'conflicted':
      return 'warning';
    case 'rejected':
      return 'danger';
  }
}

const MODE_OPTIONS: readonly SegmentedOption<QueueViewMode>[] = [
  { value: 'live', label: 'Live project', icon: 'network' },
  { value: 'sandbox', label: 'Simulator', icon: 'testTube' },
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
  return date.toISOString().slice(11, 19) + ' UTC';
}

function formatLeaseRemaining(expiresAt: string, nowMs: number): string {
  const deltaSec = Math.round((Date.parse(expiresAt) - nowMs) / 1000);
  if (deltaSec > 0) return `${deltaSec}s left`;
  if (deltaSec === 0) return 'Expiring now';
  return `Expired ${Math.abs(deltaSec)}s ago`;
}

function QueueCapacityPanel({ capacity }: { readonly capacity: QueueCapacitySnapshot }) {
  const countPct = Math.min(100, Math.round(capacity.countRatio * 100));
  const bytesPct = Math.min(100, Math.round(capacity.bytesRatio * 100));
  const opsRemaining = Math.max(0, capacity.maxPendingOperations - capacity.pendingCount);
  const bytesRemaining = Math.max(0, capacity.maxPendingBytes - capacity.pendingBytes);

  return (
    <Card className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-[var(--foreground)]">
            Sandbox capacity &amp; backpressure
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
          >
            {capacity.level}
          </Badge>
        </div>
        <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
          {opsRemaining} op(s) · {formatReadableBytes(bytesRemaining)} free
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
            <span>
              Operations ({capacity.pendingCount} / {capacity.maxPendingOperations})
            </span>
            <span className="font-mono">{countPct}%</span>
          </div>
          <Progress value={countPct} max={100} label="Queue operation capacity" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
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
 * Queue Management & Synchronization Inspector.
 *
 * Architectural separation:
 * - **Project-scoped route (`/w/:workspaceSlug/p/:projectSlug/queues`):** Defaults to the
 *   **Live project** view, calling the real authenticated `GET /v1/projects/:projectId/operations`
 *   endpoint (honestly surfacing `storageStatus: 'not_enabled_live'` when cloud operation listing
 *   is not yet enabled and never mixing synthetic operations into real project queues). Users can
 *   explicitly switch to the isolated **Simulator** tab.
 * - **Standalone route (`/queues`):** Opens the isolated browser **Simulator** running the real
 *   `@synclab/core` `PersistentQueueEngine` and `@synclab/algorithms` scheduler in memory.
 */
export default function QueueStudioPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const navigate = useNavigate();
  const isProjectScoped = Boolean(workspaceSlug && projectSlug);
  const { accessMode, identity, getAccessToken } = useAuth();
  const workspaceQuery = useWorkspaceQuery(isProjectScoped ? workspaceSlug : undefined);
  const projectQuery = useProjectQuery(
    isProjectScoped ? workspaceQuery.data?.id : undefined,
    isProjectScoped ? projectSlug : undefined,
  );
  const workspace = workspaceQuery.data;
  const project = projectQuery.data;
  const { notify } = useToast();

  const [viewMode, setViewMode] = useState<QueueViewMode>(isProjectScoped ? 'live' : 'sandbox');
  const activeMode: QueueViewMode = isProjectScoped ? viewMode : 'sandbox';

  const apiBaseUrl =
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined)?.replace(/\/+$/, '') ??
    'http://localhost:4000';

  const liveOpsQuery = useQuery({
    queryKey: [
      'project-operations',
      identity?.userId ?? 'anon',
      workspace?.id ?? '',
      project?.id ?? '',
    ],
    enabled:
      isProjectScoped &&
      activeMode === 'live' &&
      accessMode === 'authenticated' &&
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

  // Share the exact same immutable UUID scope as Local Storage so the Live project
  // tab inspects the real browser OPFS SQLite Worker database.
  const replica = useReplicaPicker();
  const localScope = useMemo(() => {
    const isGuest = accessMode !== 'authenticated' || !identity?.userId;
    return {
      accountId: isGuest ? 'guest-local' : identity.userId,
      workspaceId:
        replica.selected?.identity.workspaceId ??
        (isProjectScoped
          ? (workspace?.id ?? (workspaceSlug ? `ws-${workspaceSlug}` : 'local-sandbox'))
          : 'local-sandbox'),
      projectId:
        replica.selected?.identity.projectId ??
        (isProjectScoped
          ? (project?.id ?? (projectSlug ? `proj-${projectSlug}` : 'default'))
          : 'default'),
      deviceId: replica.deviceId,
      isGuest,
    };
  }, [
    replica.deviceId,
    replica.selected?.identity.workspaceId,
    replica.selected?.identity.projectId,
    accessMode,
    identity?.userId,
    isProjectScoped,
    project?.id,
    projectSlug,
    workspace?.id,
    workspaceSlug,
  ]);

  const localDbId = useMemo(() => {
    try {
      return deriveDatabaseId(localScope);
    } catch {
      return 'invalid-scope';
    }
  }, [localScope]);

  const localScopeResolved = !isProjectScoped || Boolean(workspace?.id && project?.id);

  const localDb = useLocalDatabase({
    databaseId: localDbId,
    scope: localScope,
    autoOpen:
      !replica.blocked &&
      isProjectScoped &&
      activeMode === 'live' &&
      localScopeResolved &&
      localDbId !== 'invalid-scope',
  });

  const [cloudSearch, setCloudSearch] = useState('');
  const [cloudStatusFilter, setCloudStatusFilter] = useState<'all' | CloudOperationStatus>('all');
  const [inspectCloudOp, setInspectCloudOp] = useState<CloudOperationSummary | null>(null);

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

  // Subscribe cleanly to real PersistentQueueEngine events without listener leaks.
  useEffect(() => {
    const unsubscribe = qEngine.events.subscribe(() => {
      setTick((t) => t + 1);
    });
    return () => {
      unsubscribe();
    };
  }, [qEngine]);

  // Cancel timers on unmount or reset.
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
          message: `${useChained ? 'Chained ' + input.type : 'Create'} queued (seq #${res.localSequence}).`,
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
      accountId:
        accessMode === 'authenticated' && identity?.userId ? identity.userId : 'guest-local',
      workspaceId: isProjectScoped ? (workspace?.id ?? workspaceSlug ?? 'local') : 'local',
      projectId: isProjectScoped ? (project?.id ?? projectSlug ?? 'default') : 'default',
      studioId: QUEUE_SIM_STUDIO_ID,
    }),
    [
      accessMode,
      identity?.userId,
      isProjectScoped,
      project?.id,
      projectSlug,
      workspace?.id,
      workspaceSlug,
    ],
  );

  const cloudSimAvailable =
    isProjectScoped && accessMode === 'authenticated' && Boolean(workspace?.id && project?.id);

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
      title: 'Simulator reset',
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

  const wsAvatar = workspace ? avatarConfigToPreferences(workspace.avatarConfig) : null;
  const liveErrStatus =
    liveOpsQuery.error instanceof ApiClientError ? liveOpsQuery.error.status : undefined;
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

  const filteredCloudOps = useMemo(() => {
    const q = cloudSearch.trim().toLowerCase();
    return cloudOperations.filter((op) => {
      if (cloudStatusFilter !== 'all' && op.status !== cloudStatusFilter) return false;
      if (!q) return true;
      return (
        op.operationId.toLowerCase().includes(q) ||
        op.recordId.toLowerCase().includes(q) ||
        op.operationType.toLowerCase().includes(q) ||
        (op.collectionName?.toLowerCase().includes(q) ?? false) ||
        (op.collectionSlug?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [cloudOperations, cloudSearch, cloudStatusFilter]);

  const localCounts = localDb.tableCounts;
  const localOutboxCount = localDb.status === 'ready' ? (localCounts?.['local_outbox'] ?? 0) : null;
  const localInboxCount = localDb.status === 'ready' ? (localCounts?.['local_inbox'] ?? 0) : null;
  const localCheckpointCount =
    localDb.status === 'ready' ? (localCounts?.['local_sync_checkpoints'] ?? 0) : null;
  const localReceiptCount =
    localDb.status === 'ready' ? (localCounts?.['local_operation_receipts'] ?? 0) : null;
  const localAllEmpty =
    localDb.status === 'ready' &&
    localOutboxCount === 0 &&
    localInboxCount === 0 &&
    localCheckpointCount === 0 &&
    localReceiptCount === 0;

  const cloudBadge = (() => {
    if (accessMode !== 'authenticated') return { tone: 'neutral' as const, label: 'Guest mode' };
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
    if (accessMode === 'authenticated') {
      void liveOpsQuery.refetch();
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

  const liveProjectView = replica.lab ? (
    <div className="w-full min-w-0 space-y-4">
      {replica.picker}
      {replica.panel}
    </div>
  ) : (
    <div className="w-full min-w-0 space-y-4">
      {replica.picker}
      {/* Compact live identity & dual runtime status toolbar */}
      <Card className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
            <div className="flex min-w-0 items-center gap-2">
              {workspace ? (
                <div className="flex min-w-0 items-center gap-1.5">
                  <WorkspaceAvatar
                    name={workspace.name}
                    seed={workspace.id}
                    size="sm"
                    {...(wsAvatar
                      ? { palette: wsAvatar.palette, geometry: wsAvatar.geometry }
                      : {})}
                  />
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {workspace.name}
                  </span>
                </div>
              ) : null}
              {workspace && project ? (
                <span
                  aria-hidden="true"
                  className="shrink-0 text-xs text-[var(--foreground-subtle)]"
                >
                  /
                </span>
              ) : null}
              {project ? (
                <div className="flex min-w-0 items-center gap-1.5">
                  <ProjectAvatar name={project.name} size="sm" />
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {project.name}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Mobile-only right-aligned refresh button to eliminate awkward right gap */}
            <div className="flex shrink-0 items-center sm:hidden">
              <Tooltip content="Refresh cloud operations and local OPFS counts">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Refresh project queue"
                  loading={liveOpsQuery.isFetching || localDb.status === 'initializing'}
                  className="size-8 min-h-0 rounded-full p-0"
                  onClick={handleRefreshLive}
                >
                  <Icon name="refresh" size={14} />
                </Button>
              </Tooltip>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)]/60 pt-2.5 sm:border-t-0 sm:pt-0">
            <Badge tone={cloudBadge.tone} size="compact" className="shrink-0 whitespace-nowrap">
              {cloudBadge.label}
            </Badge>
            <Badge tone={localBadge.tone} size="compact" className="shrink-0 whitespace-nowrap">
              {localBadge.label}
            </Badge>
          </div>
        </div>

        {/* Desktop right-aligned actions */}
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <Tooltip content="Refresh cloud operations and local OPFS counts">
            <Button
              size="sm"
              variant="outline"
              aria-label="Refresh project queue"
              loading={liveOpsQuery.isFetching || localDb.status === 'initializing'}
              className="size-8 min-h-0 rounded-full p-0"
              onClick={handleRefreshLive}
            >
              <Icon name="refresh" size={14} />
            </Button>
          </Tooltip>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setViewMode('sandbox')}
            className="h-8 rounded-full px-3 text-xs whitespace-nowrap"
          >
            <Icon name="testTube" size={14} />
            Open simulator
          </Button>
        </div>
      </Card>

      {/* Primary KPI summary — honest values distinguishing 0 from unavailable */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Cloud pending</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {cloudCounts ? cloudCounts.pending : '—'}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            {cloudCounts ? 'public.sync_operations' : cloudBadge.label}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Cloud applied</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {cloudCounts ? cloudCounts.applied : '—'}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            {cloudCounts ? 'Authoritative DB' : cloudBadge.label}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Conflicted / rejected</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {cloudCounts ? cloudCounts.conflicted + cloudCounts.rejected : '—'}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            {cloudCounts
              ? `${cloudCounts.conflicted} conflicted · ${cloudCounts.rejected} rejected`
              : cloudBadge.label}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Local outbox</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {localOutboxCount !== null ? localOutboxCount : '—'}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            {localInboxCount !== null ? `Inbox: ${localInboxCount} · OPFS` : localBadge.label}
          </span>
        </Card>
      </div>

      {/* Authoritative Cloud Operations (`public.sync_operations`) */}
      <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Cloud operations</h2>
            {cloudCounts ? (
              <Badge
                tone="outline"
                size="compact"
                className="shrink-0 whitespace-nowrap tabular-nums"
              >
                {cloudCounts.total} total
              </Badge>
            ) : null}
          </div>
          {isCloudLive && cloudCounts && cloudCounts.total > 0 ? (
            <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 sm:w-auto">
              <Input
                type="search"
                value={cloudSearch}
                onChange={(e) => setCloudSearch(e.target.value)}
                placeholder="Search ID or collection…"
                aria-label="Search cloud operations"
                className="h-8 min-w-0 flex-1 sm:w-52 sm:flex-none"
              />
              <div className="w-[8.25rem] shrink-0 sm:w-[9.5rem]">
                <Select
                  aria-label="Filter cloud operations by status"
                  value={cloudStatusFilter}
                  onValueChange={(v) => setCloudStatusFilter(v as 'all' | CloudOperationStatus)}
                  options={CLOUD_STATUS_FILTER_OPTIONS}
                />
              </div>
            </div>
          ) : null}
        </div>

        {accessMode !== 'authenticated' ? (
          <ContextualEmptyState
            domain="operations"
            scope="panel"
            title="Sign in to inspect cloud operations"
            description="Authenticated workspace members can view authoritative public.sync_operations rows for this project. Local OPFS SQLite status remains available below."
            primaryAction={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void navigate(`/w/${workspaceSlug}/p/${projectSlug}/storage`)}
              >
                Open Local storage
              </Button>
            }
          />
        ) : liveOpsQuery.isLoading ? (
          <LoadingState label="Loading authoritative cloud operations…" />
        ) : liveOpsQuery.isError ? (
          <Alert
            tone={liveErrStatus === 403 ? 'warning' : 'danger'}
            title={
              liveErrStatus === 403
                ? 'Queue inspection restricted'
                : 'Unable to load cloud operations'
            }
            description={
              liveErrStatus === 403
                ? 'Your workspace role does not grant operations:read permission.'
                : 'The API request failed. Live queue state cannot be verified right now.'
            }
            {...(liveErrStatus === 403
              ? {}
              : {
                  action: (
                    <Button size="sm" variant="outline" onClick={() => void liveOpsQuery.refetch()}>
                      Try again
                    </Button>
                  ),
                })}
          />
        ) : isCloudUnconfigured ? (
          <div className="space-y-4">
            <Alert
              tone="info"
              title="Cloud PostgreSQL queue storage not configured"
              description="This API runtime returned storageStatus: not_enabled_live because direct PostgreSQL storage (DATABASE_URL) is not configured on the server. Local OPFS SQLite inspection below remains active."
              action={
                <Button size="sm" variant="outline" onClick={() => void liveOpsQuery.refetch()}>
                  Retry
                </Button>
              }
            />
            <ContextualEmptyState
              domain="operations"
              scope="panel"
              title="Cloud operation feed unavailable"
              description="No synthetic operations are injected into your project queue. Configure DATABASE_URL on the API server to inspect persisted sync operations."
            />
          </div>
        ) : cloudOperations.length === 0 ? (
          <ContextualEmptyState
            domain="operations"
            scope="panel"
            title="No cloud operations recorded"
            description="Persisted operations for this project will appear here once mutations are pushed through the synchronization pipeline."
            primaryAction={
              <Button
                size="sm"
                onClick={() => void navigate(`/w/${workspaceSlug}/p/${projectSlug}/sync`)}
              >
                Open Push sync
              </Button>
            }
            secondaryAction={
              <Button
                size="sm"
                variant="outline"
                onClick={() => void navigate(`/w/${workspaceSlug}/p/${projectSlug}/data`)}
              >
                Open Data foundation
              </Button>
            }
          />
        ) : filteredCloudOps.length === 0 ? (
          <EmptyState
            icon="queue"
            title="No matching operations"
            description="No cloud operations match your active search or status filter."
            primaryAction={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCloudSearch('');
                  setCloudStatusFilter('all');
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Operation</TableHead>
                  <TableHead className="whitespace-nowrap">Type</TableHead>
                  <TableHead className="whitespace-nowrap">Collection</TableHead>
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                  <TableHead className="whitespace-nowrap">Revisions</TableHead>
                  <TableHead className="whitespace-nowrap">Received</TableHead>
                  <TableHead className="whitespace-nowrap text-right">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCloudOps.map((op) => (
                  <TableRow key={op.operationId}>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      <CopyableValue
                        value={op.operationId}
                        displayValue={truncateId(op.operationId)}
                        label="Copy operation ID"
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {op.operationType}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {op.collectionName ?? op.collectionSlug ?? truncateId(op.collectionId)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge
                        tone={cloudStatusTone(op.status)}
                        size="compact"
                        className="whitespace-nowrap"
                      >
                        {op.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                      {op.baseRevision ?? '—'} → {op.resultRevision ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Timestamp value={op.receivedAt} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <Button
                        size="compact"
                        variant="outline"
                        className="whitespace-nowrap"
                        onClick={() => setInspectCloudOp(op)}
                      >
                        Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      {/* Local Browser OPFS SQLite Queue State */}
      <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
              Local OPFS SQLite
            </h2>
            <Badge
              tone={localBadge.tone}
              size="compact"
              className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
            >
              {localBadge.label}
            </Badge>
            <Tooltip content={localBadge.label}>
              <span
                role="img"
                aria-label={localBadge.label}
                className={cn(
                  'size-2 shrink-0 rounded-full sm:hidden',
                  localBadge.tone === 'success'
                    ? 'bg-[var(--success)]'
                    : localBadge.tone === 'warning'
                      ? 'bg-[var(--warning)]'
                      : localBadge.tone === 'danger'
                        ? 'bg-[var(--danger)]'
                        : 'bg-[var(--foreground-muted)]',
                )}
              />
            </Tooltip>
          </div>
          {localDb.status === 'ready' ? (
            <Tooltip content="Inspect database">
              <Button
                size="sm"
                variant="outline"
                aria-label="Inspect database"
                className="size-8 shrink-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                onClick={() => void navigate(`/w/${workspaceSlug}/p/${projectSlug}/storage`)}
              >
                <Icon name="externalLink" size={14} className="sm:hidden" />
                <span className="hidden sm:inline">Inspect database</span>
              </Button>
            </Tooltip>
          ) : localDb.status === 'idle' ||
            localDb.status === 'failed' ||
            localDb.status === 'locked' ? (
            <Tooltip content={localDb.status === 'idle' ? 'Open DB' : 'Retry DB'}>
              <Button
                size="sm"
                variant="outline"
                aria-label={localDb.status === 'idle' ? 'Open DB' : 'Retry DB'}
                className="size-8 shrink-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-3 sm:text-xs"
                onClick={() => void localDb.openDatabase(false)}
              >
                <Icon
                  name={localDb.status === 'idle' ? 'database' : 'refresh'}
                  size={14}
                  className="sm:hidden"
                />
                <span className="hidden sm:inline">
                  {localDb.status === 'idle' ? 'Open DB' : 'Retry DB'}
                </span>
              </Button>
            </Tooltip>
          ) : null}
        </div>

        {localDb.status === 'initializing' ? (
          <LoadingState label="Opening browser OPFS SQLite Worker database…" />
        ) : localDb.status === 'failed' || localDb.status === 'locked' ? (
          <Alert
            tone={localDb.status === 'locked' ? 'warning' : 'danger'}
            title={
              localDb.status === 'locked'
                ? 'Local database is locked by another tab'
                : 'Unable to open browser OPFS SQLite database'
            }
            description={
              localDb.errorMessage ??
              'Retry opening the isolated background Worker database for this project.'
            }
          />
        ) : localDb.status === 'unsupported' ? (
          <Alert
            tone="info"
            title="OPFS SQLite unavailable in this browser"
            description="This environment does not expose Web Workers, WebAssembly, or OPFS support."
          />
        ) : localDb.status === 'ready' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Outbox', table: 'local_outbox', count: localOutboxCount ?? 0 },
                { label: 'Inbox', table: 'local_inbox', count: localInboxCount ?? 0 },
                {
                  label: 'Checkpoints',
                  table: 'local_sync_checkpoints',
                  count: localCheckpointCount ?? 0,
                },
                {
                  label: 'Receipts',
                  table: 'local_operation_receipts',
                  count: localReceiptCount ?? 0,
                },
              ].map((item) => (
                <div
                  key={item.table}
                  className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-3"
                >
                  <p className="text-xs text-[var(--foreground-muted)]">{item.label}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[var(--foreground)] tabular-nums">
                    {item.count}
                  </p>
                  <p className="truncate font-mono text-[0.625rem] text-[var(--foreground-subtle)]">
                    {item.table}
                  </p>
                </div>
              ))}
            </div>

            {localAllEmpty ? (
              <EmptyState
                icon="database"
                title="Local queue tables are empty"
                description={`Browser OPFS SQLite schema v${localDb.schema?.schemaVersion ?? 19} is initialized and verified with zero local outbox, inbox, checkpoint, or receipt rows.`}
                primaryAction={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void navigate(`/w/${workspaceSlug}/p/${projectSlug}/storage`)}
                  >
                    Open Local storage
                  </Button>
                }
              />
            ) : null}
          </div>
        ) : (
          <EmptyState
            icon="database"
            title="Local OPFS database not opened"
            description="Open the isolated browser SQLite Worker database to inspect real local_outbox, local_inbox, checkpoint, and receipt counts."
            primaryAction={
              <Button size="sm" onClick={() => void localDb.openDatabase(false)}>
                Open DB
              </Button>
            }
          />
        )}
      </Card>

      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">
          Connected platform surfaces
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: 'Local storage', to: `/w/${workspaceSlug}/p/${projectSlug}/storage` },
            { label: 'Data foundation', to: `/w/${workspaceSlug}/p/${projectSlug}/data` },
            { label: 'Push sync', to: `/w/${workspaceSlug}/p/${projectSlug}/sync` },
            { label: 'Devices', to: `/w/${workspaceSlug}/p/${projectSlug}/devices` },
            { label: 'Conflicts', to: `/w/${workspaceSlug}/p/${projectSlug}/conflicts` },
            { label: 'Workspace activity', to: `/w/${workspaceSlug}/activity` },
          ].map((link) => (
            <button
              key={link.to}
              type="button"
              onClick={() => void navigate(link.to)}
              className="flex items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <span>{link.label}</span>
              <Icon name="arrowRight" size={14} className="text-[var(--foreground-subtle)]" />
            </button>
          ))}
        </div>
      </Card>

      <Dialog
        open={inspectCloudOp !== null}
        onOpenChange={(open) => !open && setInspectCloudOp(null)}
      >
        <DialogContent
          title="Cloud operation details"
          description="Metadata from public.sync_operations (raw mutation payload omitted in list view)."
          className="w-[calc(100vw-2rem)] max-w-lg"
        >
          {inspectCloudOp ? (
            <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-3.5 text-xs">
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Operation ID</p>
                <CopyableValue
                  value={inspectCloudOp.operationId}
                  displayValue={truncateId(inspectCloudOp.operationId)}
                  label="Copy operation ID"
                />
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Status</p>
                <Badge tone={cloudStatusTone(inspectCloudOp.status)} size="compact">
                  {inspectCloudOp.status}
                </Badge>
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Collection</p>
                <p className="truncate font-medium text-[var(--foreground)]">
                  {inspectCloudOp.collectionName ??
                    inspectCloudOp.collectionSlug ??
                    truncateId(inspectCloudOp.collectionId)}
                </p>
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Type / Protocol</p>
                <p className="font-mono text-[var(--foreground)]">
                  {inspectCloudOp.operationType} · v{inspectCloudOp.protocolVersion}
                </p>
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Record ID</p>
                <CopyableValue
                  value={inspectCloudOp.recordId}
                  displayValue={truncateId(inspectCloudOp.recordId)}
                  label="Copy record ID"
                />
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Revisions</p>
                <p className="font-mono text-[var(--foreground)] tabular-nums">
                  {inspectCloudOp.baseRevision ?? '—'} → {inspectCloudOp.resultRevision ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Received</p>
                <Timestamp value={inspectCloudOp.receivedAt} />
              </div>
              <div>
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Processed</p>
                {inspectCloudOp.processedAt ? (
                  <Timestamp value={inspectCloudOp.processedAt} />
                ) : (
                  <span className="text-[var(--foreground-muted)]">—</span>
                )}
              </div>
              <div className="col-span-2">
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Payload SHA-256</p>
                <CopyableValue
                  value={inspectCloudOp.payloadHash}
                  displayValue={truncateId(inspectCloudOp.payloadHash)}
                  label="Copy payload SHA-256"
                />
              </div>
              {inspectCloudOp.errorCode ? (
                <div className="col-span-2">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Error code</p>
                  <p className="font-mono text-[var(--foreground)]">{inspectCloudOp.errorCode}</p>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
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

  const simulatorBody = (
    <div className="space-y-4">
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
        onInspectDiagnostics={() => setActiveTab('diagnostics')}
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

      {/* Primary live KPI cards — clickable to jump to corresponding tab/filter */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setOutboxStatusFilter('pending');
            setActiveTab('outbox');
          }}
          className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="text-xs text-[var(--foreground-muted)]">Pending</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {snapshot.countsByStatus.pending}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Next batch: {previewBatch.operations.length} op(s)
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leases')}
          className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="text-xs text-[var(--foreground-muted)]">Processing</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {snapshot.countsByStatus.claimed + snapshot.countsByStatus.in_flight}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Active leases: {snapshot.activeLeaseCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOutboxStatusFilter('outcome_unknown');
            setActiveTab('outbox');
          }}
          className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="text-xs text-[var(--foreground-muted)]">Outcome unknown</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {snapshot.outcomeUnknownCount}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Needs receipt check
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dead-letters')}
          className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="text-xs text-[var(--foreground-muted)]">Dead letters</span>
          <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
            {snapshot.deadLetterCount}
          </span>
          <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Acknowledged: {snapshot.countsByStatus.acknowledged}
          </span>
        </button>
      </div>

      {/* Compact live capacity & backpressure panel */}
      <QueueCapacityPanel capacity={snapshot.capacity} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-4">
        {/* Single TabsList: all 7 tabs on md+, primary 3 + More overflow menu on mobile */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <TabsList className="min-w-0 flex-1 overflow-x-auto md:w-auto md:flex-none">
            <TabsTrigger value="overview" className="flex-1 whitespace-nowrap md:flex-none">
              Overview
            </TabsTrigger>
            <TabsTrigger value="outbox" className="flex-1 whitespace-nowrap md:flex-none">
              Outbox ({operations.length})
            </TabsTrigger>
            <TabsTrigger value="inbox" className="flex-1 whitespace-nowrap md:flex-none">
              Inbox ({inboxEntries.length})
            </TabsTrigger>
            <TabsTrigger value="dependencies" className="hidden whitespace-nowrap md:inline-flex">
              Dependencies
            </TabsTrigger>
            <TabsTrigger value="dead-letters" className="hidden whitespace-nowrap md:inline-flex">
              Dead Letters ({deadLetters.length})
            </TabsTrigger>
            <TabsTrigger value="leases" className="hidden whitespace-nowrap md:inline-flex">
              Leases ({leases.length})
            </TabsTrigger>
            <TabsTrigger value="diagnostics" className="hidden whitespace-nowrap md:inline-flex">
              Diagnostics
            </TabsTrigger>
          </TabsList>

          <div className="shrink-0 md:hidden">
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    activeTab === 'dependencies' ||
                    activeTab === 'dead-letters' ||
                    activeTab === 'leases' ||
                    activeTab === 'diagnostics'
                      ? 'secondary'
                      : 'outline'
                  }
                  aria-label="More queue views"
                  className="h-9 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
                >
                  {activeTab === 'dependencies'
                    ? 'Deps'
                    : activeTab === 'dead-letters'
                      ? `DLQ (${deadLetters.length})`
                      : activeTab === 'leases'
                        ? `Leases (${leases.length})`
                        : activeTab === 'diagnostics'
                          ? 'Diag'
                          : 'More'}
                  <Icon name="chevronDown" size={13} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[12.5rem]">
                <DropdownMenuItem onSelect={() => setActiveTab('dependencies')}>
                  Dependencies
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setActiveTab('dead-letters')}>
                  Dead Letters ({deadLetters.length})
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setActiveTab('leases')}>
                  Leases ({leases.length})
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setActiveTab('diagnostics')}>
                  Diagnostics
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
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
          <div className="flex w-full min-w-0 flex-nowrap items-center gap-2">
            <Input
              type="search"
              value={outboxSearch}
              onChange={(e) => setOutboxSearch(e.target.value)}
              placeholder="Search op ID, record, seq..."
              aria-label="Search outbox operations"
              className="h-9 min-w-0 flex-1"
            />
            <div className="w-[8.5rem] shrink-0 sm:w-[10.5rem]">
              <Select
                aria-label="Filter outbox by status"
                value={outboxStatusFilter}
                onValueChange={(v) => setOutboxStatusFilter(v as 'all' | OutboxStatus)}
                options={OUTBOX_STATUS_FILTER_OPTIONS}
              />
            </div>
          </div>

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
                {filteredOperations.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      {operations.length === 0
                        ? 'Outbox is empty. Add an operation or run a scenario above to inspect state transitions.'
                        : 'No operations match the active search or status filter.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredOperations.map((op) => (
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
                                    nextEligibleAt: new Date(
                                      clockRef.now.getTime() + CLOCK_STEP_MS,
                                    ).toISOString(),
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
                            variant="outline"
                            className="shrink-0 whitespace-nowrap"
                            onClick={() => setInspectOp(op)}
                          >
                            Inspect
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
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
                {inboxEntries.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No incoming changes staged yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  inboxEntries.map((entry) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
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
                {deadLetters.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No failed operations have entered the dead-letter state.
                    </TableCell>
                  </TableRow>
                ) : (
                  deadLetters.map((op) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
        </TabsContent>

        <TabsContent value="leases">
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
                {leases.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                    >
                      No leases issued yet. Process a batch to inspect monotonic fencing tokens.
                    </TableCell>
                  </TableRow>
                ) : (
                  leases.map((lease) => (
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
                  ))
                )}
              </TableBody>
            </Table>
          </ExpandableTable>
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

      <Dialog open={inspectOp !== null} onOpenChange={(open) => !open && setInspectOp(null)}>
        <DialogContent
          title="Immutable Outbox Envelope"
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl"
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
                <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CopyableValue
                      value={inspectOp.fingerprint}
                      displayValue={`SHA-256: ${truncateId(inspectOp.fingerprint)}`}
                      label="Copy SHA-256 fingerprint"
                      className="max-w-full"
                    />
                  </div>
                  <Badge
                    tone={statusTone(inspectOp.status)}
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {OUTBOX_STATE_META[inspectOp.status].label}
                  </Badge>
                </div>
                <div className="min-w-0">
                  <JsonPreview
                    value={JSON.parse(inspectOp.canonicalEnvelope) as Record<string, unknown>}
                    className="w-full"
                  />
                </div>
              </TabsContent>

              <TabsContent value="details" className="min-w-0">
                <div className="grid grid-cols-2 gap-3.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-4 text-xs sm:grid-cols-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Operation ID</p>
                    <CopyableValue
                      value={inspectOp.operationId}
                      displayValue={truncateId(inspectOp.operationId)}
                      label="Copy operation ID"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Record ID</p>
                    <CopyableValue
                      value={inspectOp.recordId}
                      displayValue={truncateId(inspectOp.recordId)}
                      label="Copy record ID"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Status</p>
                    <div>
                      <Badge tone={statusTone(inspectOp.status)} size="compact">
                        {OUTBOX_STATE_META[inspectOp.status].label}
                      </Badge>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Sequence</p>
                    <p className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                      #{inspectOp.localSequence}
                    </p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Fencing token
                    </p>
                    <p className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                      {inspectOp.fencingToken > 0 ? `#${inspectOp.fencingToken}` : '—'}
                    </p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Attempts</p>
                    <p className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                      {inspectOp.dispatchAttemptCount}
                    </p>
                  </div>
                  <div className="col-span-2 min-w-0 space-y-1 border-t border-[var(--border)]/70 pt-3 sm:col-span-3">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Error code</p>
                    <p className="font-mono text-[var(--foreground)] [overflow-wrap:anywhere]">
                      {inspectOp.lastErrorCode ?? 'None'}
                    </p>
                  </div>
                </div>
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
        </DialogContent>
      </Dialog>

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
          title="Reset simulation state?"
          description="This clears all simulated outbox operations, inbox entries, leases, and events in memory. Actual cloud project data is never touched."
          confirmLabel="Reset simulation"
          cancelLabel="Cancel"
          destructive
          onConfirm={executeReset}
        />
      </AlertDialog>
    </div>
  );

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell
        workspace={workspace}
        project={project}
        active="queues"
        actions={
          <SegmentedControl
            aria-label="Queue mode"
            value={viewMode}
            onValueChange={setViewMode}
            options={MODE_OPTIONS}
            className="hidden h-9 shrink-0 sm:inline-flex"
          />
        }
      >
        <div className="space-y-4">
          <SegmentedControl
            aria-label="Queue mode"
            value={viewMode}
            onValueChange={setViewMode}
            options={MODE_OPTIONS}
            className="flex w-full flex-nowrap sm:hidden [&>button]:flex-1 [&>button]:justify-center"
          />
          {activeMode === 'live' ? liveProjectView : simulatorBody}
        </div>
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Queue Management Studio"
        description="Inspect durable outbox/inbox state machines, deterministic topological batches, monotonic fencing leases, backpressure, and dead-letter recovery."
        status={
          replica.lab ? (
            <Badge tone="neutral">Registered replica lab</Badge>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warning" size="compact">
                In-memory sandbox
              </Badge>
              <Badge tone="outline" size="compact">
                Outbox: {snapshot.totalOutbox}
              </Badge>
              <Badge tone="outline" size="compact">
                Inbox: {inboxEntries.length}
              </Badge>
            </div>
          )
        }
      />
      {replica.hasDevices && replica.picker}
      {replica.lab ? replica.panel : simulatorBody}
    </PageLayout>
  );
}
