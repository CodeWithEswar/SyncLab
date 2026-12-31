import { useMemo, useRef, useState } from 'react';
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
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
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

const CRASH_STEPS: readonly { readonly id: CrashStep; readonly label: string }[] = [
  { id: 'persisted', label: 'Operation persisted' },
  { id: 'claimed', label: 'Execution claimed' },
  { id: 'submitted', label: 'Request submitted' },
  { id: 'server_committed', label: 'Server committed' },
  { id: 'receipt_received', label: 'Receipt received' },
  { id: 'local_acked', label: 'Local ACK committed' },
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

export default function RecoveryStudioPage() {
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
  };

  const handleRestartAndRecover = async () => {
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

  const circuitTone =
    circuitSnap.state === 'closed'
      ? 'success'
      : circuitSnap.state === 'half_open'
        ? 'warning'
        : 'danger';

  const workerTone =
    workerSnap.state === 'ready' ? 'success' : workerSnap.state === 'failed' ? 'danger' : 'warning';

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Recovery & Reliability Studio"
        description="Inspect retry policies, backoff/jitter curves, circuit breakers, crash recovery pipelines, execution journal evidence, and bounded worker supervision."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Interactive laboratory</Badge>
            <Badge tone={circuitTone}>Circuit: {circuitSnap.state}</Badge>
            <Badge tone={workerTone}>Worker: {workerSnap.state}</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Browser background & storage limitations (RET-027, REC-029)"
        description="Hidden tabs throttle timers, closed tabs halt JavaScript execution, and local unsynchronized data cannot be guaranteed after storage eviction or physical device loss. All labs below invoke the real @synclab/algorithms, @synclab/core, and @synclab/sqlite-adapter engines in-memory without claiming live cloud telemetry."
      />

      <Tabs defaultValue="reliability">
        <TabsList>
          <TabsTrigger value="reliability">Crash Recovery Lab</TabsTrigger>
          <TabsTrigger value="journal">Execution Journal</TabsTrigger>
          <TabsTrigger value="worker">Worker & Integrity</TabsTrigger>
          <TabsTrigger value="backoff">Backoff Laboratory</TabsTrigger>
          <TabsTrigger value="circuits">Circuit Breakers</TabsTrigger>
          <TabsTrigger value="policies">Active Policies</TabsTrigger>
        </TabsList>

        <TabsContent value="reliability" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ContentPanel>
              <PanelBody className="space-y-1">
                <p className="text-xs text-[var(--foreground-muted)]">Recovery readiness</p>
                <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                  {recoveryReadiness}
                </p>
              </PanelBody>
            </ContentPanel>
            <ContentPanel>
              <PanelBody className="space-y-1">
                <p className="text-xs text-[var(--foreground-muted)]">Server effects (OP-001)</p>
                <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                  {serverEffects}
                </p>
              </PanelBody>
            </ContentPanel>
            <ContentPanel>
              <PanelBody className="space-y-1">
                <p className="text-xs text-[var(--foreground-muted)]">Local ACK committed</p>
                <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                  {localAcks}
                </p>
              </PanelBody>
            </ContentPanel>
            <ContentPanel>
              <PanelBody className="space-y-1">
                <p className="text-xs text-[var(--foreground-muted)]">Recoveries executed</p>
                <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                  {recoveriesCount}
                </p>
              </PanelBody>
            </ContentPanel>
          </div>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Interactive Crash Laboratory (advance to &ldquo;Server committed&rdquo;, inject
                crash, then restart &amp; recover)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={handleAdvanceCrashStep}
                  disabled={crashed || crashStepIndex >= CRASH_STEPS.length - 1}
                >
                  Next execution step
                </Button>
                <Button size="sm" variant="outline" onClick={handleInjectCrash} disabled={crashed}>
                  Inject crash
                </Button>
                <Button size="sm" variant="outline" onClick={() => void handleRestartAndRecover()}>
                  Restart and recover
                </Button>
                <Button size="sm" variant="ghost" onClick={handleResetCrashLab}>
                  Reset laboratory
                </Button>
              </div>
              <ol
                aria-label="Crash laboratory execution steps"
                className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
              >
                {CRASH_STEPS.map((step, idx) => {
                  const isCurrent = idx === crashStepIndex;
                  const completed = idx < crashStepIndex || localAcks === 1;
                  return (
                    <li
                      key={step.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                    >
                      <span className="text-[var(--foreground)]">{step.label}</span>
                      <Badge
                        tone={
                          crashed && isCurrent
                            ? 'danger'
                            : completed
                              ? 'success'
                              : isCurrent
                                ? 'warning'
                                : 'neutral'
                        }
                      >
                        {crashed && isCurrent
                          ? 'crashed'
                          : completed
                            ? 'done'
                            : isCurrent
                              ? 'current'
                              : 'pending'}
                      </Badge>
                    </li>
                  );
                })}
              </ol>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Recovery pipeline stages (actual CrashRecoveryEngine output)
              </span>
            </PanelHeader>
            <PanelBody>
              <ol
                aria-label="Startup recovery pipeline stages"
                className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
              >
                {pipelineStages.map((s) => (
                  <li
                    key={s.stage}
                    className="space-y-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-[var(--foreground)]">
                        {s.stage}
                      </span>
                      <Badge tone={toneForStage(s.status)}>{s.status}</Badge>
                    </div>
                    <p className="text-[var(--foreground-muted)]">{s.detail}</p>
                  </li>
                ))}
              </ol>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="journal" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Execution journal entries ({filteredJournal.length}) — sensitive keys automatically
                redacted (REC-024)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <FormField>
                <FieldLabel htmlFor="jrn-filter">Filter by event, correlation, or op ID</FieldLabel>
                <Input
                  id="jrn-filter"
                  value={journalFilter}
                  onChange={(e) => setJournalFilter(e.target.value)}
                  placeholder="e.g. recovery_completed or receipt_verified"
                />
              </FormField>
              {filteredJournal.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  No journal entries recorded yet. Run &ldquo;Restart and recover&rdquo; in the
                  Crash Recovery Lab tab to inspect live journal output.
                </p>
              ) : (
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
                        <TableCell className="font-mono text-xs">{entry.eventSequence}</TableCell>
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
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="worker" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Bounded Worker Supervisor (generation-tagged, REC-010 &amp; REC-022)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <KeyValueList
                items={[
                  { label: 'Lifecycle state', value: workerSnap.state, mono: true },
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
                ]}
              />
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Integrity diagnostic statuses (explicit — no artificial health score)
              </span>
            </PanelHeader>
            <PanelBody>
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
                      <Badge tone="neutral">not_checked</Badge>
                    </TableCell>
                    <TableCell className="text-xs">Run via Local Storage / Node adapter</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">PRAGMA foreign_key_check</TableCell>
                    <TableCell>
                      <Badge tone="neutral">not_checked</Badge>
                    </TableCell>
                    <TableCell className="text-xs">Run via Local Storage / Node adapter</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">
                      OPFS background worker recovery
                    </TableCell>
                    <TableCell>
                      <Badge tone="warning">unsupported</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      Requires browser OPFS + COOP/COEP headers
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="backoff" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Configure seeded mathematical preview (does not mutate active policies)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FormField>
                  <FieldLabel htmlFor="rec-jitter">Jitter strategy</FieldLabel>
                  <Select
                    id="rec-jitter"
                    value={jitter}
                    onValueChange={(v) => setJitter(v as JitterStrategy)}
                    options={JITTER_OPTIONS}
                  />
                </FormField>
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 font-mono text-xs text-[var(--foreground-muted)]">
                  <span>Total wait: {(totalWaitMs / 1000).toFixed(2)}s</span>
                  <span>Longest sample: {(longestWaitMs / 1000).toFixed(2)}s</span>
                  <span>Seed: #{seed}</span>
                </div>
                <Button size="sm" variant="outline" onClick={() => setSeed((s) => s + 1)}>
                  Resample
                </Button>
              </div>
            </PanelBody>
          </ContentPanel>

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
                  <TableCell className="font-mono text-xs">{row.attempt}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {(row.cappedDelayMs / 1000).toFixed(2)}s
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {(row.sampledDelayMs / 1000).toFixed(2)}s
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="circuits" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Interactive Circuit Breaker (`push-transport`, threshold 5, 2 recovery probes)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={handleInjectFailure}>
                  Inject failure
                </Button>
                <Button size="sm" variant="outline" onClick={handleRecordSuccess}>
                  Record success
                </Button>
                <Button size="sm" variant="outline" onClick={handleExpireCooldown}>
                  Simulate cooldown expiry
                </Button>
                <Button size="sm" variant="ghost" onClick={handleResetCircuit}>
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
                  {
                    label: 'Blocked requests',
                    value: String(circuitSnap.blockedCount),
                    mono: true,
                  },
                ]}
              />
              {circuitSnap.transitions.length > 0 ? (
                <ul className="space-y-1 font-mono text-xs text-[var(--foreground-muted)]">
                  {circuitSnap.transitions.map((t, idx) => (
                    <li key={`${t.atMs}-${idx}`}>
                      {t.from} → {t.to}: {t.reason}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Circuit initialized in closed state. Validation errors and revision conflicts
                  never trip service circuits.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="policies">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Default versioned retry &amp; recovery policies (`{DEFAULT_RETRY_POLICY.version}`)
              </span>
            </PanelHeader>
            <PanelBody>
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
                  {
                    label: 'Max elapsed window',
                    value: `${DEFAULT_RETRY_POLICY.maxElapsedMs / 60_000} min`,
                    mono: true,
                  },
                  { label: 'Default jitter', value: DEFAULT_RETRY_POLICY.jitter, mono: true },
                  { label: 'Offline waiting', value: 'Does not consume attempt budget (RET-018)' },
                  {
                    label: 'Unknown outcomes',
                    value: 'Reconciled via server receipt idempotency (RET-005, REC-007)',
                  },
                  {
                    label: 'Automatic DB reset',
                    value: 'Prohibited — explicit authorization required (REC-018)',
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
