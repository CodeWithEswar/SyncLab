import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import {
  DEFAULT_RETRY_POLICY,
  previewBackoffSeries,
  type JitterStrategy,
} from '@synclab/algorithms';
import {
  CircuitBreaker,
  CrashRecoveryEngine,
  DEFAULT_CIRCUIT_POLICY,
  type CircuitSnapshot,
  type ExecutionJournalEntry,
  type RecoveryStageSnapshot,
} from '@synclab/core';
import { WorkerSupervisor, type WorkerSupervisorSnapshot } from '@synclab/sqlite-adapter';
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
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
  cn,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  fetchProjectDeviceOptions,
  fetchProjectOperations,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatShortId,
  operationStatusTone,
} from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';

type RecoveryMode = 'lab' | 'project';
type RecoveryTab = 'overview' | 'journal' | 'worker' | 'backoff' | 'circuits' | 'policies';

const LAST_RECOVERY_PROJECT_KEY = 'synclab.recovery.lastProject.v1';

function readLastRecoveryProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_RECOVERY_PROJECT_KEY);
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

function writeLastRecoveryProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_RECOVERY_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

const JITTER_OPTIONS = [
  { value: 'full', label: 'Full jitter (recommended)' },
  { value: 'equal', label: 'Equal jitter' },
  { value: 'decorrelated', label: 'Decorrelated jitter' },
  { value: 'none', label: 'No jitter (control experiment)' },
] as const;

const LAB_SCOPE = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
};

const LAB_FP = 'c'.repeat(64);
const LAB_OP_ID = '00000000-0000-4000-8000-0000000000f1';

type CrashStep =
  'persisted' | 'claimed' | 'submitted' | 'server_committed' | 'receipt_received' | 'local_acked';

const CRASH_STEPS: readonly {
  readonly id: CrashStep;
  readonly label: string;
  readonly detail: string;
}[] = [
  {
    id: 'persisted',
    label: 'Operation persisted',
    detail: 'Local record mutation and durable outbox row committed atomically in SQLite.',
  },
  {
    id: 'claimed',
    label: 'Execution claimed',
    detail: 'Worker acquired a fenced lease over the pending operation envelope.',
  },
  {
    id: 'submitted',
    label: 'Request submitted',
    detail: 'Immutable operationId envelope transmitted to Fastify Sync API.',
  },
  {
    id: 'server_committed',
    label: 'Server committed',
    detail: 'Authoritative PostgreSQL transaction committed (ack may still be lost in flight).',
  },
  {
    id: 'receipt_received',
    label: 'Receipt received',
    detail: 'Idempotent server receipt verified against the original operation fingerprint.',
  },
  {
    id: 'local_acked',
    label: 'Local ACK committed',
    detail: 'Durable local acknowledgement persisted and outbox entry cleared.',
  },
];

const INITIAL_PIPELINE: readonly RecoveryStageSnapshot[] = [
  { stage: 'storage', status: 'pending', durationMs: 0, detail: 'Awaiting startup verification.' },
  { stage: 'ownership', status: 'pending', durationMs: 0, detail: 'Awaiting ownership check.' },
  { stage: 'journal', status: 'pending', durationMs: 0, detail: 'Awaiting journal inspection.' },
  { stage: 'receipts', status: 'pending', durationMs: 0, detail: 'Awaiting reconciliation.' },
  { stage: 'checkpoint', status: 'pending', durationMs: 0, detail: 'Awaiting checkpoint check.' },
  { stage: 'scheduler', status: 'pending', durationMs: 0, detail: 'Awaiting scheduler restore.' },
  {
    stage: 'verification',
    status: 'pending',
    durationMs: 0,
    detail: 'Awaiting invariant verification.',
  },
];

function toneForStage(status: RecoveryStageSnapshot['status']) {
  if (status === 'verified') return 'success' as const;
  if (status === 'blocked' || status === 'running') return 'warning' as const;
  if (status === 'failed') return 'danger' as const;
  return 'neutral' as const;
}

const PIPELINE_STAGE_META: Readonly<
  Record<
    RecoveryStageSnapshot['stage'],
    { readonly title: string; readonly icon: SyncLabIconName }
  >
> = {
  storage: { title: 'Storage integrity', icon: 'database' },
  ownership: { title: 'Scope ownership', icon: 'shield' },
  journal: { title: 'Execution journal', icon: 'activity' },
  receipts: { title: 'Receipt reconciliation', icon: 'check' },
  checkpoint: { title: 'Sync checkpoint', icon: 'clock' },
  scheduler: { title: 'Retry scheduler', icon: 'queue' },
  verification: { title: 'Invariant verification', icon: 'success' },
};

function formatJournalTitle(eventType: string): string {
  return eventType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function dotForTone(tone: 'success' | 'warning' | 'danger' | 'neutral'): string {
  if (tone === 'success') return 'bg-[var(--success)]';
  if (tone === 'warning') return 'bg-[var(--warning)]';
  if (tone === 'danger') return 'bg-[var(--danger)]';
  return 'bg-[var(--foreground-subtle)]';
}

/**
 * Recovery & Reliability — responsive, project-aware crash recovery, retry/backoff,
 * circuit breaker, execution journal, and bounded worker supervision studio.
 *
 * Uses the real @synclab/algorithms, @synclab/core, and @synclab/sqlite-adapter
 * engines while keeping isolated laboratory state strictly separated from real
 * project operations fetched via fetchProjectOperations.
 */
export default function RecoveryStudioPage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { accessMode, getAccessToken } = useAuth();
  const isAuth = accessMode === 'authenticated';

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined) ??
    'http://localhost:4000'
  ).replace(/\/+$/, '');

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectorWsSlug, setSelectorWsSlug] = useState<string | null>(null);
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastRecoveryProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, wsParam]);

  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (selectorWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectorWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, isAuth, selectorWsSlug, workspaces]);

  const projectsQuery = useProjectsQuery(isAuth ? activeWorkspace?.id : undefined);
  const selectorProjectsQuery = useProjectsQuery(isAuth ? selectorWorkspace?.id : undefined);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  const activeProject: ProjectDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastRecoveryProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects[0] ?? null;
  }, [activeWorkspace, isAuth, projectParam, projects]);

  const [mode, setMode] = useState<RecoveryMode>('lab');
  const activeMode: RecoveryMode = mode === 'project' && !isAuth ? 'lab' : mode;
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [activeTab, setActiveTab] = useState<RecoveryTab>('overview');
  const [configOpen, setConfigOpen] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [openStepId, setOpenStepId] = useState<string | null>(null);

  const devicesQuery = useQuery({
    queryKey: ['recovery-project-devices', activeWorkspace?.id ?? '', activeProject?.id ?? ''],
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(activeWorkspace?.id) &&
      Boolean(activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !activeWorkspace?.id || !activeProject?.id) return [];
      return fetchProjectDeviceOptions(
        apiBaseUrl,
        token,
        activeWorkspace.id,
        activeProject.id,
        signal,
      );
    },
  });
  const devices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);
  const effectiveDeviceId =
    selectedDeviceId && devices.some((d) => d.id === selectedDeviceId)
      ? selectedDeviceId
      : (devices[0]?.id ?? '');

  const opsQuery = useQuery({
    queryKey: ['recovery-project-ops', activeWorkspace?.id ?? '', activeProject?.id ?? ''],
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(activeWorkspace?.id) &&
      Boolean(activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !activeWorkspace?.id || !activeProject?.id) return null;
      return fetchProjectOperations(
        apiBaseUrl,
        token,
        activeWorkspace.id,
        activeProject.id,
        { limit: 25, signal },
      );
    },
  });

  // Backoff laboratory state (pure mathematical preview — never mutates active policy).
  const [jitter, setJitter] = useState<JitterStrategy>('full');
  const [baseDelayMs, setBaseDelayMs] = useState('1000');
  const [multiplier, setMultiplier] = useState('2');
  const [maxDelayMs, setMaxDelayMs] = useState('60000');
  const [maxAttempts, setMaxAttempts] = useState('8');
  const [seed, setSeed] = useState(42);

  // Interactive Circuit Breaker laboratory powered by real @synclab/core CircuitBreaker.
  const simClockRef = useRef({ nowMs: Date.parse('2026-12-28T12:00:00.000Z') });
  const circuitRef = useRef<CircuitBreaker | null>(null);
  if (!circuitRef.current) {
    circuitRef.current = new CircuitBreaker(
      'push-transport',
      {
        ...DEFAULT_CIRCUIT_POLICY,
        failureThreshold: 5,
        openDurationMs: 30_000,
        successThreshold: 2,
      },
      { now: () => simClockRef.current.nowMs, monotonicNow: () => 0 },
    );
  }
  const [circuitSnap, setCircuitSnap] = useState<CircuitSnapshot>(() =>
    circuitRef.current
      ? circuitRef.current.getSnapshot()
      : {
          circuitId: 'push-transport',
          state: 'closed',
          recentFailures: 0,
          probeSuccesses: 0,
          activeProbes: 0,
          blockedCount: 0,
          openUntilMs: null,
          transitions: [],
        },
  );

  // Interactive Crash Recovery Laboratory powered by real CrashRecoveryEngine & WorkerSupervisor.
  const [crashStepIndex, setCrashStepIndex] = useState(0);
  const [crashed, setCrashed] = useState(false);
  const [serverEffects, setServerEffects] = useState(0);
  const [localAcks, setLocalAcks] = useState(0);
  const [recoveriesCount, setRecoveriesCount] = useState(0);
  const [pipelineStages, setPipelineStages] =
    useState<readonly RecoveryStageSnapshot[]>(INITIAL_PIPELINE);
  const [journalEntries, setJournalEntries] = useState<readonly ExecutionJournalEntry[]>([]);
  const [journalFilter, setJournalFilter] = useState('');
  const [recoveryReadiness, setRecoveryReadiness] = useState('uninitialized');

  const supervisorRef = useRef<WorkerSupervisor | null>(null);
  if (!supervisorRef.current) {
    supervisorRef.current = new WorkerSupervisor(
      () => ({
        onmessage: null,
        onerror: null,
        postMessage: () => undefined,
        terminate: () => undefined,
      }),
      'lab-local-device',
      { maxRestartAttempts: 3 },
    );
    supervisorRef.current.start();
  }
  const [workerSnap, setWorkerSnap] = useState<WorkerSupervisorSnapshot>(() => {
    const active = supervisorRef.current;
    return active
      ? active.getSnapshot()
      : {
          state: 'starting',
          executionGeneration: 0,
          databaseScope: 'lab-local-device',
          activeRequestCount: 0,
          restartAttempts: 0,
          maxRestartAttempts: 3,
          staleResponsesRejected: 0,
          lastResponseAtIso: null,
          lastErrorCode: null,
          nextRestartDelayMs: null,
          recoveryEligible: false,
        };
  });

  const previewRows = useMemo(() => {
    const safeBase = Math.max(100, Math.min(60_000, Number(baseDelayMs) || 1000));
    const safeMult = Math.max(1, Math.min(5, Number(multiplier) || 2));
    const safeMax = Math.max(safeBase, Math.min(300_000, Number(maxDelayMs) || 60_000));
    const safeAttempts = Math.max(1, Math.min(16, Math.trunc(Number(maxAttempts) || 8)));
    return previewBackoffSeries(
      {
        version: 'preview',
        baseDelayMs: safeBase,
        multiplier: safeMult,
        maxDelayMs: safeMax,
        maxAttempts: safeAttempts,
        maxElapsedMs: 900_000,
        jitter,
      },
      seed,
    );
  }, [baseDelayMs, jitter, maxAttempts, maxDelayMs, multiplier, seed]);

  const totalWaitMs = previewRows.reduce((acc, r) => acc + r.sampledDelayMs, 0);
  const longestWaitMs = previewRows.reduce((acc, r) => Math.max(acc, r.sampledDelayMs), 0);

  const syncCircuitSnap = () => {
    if (circuitRef.current) setCircuitSnap(circuitRef.current.getSnapshot());
  };

  const handleInjectFailure = () => {
    const cb = circuitRef.current;
    if (!cb) return;
    const perm = cb.canExecute();
    if (perm.allowed) cb.recordFailure(perm.isProbe, 'Simulated HTTP_503');
    syncCircuitSnap();
  };

  const handleRecordSuccess = () => {
    const cb = circuitRef.current;
    if (!cb) return;
    const perm = cb.canExecute();
    if (perm.allowed) cb.recordSuccess(perm.isProbe);
    syncCircuitSnap();
  };

  const handleExpireCooldown = () => {
    simClockRef.current.nowMs += 31_000;
    syncCircuitSnap();
  };

  const handleResetCircuit = () => {
    simClockRef.current.nowMs = Date.parse('2026-12-28T12:00:00.000Z');
    circuitRef.current = new CircuitBreaker(
      'push-transport',
      {
        ...DEFAULT_CIRCUIT_POLICY,
        failureThreshold: 5,
        openDurationMs: 30_000,
        successThreshold: 2,
      },
      { now: () => simClockRef.current.nowMs, monotonicNow: () => 0 },
    );
    syncCircuitSnap();
  };

  const handleAdvanceCrashStep = () => {
    if (crashed || crashStepIndex >= CRASH_STEPS.length - 1) return;
    const nextIdx = crashStepIndex + 1;
    const nextStep = CRASH_STEPS[nextIdx]?.id;
    setCrashStepIndex(nextIdx);
    if (nextStep === 'server_committed') {
      setServerEffects((prev) => Math.max(1, prev));
    }
    if (nextStep === 'local_acked') {
      setLocalAcks(1);
    }
  };

  const handleInjectCrash = () => {
    setCrashed(true);
    const sup = supervisorRef.current;
    if (sup) {
      sup.notifyUnexpectedTermination('Simulated interruption in Crash Lab.');
      setWorkerSnap(sup.getSnapshot());
    }
    setRecoveryReadiness('interrupted');
    notify({
      title: 'Simulated crash injected',
      description: 'Worker entered recovery_required. Restart and recover to reconcile.',
      variant: 'warning',
    });
  };

  const handleRestartAndRecover = async () => {
    if (recovering) return;
    setRecovering(true);
    try {
      const sup = supervisorRef.current;
      if (sup && sup.getSnapshot().recoveryEligible) {
        sup.requestRestart();
        setWorkerSnap(sup.getSnapshot());
      }

      const currentStep = CRASH_STEPS[crashStepIndex]?.id ?? 'persisted';
      const hasServerCommit =
        currentStep === 'server_committed' ||
        currentStep === 'receipt_received' ||
        currentStep === 'local_acked' ||
        serverEffects > 0;
      const hasLocalAck = currentStep === 'local_acked' || localAcks > 0;

      const engine = new CrashRecoveryEngine();
      const out = await engine.runStartupRecovery(
        {
          scope: LAB_SCOPE,
          databaseScope: LAB_SCOPE,
          executionSessionId: `lab-sess-${recoveriesCount + 1}`,
          recoverySessionId: `lab-rec-${recoveriesCount + 1}`,
          executionGeneration: sup?.getExecutionGeneration() ?? 1,
          triggerReason: 'manual_lab_restart_after_crash',
          schemaCompatible: true,
          sqliteIntegrityStatus: 'verified',
          sqliteIntegrityDetail: 'Synthetic laboratory scope verified.',
          isAuthenticated: true,
          isOnline: true,
          operations: [
            {
              operationId: LAB_OP_ID,
              fingerprint: LAB_FP,
              outboxStatus: hasLocalAck
                ? 'acknowledged'
                : currentStep === 'submitted' || currentStep === 'server_committed'
                  ? 'outcome_unknown'
                  : currentStep === 'claimed'
                    ? 'claimed'
                    : 'pending',
              predecessorOperationId: null,
              predecessorAcknowledged: true,
              claimOwner: currentStep === 'claimed' ? 'crashed-tab' : null,
              leaseExpired: currentStep === 'claimed',
              fencingToken: currentStep === 'claimed' ? 1 : 0,
              localReceipt:
                currentStep === 'receipt_received' || hasLocalAck
                  ? {
                      receiptId: 'lab-rcpt-1',
                      outcome: 'applied',
                      fingerprintMatches: true,
                      appliedToQueue: hasLocalAck,
                    }
                  : null,
              journalEntries: [],
            },
          ],
          checkpoint: null,
          nowIso: '2026-12-28T12:05:00.000Z',
        },
        {
          reconcileRemoteReceipts: async () => ({
            resolvedCount: hasServerCommit ? 1 : 0,
            unavailable: false,
          }),
          commitLocalAcknowledgements: async () => 1,
          recoverAbandonedLeases: async () => 1,
        },
      );

      if (hasServerCommit) {
        setLocalAcks(1);
        setCrashStepIndex(CRASH_STEPS.length - 1);
      }
      setCrashed(false);
      setRecoveriesCount((c) => c + 1);
      setPipelineStages(out.stages);
      setJournalEntries((prev) => [...out.journalEntries, ...prev].slice(0, 100));
      setRecoveryReadiness(out.readiness.state);
      notify({
        title: 'Recovery completed',
        description: `Readiness: ${out.readiness.state} · ${out.journalEntries.length} journal events recorded.`,
        variant: 'success',
      });
    } finally {
      setRecovering(false);
    }
  };

  const handleResetCrashLab = () => {
    setCrashStepIndex(0);
    setCrashed(false);
    setServerEffects(0);
    setLocalAcks(0);
    setRecoveriesCount(0);
    setPipelineStages(INITIAL_PIPELINE);
    setJournalEntries([]);
    setRecoveryReadiness('uninitialized');
    setOpenStepId(null);
    supervisorRef.current?.resetRestartBudget();
    supervisorRef.current?.start();
    if (supervisorRef.current) setWorkerSnap(supervisorRef.current.getSnapshot());
  };

  const filteredJournal = useMemo(() => {
    const q = journalFilter.trim().toLowerCase();
    if (!q) return journalEntries;
    return journalEntries.filter(
      (e) =>
        e.eventType.toLowerCase().includes(q) ||
        (e.correlationId ?? '').toLowerCase().includes(q) ||
        (e.operationId ?? '').toLowerCase().includes(q),
    );
  }, [journalEntries, journalFilter]);

  const links = useMemo(() => {
    if (activeWorkspace && activeProject) {
      const base = `/w/${activeWorkspace.slug}/p/${activeProject.slug}`;
      const scopeQuery = `ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`;
      return {
        devices: `${base}/devices`,
        storage: `${base}/storage`,
        queues: `${base}/queues`,
        sync: `${base}/sync`,
        operations: `/operations?${scopeQuery}`,
      };
    }
    return {
      devices: '/devices',
      storage: '/storage',
      queues: '/queues',
      sync: '/sync',
      operations: '/operations',
    };
  }, [activeProject, activeWorkspace]);

  const opsData = opsQuery.data;
  const projectOpsLive = activeMode === 'project' && opsData?.storageStatus === 'live';
  const pendingRecoveryCount = projectOpsLive
    ? opsData.counts.pending + opsData.counts.conflicted + opsData.counts.rejected
    : null;
  const attentionOps = useMemo(
    () =>
      (opsData?.operations ?? []).filter((op) =>
        effectiveDeviceId ? op.deviceId === effectiveDeviceId || op.status !== 'applied' : true,
      ),
    [effectiveDeviceId, opsData?.operations],
  );

  const circuitTone =
    circuitSnap.state === 'closed'
      ? 'success'
      : circuitSnap.state === 'half_open'
        ? 'warning'
        : 'danger';

  const workerTone =
    workerSnap.state === 'ready' ? 'success' : workerSnap.state === 'failed' ? 'danger' : 'warning';

  const completedStepCount = localAcks === 1 ? CRASH_STEPS.length : crashStepIndex;

  const boundaryPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label="Recovery runtime boundary information"
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5"
        >
          <Icon name="shield" size={15} className="text-[var(--foreground-muted)]" />
          <span className="hidden text-xs font-medium whitespace-nowrap sm:inline">
            Lab boundary
          </span>
          <Icon name="info" size={13} className="hidden text-[var(--foreground-subtle)] sm:inline" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] space-y-2 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" size="compact">
            RET-027 · REC-029
          </Badge>
          <Badge tone="neutral" size="compact">
            {activeMode === 'project' ? 'Project view' : 'In-memory lab'}
          </Badge>
        </div>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          Hidden tabs throttle timers, closed tabs halt JavaScript execution, and unsynchronized
          local data cannot be guaranteed after storage eviction. Crash/circuit/backoff labs invoke
          the real <code className="font-mono">@synclab/algorithms</code>,{' '}
          <code className="font-mono">@synclab/core</code>, and{' '}
          <code className="font-mono">@synclab/sqlite-adapter</code> engines in memory without
          mutating real project records.
        </p>
      </PopoverContent>
    </Popover>
  );

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Recovery & Reliability"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectorWorkspace}
                projects={selectorProjects}
                selectedProject={
                  selectorWorkspace?.id === activeWorkspace?.id ? activeProject : null
                }
                loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                onSelectWorkspace={(ws) => setSelectorWsSlug(ws.slug)}
                onSelectProject={(ws, proj) => {
                  writeLastRecoveryProject(ws.slug, proj.slug);
                  setSelectorWsSlug(ws.slug);
                  setSelectedDeviceId('');
                  setMode('project');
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
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[14rem] sm:max-w-[20rem]"
              />
            ) : null}

            <ContextualHelpButton
              articleId="studio-recovery"
              troubleshootingArticleId="troubleshoot-sync"
              label="Recovery & Reliability help"
            />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Recovery actions"
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={16} />
                  <span className="hidden text-xs sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  disabled={crashed || crashStepIndex >= CRASH_STEPS.length - 1}
                  onSelect={handleAdvanceCrashStep}
                >
                  <Icon name="arrowRight" size={14} />
                  Next execution step
                </DropdownMenuItem>
                <DropdownMenuItem disabled={crashed} onSelect={handleInjectCrash}>
                  <Icon name="warning" size={14} />
                  Inject crash
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleRestartAndRecover()}>
                  <Icon name="recovery" size={14} />
                  Restart and recover
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleResetCrashLab}>
                  <Icon name="refresh" size={14} />
                  Reset laboratory
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setConfigOpen(true)}>
                  <Icon name="settings" size={14} />
                  Configure backoff preview…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate(links.queues)}>
                  <Icon name="queue" size={14} />
                  Open Queues
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.sync)}>
                  <Icon name="syncArrows" size={14} />
                  Open Synchronization
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.operations)}>
                  <Icon name="activity" size={14} />
                  Open Operations
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.storage)}>
                  <Icon name="storage" size={14} />
                  Open Local Storage
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Compact Mode & Device Selector Toolbar */}
      <Card className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:flex-nowrap sm:p-3">
        <SegmentedControl<RecoveryMode>
          aria-label="Recovery view mode"
          value={activeMode}
          onValueChange={(next) => {
            if (next === 'project' && !isAuth) {
              notify({
                title: 'Sign in required',
                description: 'Project inspection requires an authenticated workspace session.',
                variant: 'info',
              });
              return;
            }
            setMode(next);
          }}
          className="order-1 w-fit shrink-0"
          options={[
            { value: 'lab', label: 'Lab' },
            { value: 'project', label: 'Project' },
          ]}
        />

        {activeMode === 'project' ? (
          <div className="order-3 w-full min-w-0 sm:order-2 sm:mr-auto sm:w-56">
            <Select
              aria-label="Select device"
              value={effectiveDeviceId}
              onValueChange={setSelectedDeviceId}
              disabled={devicesQuery.isLoading || devices.length === 0}
              options={
                devices.length > 0
                  ? devices.map((d) => ({ value: d.id, label: d.name }))
                  : [
                      {
                        value: '',
                        label: devicesQuery.isLoading
                          ? 'Loading devices…'
                          : 'No registered devices',
                      },
                    ]
              }
            />
          </div>
        ) : (
          <div aria-hidden="true" className="hidden sm:order-2 sm:block sm:flex-1" />
        )}

        <Button
          size="sm"
          variant="secondary"
          onClick={() => setConfigOpen(true)}
          className="order-2 shrink-0 whitespace-nowrap sm:order-3"
        >
          <Icon name="settings" size={14} />
          Configure
        </Button>
      </Card>

      {/* 4 Balanced Overview Metrics */}
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Recovery readiness</span>
          <span className="truncate font-mono text-lg font-bold text-[var(--foreground)] sm:text-xl">
            {recoveryReadiness}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Worker: {workerSnap.state}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">
            {activeMode === 'project' ? 'Pending recovery' : 'Server effects'}
          </span>
          <span className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums sm:text-xl">
            {activeMode === 'project'
              ? pendingRecoveryCount !== null
                ? pendingRecoveryCount
                : '—'
              : serverEffects}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {activeMode === 'project'
              ? projectOpsLive
                ? 'Pending / conflicted / rejected'
                : 'API storage unavailable'
              : 'OP-001 idempotent target'}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">
            {activeMode === 'project' ? 'Recovered operations' : 'Local ACK committed'}
          </span>
          <span className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums sm:text-xl">
            {activeMode === 'project'
              ? projectOpsLive
                ? opsData.counts.applied
                : '—'
              : localAcks}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {activeMode === 'project'
              ? projectOpsLive
                ? 'Authoritatively applied'
                : 'Awaiting live API'
              : `${recoveriesCount} recovery run(s)`}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Circuit state</span>
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn('size-2 shrink-0 rounded-full', dotForTone(circuitTone))}
            />
            <span className="font-mono text-lg font-bold text-[var(--foreground)] sm:text-xl">
              {circuitSnap.state}
            </span>
          </div>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {circuitSnap.recentFailures} recent failure(s)
          </span>
        </Card>
      </div>

      {/* Responsive Tabs + flush Lab Boundary Popover */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as RecoveryTab)}
        className="w-full min-w-0 space-y-4"
      >
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="overview" className="whitespace-nowrap">
                Overview
              </TabsTrigger>
              <TabsTrigger value="journal" className="whitespace-nowrap">
                Journal ({journalEntries.length})
              </TabsTrigger>
              <TabsTrigger value="worker" className="whitespace-nowrap">
                Workers
              </TabsTrigger>
              <TabsTrigger value="backoff" className="whitespace-nowrap">
                Backoff
              </TabsTrigger>
              <TabsTrigger value="circuits" className="whitespace-nowrap">
                Circuits
              </TabsTrigger>
              <TabsTrigger value="policies" className="whitespace-nowrap">
                Policies
              </TabsTrigger>
            </TabsList>
          </div>
          {boundaryPopover}
        </div>

        {/* OVERVIEW / CRASH RECOVERY LIFECYCLE */}
        <TabsContent value="overview" className="space-y-4">
          {activeMode === 'project' ? (
            <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Project operation recovery queue
                </h2>
                <Button
                  size="compact"
                  variant="secondary"
                  onClick={() => void navigate(links.operations)}
                >
                  Open Operations
                </Button>
              </div>
              {!activeProject ? (
                <EmptyState
                  icon="folder"
                  title="No project selected"
                  description="Choose a project from the header selector to inspect real operations."
                />
              ) : opsQuery.data?.storageStatus === 'not_enabled_live' ? (
                <EmptyState
                  icon="storage"
                  title="API operation storage unavailable"
                  description="The API returned storageStatus: not_enabled_live. Configure DATABASE_URL on the server to inspect live project operations."
                />
              ) : attentionOps.length === 0 ? (
                <EmptyState
                  icon="check"
                  title="No operations pending recovery"
                  description="All visible operations for this project scope are reconciled."
                />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {attentionOps.slice(0, 6).map((op) => (
                    <div
                      key={op.operationId}
                      className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[var(--foreground)]">
                          {formatOperationTypeLabel(op.operationType)}
                        </span>
                        <Badge tone={operationStatusTone(op.status)} size="compact">
                          {formatOperationStatusLabel(op.status)}
                        </Badge>
                      </div>
                      <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                        {formatShortId(op.operationId)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : null}

          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2 sm:justify-start">
                  <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                    Recovery lifecycle
                  </h2>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge
                      tone="neutral"
                      size="compact"
                      className="font-mono whitespace-nowrap tabular-nums"
                    >
                      <span className="sm:hidden">
                        {completedStepCount}/{CRASH_STEPS.length}
                      </span>
                      <span className="hidden sm:inline">
                        {completedStepCount} of {CRASH_STEPS.length} stages
                      </span>
                    </Badge>
                    <Badge tone={workerTone} size="compact" className="whitespace-nowrap">
                      <span className="hidden sm:inline">Worker: </span>
                      {workerSnap.state.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>
                <Progress
                  value={Math.round((completedStepCount / CRASH_STEPS.length) * 100)}
                  max={100}
                  label="Recovery lifecycle progress"
                />
              </div>

              <div className="grid grid-cols-4 gap-2 sm:flex sm:shrink-0 sm:items-center">
                <Button
                  size="sm"
                  aria-label="Next execution step"
                  title="Next execution step"
                  onClick={handleAdvanceCrashStep}
                  disabled={crashed || crashStepIndex >= CRASH_STEPS.length - 1}
                  className="h-9 min-w-0 w-full justify-center px-0 whitespace-nowrap sm:w-auto sm:px-3.5"
                >
                  <Icon name="arrowRight" size={14} />
                  <span className="hidden sm:inline">Next step</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Inject crash"
                  title="Inject crash"
                  onClick={handleInjectCrash}
                  disabled={crashed}
                  className="h-9 min-w-0 w-full justify-center px-0 whitespace-nowrap sm:w-auto sm:px-3.5"
                >
                  <Icon name="warning" size={14} />
                  <span className="hidden sm:inline">Crash</span>
                </Button>
                <Button
                  size="sm"
                  {...(crashed ? {} : { variant: 'secondary' as const })}
                  aria-label="Restart and recover"
                  title="Restart and recover"
                  loading={recovering}
                  loadingText="Recovering…"
                  onClick={() => void handleRestartAndRecover()}
                  className="h-9 min-w-0 w-full justify-center px-0 whitespace-nowrap sm:w-auto sm:px-3.5"
                >
                  <Icon name="recovery" size={14} />
                  <span className="hidden sm:inline">Recover</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Reset"
                  title="Reset laboratory"
                  onClick={handleResetCrashLab}
                  className="h-9 min-w-0 w-full justify-center px-0 whitespace-nowrap sm:w-auto sm:px-3.5"
                >
                  <Icon name="refresh" size={14} />
                  <span className="hidden sm:inline">Reset</span>
                </Button>
              </div>
            </div>

            {/* Interactive 6-stage Recovery Lifecycle (vertical on mobile, 3-col grid on md+) */}
            <ol
              aria-label="Crash laboratory execution steps"
              className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3"
            >
              {CRASH_STEPS.map((step, idx) => {
                const isCurrent = idx === crashStepIndex;
                const completed = idx < crashStepIndex || localAcks === 1;
                const tone =
                  crashed && isCurrent
                    ? 'danger'
                    : completed
                      ? 'success'
                      : isCurrent
                        ? 'warning'
                        : 'neutral';
                const statusText =
                  crashed && isCurrent
                    ? 'crashed'
                    : completed
                      ? 'done'
                      : isCurrent
                        ? 'current'
                        : 'pending';

                return (
                  <li key={step.id} className="min-w-0">
                    <Popover
                      open={openStepId === step.id}
                      onOpenChange={(open) => setOpenStepId(open ? step.id : null)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className={cn(
                            'flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-panel)] border px-3.5 py-2.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                            crashed && isCurrent
                              ? 'border-[var(--danger)]/60 bg-[var(--danger-bg)]/40'
                              : completed
                                ? 'border-[var(--border)] bg-[var(--surface-elevated)]/30'
                                : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]',
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn('size-2 shrink-0 rounded-full', dotForTone(tone))}
                            />
                            <span className="truncate font-medium text-[var(--foreground)]">
                              {idx + 1}. {step.label}
                            </span>
                          </span>
                          <Badge tone={tone} size="compact" className="shrink-0 whitespace-nowrap">
                            {statusText}
                          </Badge>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="center"
                        side="bottom"
                        className="w-72 max-w-[calc(100vw-2rem)] space-y-2 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--foreground)]">
                            {step.label}
                          </span>
                          <Badge tone={tone} size="compact">
                            {statusText}
                          </Badge>
                        </div>
                        <p className="leading-relaxed text-[var(--foreground-muted)]">
                          {step.detail}
                        </p>
                      </PopoverContent>
                    </Popover>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Startup recovery pipeline
                </h2>
                <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                  Ordered verification checks executed by CrashRecoveryEngine on restart.
                </p>
              </div>
              {(() => {
                const verifiedCount = pipelineStages.filter((s) => s.status === 'verified').length;
                const naCount = pipelineStages.filter((s) => s.status === 'not_applicable').length;
                const allResolved =
                  verifiedCount > 0 &&
                  pipelineStages.every(
                    (s) => s.status === 'verified' || s.status === 'not_applicable',
                  );
                return (
                  <Badge
                    tone={allResolved ? 'success' : 'neutral'}
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {naCount > 0 && allResolved
                      ? `${verifiedCount} verified · ${naCount} N/A`
                      : `${verifiedCount} of ${pipelineStages.length} verified`}
                  </Badge>
                );
              })()}
            </div>

            <ol aria-label="Startup recovery pipeline stages" className="space-y-0">
              {pipelineStages.map((s, idx) => {
                const meta = PIPELINE_STAGE_META[s.stage];
                const tone = toneForStage(s.status);
                const isLast = idx === pipelineStages.length - 1;
                return (
                  <li
                    key={s.stage}
                    className="relative flex min-w-0 items-start gap-3 pb-3 last:pb-0"
                  >
                    {!isLast ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute top-8 bottom-0 left-[0.9375rem] w-px',
                          s.status === 'verified' ? 'bg-[var(--success)]/40' : 'bg-[var(--border)]',
                        )}
                      />
                    ) : null}
                    <span
                      className={cn(
                        'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border text-[var(--foreground-muted)]',
                        s.status === 'verified'
                          ? 'border-[var(--success)]/40 bg-[var(--success-soft)]/25 text-[var(--success)]'
                          : s.status === 'failed'
                            ? 'border-[var(--danger)]/40 bg-[var(--danger-bg)]/40 text-[var(--danger)]'
                            : s.status === 'running' || s.status === 'blocked'
                              ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)]/25 text-[var(--warning)]'
                              : 'border-[var(--border)] bg-[var(--surface-elevated)]',
                      )}
                    >
                      <Icon name={meta.icon} size={14} />
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/20 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs font-semibold text-[var(--foreground)]">
                            {meta.title}
                          </span>
                          <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {String(idx + 1).padStart(2, '0')} · {s.stage}
                          </span>
                        </div>
                        <p className="text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)] text-pretty">
                          {s.stage === 'checkpoint' && s.status === 'not_applicable'
                            ? `${s.detail} Isolated crash lab runs without a pull-sync cursor.`
                            : s.detail}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                        {s.durationMs > 0 ? (
                          <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
                            {s.durationMs} ms
                          </span>
                        ) : null}
                        <Badge tone={tone} size="compact" className="whitespace-nowrap">
                          {s.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </TabsContent>

        {/* EXECUTION JOURNAL TAB */}
        <TabsContent value="journal" className="min-w-0 space-y-3">
          <div className="min-w-0 sm:max-w-sm">
            <SearchInput
              value={journalFilter}
              onChange={(e) => setJournalFilter(e.target.value)}
              onClear={() => setJournalFilter('')}
              placeholder="Filter by event, correlation, or op ID…"
              aria-label="Filter execution journal"
            />
          </div>

          {filteredJournal.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8">
              <EmptyState
                icon="activity"
                title="No journal entries yet"
                description='Run "Restart and recover" in the Overview tab to inspect real CrashRecoveryEngine journal output.'
              />
            </Card>
          ) : (
            <>
              <div className="grid gap-2.5 lg:hidden">
                {filteredJournal.map((entry) => {
                  const isSuccess = entry.eventType.includes('completed');
                  return (
                    <Card
                      key={`${entry.executionSessionId}-${entry.eventSequence}`}
                      className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'size-1.5 shrink-0 rounded-full',
                                isSuccess ? 'bg-[var(--success)]' : 'bg-[var(--info)]',
                              )}
                            />
                            <span className="truncate font-semibold text-[var(--foreground)]">
                              {formatJournalTitle(entry.eventType)}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {entry.eventType}
                          </p>
                        </div>
                        <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                          #{entry.eventSequence}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border)]/60 pt-2 text-[0.6875rem]">
                        <span className="font-mono text-[var(--foreground-muted)]">
                          {entry.previousState ?? '—'} → {entry.nextState ?? '—'}
                        </span>
                        <span className="font-mono text-[var(--foreground-subtle)]">
                          {entry.executionSessionId}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Seq</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead>Durability</TableHead>
                      <TableHead>Transition</TableHead>
                      <TableHead>Session</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredJournal.map((entry) => (
                      <TableRow key={`${entry.executionSessionId}-${entry.eventSequence}`}>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {entry.eventSequence}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{entry.eventType}</TableCell>
                        <TableCell className="text-xs">{entry.durabilityClass}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {entry.previousState ?? '—'} → {entry.nextState ?? '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {entry.executionSessionId}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        {/* WORKER & INTEGRITY TAB */}
        <TabsContent value="worker" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Worker supervisor
                </h2>
                <Badge tone={workerTone} size="compact" className="shrink-0 whitespace-nowrap">
                  {workerSnap.state.replace(/_/g, ' ')}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-[var(--foreground-muted)] text-pretty">
                Generation-tagged lifecycle with bounded restart budget.
              </p>
            </div>
            <div className="grid gap-x-8 gap-y-0 lg:grid-cols-2">
              <KeyValueList
                items={[
                  {
                    label: 'Execution generation',
                    value: String(workerSnap.executionGeneration),
                    mono: true,
                  },
                  { label: 'Database scope', value: workerSnap.databaseScope, mono: true },
                  {
                    label: 'Restart attempts',
                    value: `${workerSnap.restartAttempts} / ${workerSnap.maxRestartAttempts}`,
                    mono: true,
                  },
                ]}
              />
              <KeyValueList
                items={[
                  {
                    label: 'Stale responses rejected',
                    value: String(workerSnap.staleResponsesRejected),
                    mono: true,
                  },
                  {
                    label: 'Last error code',
                    value: workerSnap.lastErrorCode ?? 'none',
                    mono: true,
                  },
                  {
                    label: 'Recovery eligible',
                    value: String(workerSnap.recoveryEligible),
                    mono: true,
                  },
                ]}
              />
            </div>
          </Card>

          <div className="grid gap-2.5 lg:hidden">
            {[
              {
                title: 'Quick integrity check',
                check: 'PRAGMA quick_check',
                status: 'Not checked',
                tone: 'neutral' as const,
                scope: 'Run via Local Storage',
              },
              {
                title: 'Foreign-key check',
                check: 'PRAGMA foreign_key_check',
                status: 'Not checked',
                tone: 'neutral' as const,
                scope: 'Run via Local Storage',
              },
              {
                title: 'Background worker recovery',
                check: 'OPFS background worker recovery',
                status: 'unsupported',
                tone: 'warning' as const,
                scope: 'Requires OPFS + COOP/COEP headers',
              },
            ].map((item) => (
              <Card
                key={item.check}
                className="min-w-0 space-y-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
              >
                <div className="flex flex-nowrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-semibold text-[var(--foreground)]">{item.title}</p>
                    <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {item.check}
                    </p>
                  </div>
                  <Badge tone={item.tone} size="compact" className="shrink-0 whitespace-nowrap">
                    {item.status}
                  </Badge>
                </div>
                <p className="text-[0.6875rem] text-[var(--foreground-muted)]">{item.scope}</p>
              </Card>
            ))}
          </div>

          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Check</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Scope</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-mono text-xs">PRAGMA quick_check</TableCell>
                  <TableCell>
                    <Badge tone="neutral" size="compact">
                      not_checked
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">Run via Local Storage / Node adapter</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">PRAGMA foreign_key_check</TableCell>
                  <TableCell>
                    <Badge tone="neutral" size="compact">
                      not_checked
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">Run via Local Storage / Node adapter</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-mono text-xs">
                    OPFS background worker recovery
                  </TableCell>
                  <TableCell>
                    <Badge tone="warning" size="compact">
                      unsupported
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    Requires browser OPFS + COOP/COEP headers
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* BACKOFF LABORATORY TAB */}
        <TabsContent value="backoff" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Jitter</p>
                <p className="font-mono font-semibold text-[var(--foreground)]">{jitter}</p>
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Total wait</p>
                <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {(totalWaitMs / 1000).toFixed(2)}s
                </p>
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Longest</p>
                <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  {(longestWaitMs / 1000).toFixed(2)}s
                </p>
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Deterministic</p>
                <p className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                  Seed: #{seed}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <Button
                size="sm"
                variant="secondary"
                className="w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={() => setConfigOpen(true)}
              >
                <Icon name="settings" size={13} />
                Configure
              </Button>
              <Button
                size="sm"
                className="w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={() => setSeed((s) => s + 1)}
              >
                Resample
              </Button>
            </div>
          </Card>

          <div className="grid gap-2 lg:hidden">
            {previewRows.map((row) => {
              const barPct =
                longestWaitMs > 0 ? Math.max(4, Math.round((row.sampledDelayMs / longestWaitMs) * 100)) : 0;
              return (
                <Card
                  key={row.attempt}
                  className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                >
                  <div className="flex flex-nowrap items-center justify-between gap-2">
                    <span className="font-semibold whitespace-nowrap text-[var(--foreground)]">
                      Attempt #{row.attempt}
                    </span>
                    <span className="font-mono font-semibold whitespace-nowrap text-[var(--foreground)] tabular-nums">
                      {(row.sampledDelayMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                    <div
                      className="h-full rounded-full bg-[var(--foreground-muted)]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[0.6875rem] text-[var(--foreground-subtle)]">
                    <span>Capped backoff</span>
                    <span className="font-mono tabular-nums">
                      {(row.cappedDelayMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          <div className="hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Attempt</TableHead>
                  <TableHead>Capped backoff</TableHead>
                  <TableHead>Sampled delay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewRows.map((row) => (
                  <TableRow key={row.attempt}>
                    <TableCell className="font-mono text-xs tabular-nums">{row.attempt}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {(row.cappedDelayMs / 1000).toFixed(2)}s
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {(row.sampledDelayMs / 1000).toFixed(2)}s
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* CIRCUIT BREAKERS TAB */}
        <TabsContent value="circuits" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Push transport breaker
                </h2>
                <Badge tone={circuitTone} size="compact">
                  Circuit: {circuitSnap.state}
                </Badge>
              </div>
              <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                threshold 5 · 2 probes
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button
                size="sm"
                variant="secondary"
                className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={handleInjectFailure}
              >
                Inject failure
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={handleRecordSuccess}
              >
                Record success
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Simulate cooldown expiry"
                className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={handleExpireCooldown}
              >
                <span className="sm:hidden">Cooldown</span>
                <span className="hidden sm:inline">Simulate cooldown expiry</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={handleResetCircuit}
              >
                Reset
              </Button>
            </div>

            <KeyValueList
              items={[
                { label: 'State', value: circuitSnap.state, mono: true },
                {
                  label: 'Recent service failures',
                  value: String(circuitSnap.recentFailures),
                  mono: true,
                },
                {
                  label: 'Half-open probe successes',
                  value: String(circuitSnap.probeSuccesses),
                  mono: true,
                },
                { label: 'Blocked requests', value: String(circuitSnap.blockedCount), mono: true },
              ]}
            />

            {circuitSnap.transitions.length > 0 ? (
              <ul className="space-y-1 border-t border-[var(--border)]/70 pt-3 font-mono text-xs text-[var(--foreground-muted)]">
                {circuitSnap.transitions.map((t, idx) => (
                  <li key={`${t.atMs}-${idx}`}>
                    {t.from} → {t.to}: {t.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-[var(--border)]/70 pt-3 text-xs text-[var(--foreground-muted)]">
                Circuit initialized closed. Validation errors and revision conflicts never trip
                service circuits.
              </p>
            )}
          </Card>
        </TabsContent>

        {/* ACTIVE POLICIES TAB */}
        <TabsContent value="policies" className="min-w-0">
          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Default retry &amp; recovery policy
              </h2>
              <Badge tone="neutral" size="compact">
                {DEFAULT_RETRY_POLICY.version}
              </Badge>
            </div>
            <div className="grid gap-x-8 gap-y-0 lg:grid-cols-2">
              <KeyValueList
                items={[
                  {
                    label: 'Base delay',
                    value: `${DEFAULT_RETRY_POLICY.baseDelayMs} ms`,
                    mono: true,
                  },
                  { label: 'Multiplier', value: `${DEFAULT_RETRY_POLICY.multiplier}×`, mono: true },
                  {
                    label: 'Max delay',
                    value: `${DEFAULT_RETRY_POLICY.maxDelayMs} ms`,
                    mono: true,
                  },
                  {
                    label: 'Max attempts',
                    value: String(DEFAULT_RETRY_POLICY.maxAttempts),
                    mono: true,
                  },
                ]}
              />
              <KeyValueList
                items={[
                  {
                    label: 'Max elapsed window',
                    value: `${DEFAULT_RETRY_POLICY.maxElapsedMs / 60_000} min`,
                    mono: true,
                  },
                  { label: 'Default jitter', value: DEFAULT_RETRY_POLICY.jitter, mono: true },
                  { label: 'Offline waiting', value: 'Does not consume budget (RET-018)' },
                  {
                    label: 'Automatic DB reset',
                    value: 'Prohibited without authorization (REC-018)',
                  },
                ]}
              />
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Backoff Configuration Sheet */}
      <Sheet open={configOpen} onOpenChange={setConfigOpen}>
        <SheetContent
          side="right"
          title="Configure backoff preview"
          description="Mathematical preview only — never mutates active project retry policies."
          className="w-full max-w-md"
          footer={
            <div className="flex w-full justify-end">
              <Button size="sm" onClick={() => setConfigOpen(false)}>
                Done
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <FormField>
              <FieldLabel htmlFor="rec-jitter">Jitter strategy</FieldLabel>
              <Select
                id="rec-jitter"
                value={jitter}
                onValueChange={(v) => setJitter(v as JitterStrategy)}
                options={JITTER_OPTIONS}
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField>
                <FieldLabel htmlFor="rec-base">Base delay (ms)</FieldLabel>
                <Input
                  id="rec-base"
                  type="number"
                  value={baseDelayMs}
                  onChange={(e) => setBaseDelayMs(e.target.value)}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="rec-mult">Multiplier</FieldLabel>
                <Input
                  id="rec-mult"
                  type="number"
                  step="0.5"
                  value={multiplier}
                  onChange={(e) => setMultiplier(e.target.value)}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="rec-max">Max delay (ms)</FieldLabel>
                <Input
                  id="rec-max"
                  type="number"
                  value={maxDelayMs}
                  onChange={(e) => setMaxDelayMs(e.target.value)}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="rec-attempts">Attempts</FieldLabel>
                <Input
                  id="rec-attempts"
                  type="number"
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                />
              </FormField>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </PageLayout>
  );
}
