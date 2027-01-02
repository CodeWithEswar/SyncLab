import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import {
  ChaosExperimentRunner,
  FLAGSHIP_PROJECT_ID,
  FLAGSHIP_SCENARIOS,
  FLAGSHIP_WORKSPACE_ID,
  compileChaosScenario,
  type ChaosScenarioV1,
  type CompiledExecutionPlan,
  type ExperimentReport,
} from '@synclab/core';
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
  Tooltip,
  cn,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { DeviceArtwork } from '../devices/DeviceArtwork';
import { useDeviceRegistry } from '../devices/registry';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { fetchProjectDeviceOptions } from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import { apiRequest, type ProjectDto, type WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { ChaosConfigSheet, type ChaosConfigDraft } from './ChaosConfigSheet';
import { executeChaosScenario, type ChaosExecutionSummary } from './chaos-executor';

type ChaosAction = ChaosScenarioV1['actions'][number];
type ChaosMode = 'lab' | 'project';
type ChaosTab = 'timeline' | 'assertions' | 'safety' | 'results';

const LAST_CHAOS_PROJECT_KEY = 'synclab.chaos.lastProject.v1';

function readLastChaosProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_CHAOS_PROJECT_KEY);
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

function writeLastChaosProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_CHAOS_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

function verdictTone(verdict: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (verdict === 'passed') return 'success';
  if (verdict === 'failed') return 'danger';
  if (verdict === 'inconclusive' || verdict === 'cancelled') return 'warning';
  return 'info';
}

function actionIcon(kind: string): SyncLabIconName {
  if (kind.includes('checkpoint')) return 'database';
  if (kind.includes('blackout')) return 'networkOff';
  if (kind.includes('latency')) return 'clock';
  if (kind.includes('restore')) return 'network';
  if (kind.includes('workload')) return 'queue';
  if (kind.includes('sync')) return 'syncArrows';
  if (kind.includes('assert')) return 'shield';
  return 'chaos';
}

function actionTone(
  kind: string,
  executed: boolean,
  cancelled: boolean,
): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (cancelled) return 'warning';
  if (executed) return 'success';
  if (kind.includes('blackout')) return 'danger';
  if (kind.includes('latency')) return 'warning';
  if (kind.includes('restore')) return 'info';
  return 'neutral';
}

function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '00:00';
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Chaos Studio — responsive, project-aware chaos engineering environment.
 *
 * Reuses @synclab/core's ChaosExperimentRunner, compileChaosScenario, overlay manager,
 * and evidence-based assertion engine. Honestly surfaces that authoritative PostgreSQL
 * experiment report persistence is `not_enabled_live` on the API server until Phase 24
 * migrations are pushed live.
 */
export default function ChaosStudioPage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { accessMode, getAccessToken } = useAuth();
  const isAuth = accessMode === 'authenticated';
  const registry = useDeviceRegistry();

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
    const last = readLastChaosProject();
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
    const last = readLastChaosProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects[0] ?? null;
  }, [activeWorkspace, isAuth, projectParam, projects]);

  const [mode, setMode] = useState<ChaosMode>('lab');
  const activeMode: ChaosMode = mode === 'project' && !isAuth ? 'lab' : mode;

  const projectDevicesQuery = useQuery({
    queryKey: ['chaos-project-devices', activeWorkspace?.id ?? '', activeProject?.id ?? ''],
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
  const projectDevices = useMemo(
    () => projectDevicesQuery.data ?? [],
    [projectDevicesQuery.data],
  );

  // Local device registry runtime control (for manual device isolation strip)
  const [target, setTarget] = useState('');
  const runtimeCandidates =
    registry.query.data?.devices.filter((d) => d.dimensions.runtime === 'running') ?? [];
  const selectedRuntimeDevice =
    runtimeCandidates.find((d) => d.identity.deviceId === target) ?? runtimeCandidates[0];

  const runnerRef = useRef<ChaosExperimentRunner>(new ChaosExperimentRunner());
  const [selectedId, setSelectedId] = useState(
    FLAGSHIP_SCENARIOS[0]?.scenarioId ?? 'scn-network-partition-challenge',
  );
  const [seedOverride, setSeedOverride] = useState<string | null>(null);
  const [selectedProjectDeviceIds, setSelectedProjectDeviceIds] = useState<readonly string[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [compiledPlan, setCompiledPlan] = useState<CompiledExecutionPlan | null>(null);
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [executionSummary, setExecutionSummary] = useState<ChaosExecutionSummary | null>(null);
  const [savingReport, setSavingReport] = useState(false);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);
  const [runHistory, setRunHistory] = useState<readonly ExperimentReport[]>([]);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'timeline' | 'table'>('timeline');
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [openStageId, setOpenStageId] = useState<string | null>(null);
  const [tab, setTab] = useState<ChaosTab>('timeline');
  const [configOpen, setConfigOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [planSheetOpen, setPlanSheetOpen] = useState(false);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);

  const scenario: ChaosScenarioV1 | undefined = useMemo(() => {
    const base = FLAGSHIP_SCENARIOS.find((s) => s.scenarioId === selectedId);
    if (!base) return undefined;
    return seedOverride ? { ...base, seed: seedOverride } : base;
  }, [seedOverride, selectedId]);

  const actions = useMemo(() => scenario?.actions ?? [], [scenario]);
  const totalStages = actions.length;
  const durationMs = Math.max(1000, scenario?.durationMs ?? 60_000);
  const progressPct = totalStages > 0 ? Math.round((stageIndex / totalStages) * 100) : 0;

  // Reset incompatible selections when project changes.
  useEffect(() => {
    setSelectedProjectDeviceIds([]);
    setOpenStageId(null);
  }, [activeProject?.id, activeWorkspace?.id]);

  const targetLanes = useMemo(() => {
    const unique = [...new Set(actions.map((a) => a.targetDeviceId))];
    return deviceFilter === 'all' ? unique : unique.filter((id) => id === deviceFilter);
  }, [actions, deviceFilter]);

  const filteredActions = useMemo(
    () =>
      deviceFilter === 'all' ? actions : actions.filter((a) => a.targetDeviceId === deviceFilter),
    [actions, deviceFilter],
  );

  const links = useMemo(() => {
    if (activeWorkspace && activeProject) {
      const base = `/w/${activeWorkspace.slug}/p/${activeProject.slug}`;
      const scopeQuery = `ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`;
      return {
        devices: `${base}/devices`,
        sync: `${base}/sync`,
        network: `/network?${scopeQuery}`,
        playground: `/playground?${scopeQuery}`,
        operations: `/operations?${scopeQuery}`,
      };
    }
    return {
      devices: '/devices',
      sync: '/sync',
      network: '/network',
      playground: '/playground',
      operations: '/operations',
    };
  }, [activeProject, activeWorkspace]);

  const ensureCompiled = async (scn: ChaosScenarioV1): Promise<CompiledExecutionPlan> => {
    const plan = await compileChaosScenario(scn, {
      authorizedDeviceIds: new Set(scn.targetDeviceIds),
      expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
      expectedProjectId: FLAGSHIP_PROJECT_ID,
    });
    setCompiledPlan(plan);
    return plan;
  };

  const handleCompileAndRun = async () => {
    if (!scenario || running) return;
    setRunning(true);
    setErrorMsg(null);
    setSavedReportId(null);
    try {
      const plan = await ensureCompiled(scenario);
      const runId = `run-${globalThis.crypto.randomUUID().slice(0, 8)}`;
      const summary = await executeChaosScenario(runnerRef.current, runId, scenario, plan);
      setElapsedMs(summary.executionMs);
      setStageIndex(plan.orderedActions.length);
      setReport(summary.report);
      setExecutionSummary(summary);
      setRunHistory((prev) => [summary.report, ...prev].slice(0, 15));
      notify({
        title: `Experiment ${summary.report.verdict}`,
        description: `${scenario.name} · ${summary.totalDispatches} dispatches, ${summary.duplicatesBlocked} duplicate(s) blocked.`,
        variant: summary.report.verdict === 'passed' ? 'success' : 'warning',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Scenario execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveReport = async () => {
    if (!report || !scenario || savingReport) return;
    if (!isAuth || !activeWorkspace?.id || !activeProject?.id) {
      notify({
        title: 'Project required',
        description: 'Select an authenticated workspace and project to persist reports to Supabase.',
        variant: 'info',
      });
      return;
    }
    setSavingReport(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in to save experiment reports.');
      const res = await apiRequest<{ runId: string; storageStatus: 'live' }>(
        apiBaseUrl,
        `/v1/projects/${encodeURIComponent(activeProject.id)}/experiments`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            scenarioId: scenario.scenarioId,
            scenarioRevision: scenario.revision,
            planFingerprint: report.planFingerprint,
            executionMode: report.executionMode,
            lifecycle: report.lifecycle,
            verdict: report.verdict,
            report: {
              runId: report.runId,
              scenarioName: report.scenarioName,
              hypothesis: report.hypothesis,
              totalDispatches: executionSummary?.totalDispatches ?? null,
              duplicatesBlocked: executionSummary?.duplicatesBlocked ?? null,
              unknownOutcomesRecovered: executionSummary?.unknownOutcomesRecovered ?? null,
              perReplicaBalances: executionSummary?.perReplicaBalances ?? null,
            },
            assertionResults: report.assertionResults.map((a) => ({
              assertionId: a.assertionId,
              type: a.type,
              severity: a.severity,
              status: a.status,
              expected: a.expected,
              actual: a.actual,
              reason: a.reason,
              evaluatedAt: a.evaluatedAt,
            })),
          }),
        },
      );
      setSavedReportId(res.runId);
      notify({
        title: 'Report saved to Supabase',
        description: `Stored under ${activeProject.name} with ${report.assertionResults.length} assertions.`,
        variant: 'success',
      });
    } catch (err) {
      notify({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save experiment report.',
        variant: 'error',
      });
    } finally {
      setSavingReport(false);
    }
  };

  const handleEmergencyStop = async () => {
    if (!scenario || stopping) return;
    setStopping(true);
    try {
      setErrorMsg(null);
      const plan = compiledPlan ?? (await ensureCompiled(scenario));
      const runId = `stop-${globalThis.crypto.randomUUID().slice(0, 8)}`;
      const res = runnerRef.current.emergencyStop(runId);
      const cancelledReport = runnerRef.current.finalizeReport({
        runId,
        scenarioName: scenario.name,
        hypothesis: scenario.hypothesis,
        plan,
        executionGeneration: res.nextGeneration,
        executedActionIds: plan.orderedActions.slice(0, stageIndex).map((a) => a.actionId),
        cancelledActionIds: plan.orderedActions.slice(stageIndex).map((a) => a.actionId),
        evidence: {
          coveredOperationCount: null,
          authoritativeEffectCount: null,
          lostTransactionCount: null,
          replicasConverged: null,
          finalInventoryValue: null,
          remainingFaultOverlayCount: 0,
        },
        cancelled: true,
        startedAt: new Date().toISOString(),
      });
      setReport(cancelledReport);
      setRunHistory((prev) => [cancelledReport, ...prev].slice(0, 15));
      setStopConfirmOpen(false);
      notify({
        title: 'Experiment cancelled',
        description: 'Experiment fault overlays cleared and pending operations preserved.',
        variant: 'warning',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Emergency stop failed.');
    } finally {
      setStopping(false);
    }
  };

  const handleExportReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chaos-report-${report.runId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyConfig = useCallback(
    (draft: ChaosConfigDraft) => {
      if (draft.scenarioId !== selectedId) {
        setSelectedId(draft.scenarioId);
        setStageIndex(0);
        setCompiledPlan(null);
        setReport(null);
        setElapsedMs(null);
        setDeviceFilter('all');
        setOpenStageId(null);
      }
      setSeedOverride(draft.seed.trim() || null);
      setSelectedProjectDeviceIds(draft.selectedDeviceIds);
      notify({
        title: 'Configuration updated',
        description: 'Draft experiment settings applied (unsaved in PostgreSQL).',
        variant: 'info',
      });
    },
    [notify, selectedId],
  );

  const cancelledSet = useMemo(
    () =>
      new Set(
        report?.verdict === 'cancelled' ? actions.slice(stageIndex).map((a) => a.actionId) : [],
      ),
    [actions, report?.verdict, stageIndex],
  );

  const assertionCounts = useMemo(() => {
    if (!report) {
      return { passed: 0, failed: 0, pending: 0, inconclusive: 0 };
    }
    return report.assertionResults.reduce(
      (acc, r) => {
        if (r.status === 'passed') acc.passed += 1;
        else if (r.status === 'failed') acc.failed += 1;
        else if (r.status === 'not-evaluated') acc.pending += 1;
        else acc.inconclusive += 1;
        return acc;
      },
      { passed: 0, failed: 0, pending: 0, inconclusive: 0 },
    );
  }, [report]);

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((durationMs * f) / 1000));

  const renderStagePopoverContent = (act: ChaosAction, executed: boolean, cancelled: boolean) => (
    <div className="space-y-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-[var(--foreground)]">{act.label}</p>
          <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">{act.kind}</p>
        </div>
        <Badge tone={actionTone(act.kind, executed, cancelled)} size="compact" className="shrink-0">
          {cancelled ? 'cancelled' : executed ? 'executed' : 'scheduled'}
        </Badge>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-[var(--border)]/70 pt-2">
        <dt className="text-[var(--foreground-subtle)]">Target</dt>
        <dd className="text-right font-mono text-[var(--foreground)]">{act.targetDeviceId}</dd>
        <dt className="text-[var(--foreground-subtle)]">Offset</dt>
        <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
          {act.startOffsetMs / 1000}s
          {act.durationMs ? ` (${act.durationMs / 1000}s dur)` : ''}
        </dd>
        <dt className="text-[var(--foreground-subtle)]">Dependencies</dt>
        <dd className="text-right font-mono text-[var(--foreground)]">
          {act.dependsOn.length > 0 ? act.dependsOn.join(', ') : 'None'}
        </dd>
      </dl>
      <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)]/70 pt-2">
        <Button
          size="compact"
          variant="secondary"
          className="w-full justify-center whitespace-nowrap"
          onClick={() => {
            setOpenStageId(null);
            void navigate(links.operations);
          }}
        >
          Operations
        </Button>
        <Button
          size="compact"
          variant="secondary"
          className="w-full justify-center whitespace-nowrap"
          onClick={() => {
            setOpenStageId(null);
            void navigate(links.network);
          }}
        >
          Network
        </Button>
      </div>
    </div>
  );

  const technicalInfoPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label="Experiment technical details"
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5"
        >
          <Icon name="shield" size={15} className="text-[var(--foreground-muted)]" />
          <span className="hidden text-xs font-medium whitespace-nowrap sm:inline">
            Simulation
          </span>
          <Icon name="info" size={13} className="hidden text-[var(--foreground-subtle)] sm:inline" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] space-y-2.5 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" size="compact">
            Isolated simulation
          </Badge>
          <Badge tone="neutral" size="compact">
            CHAOS-001 · 019 · 025
          </Badge>
        </div>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          Runs deterministic plans compiled via DependencyGraph + Kahn topological sort. Missing
          evidence returns inconclusive — never silently marked passed. Experiment report storage is
          currently <code className="font-mono">not_enabled_live</code> on the API server.
        </p>
        {scenario ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2">
            <dt className="text-[var(--foreground-subtle)]">Seed</dt>
            <dd className="text-right font-mono text-[var(--foreground)]">{scenario.seed}</dd>
            <dt className="text-[var(--foreground-subtle)]">Revision</dt>
            <dd className="text-right font-mono text-[var(--foreground)]">v{scenario.revision}</dd>
            <dt className="text-[var(--foreground-subtle)]">Fingerprint</dt>
            <dd className="truncate text-right font-mono text-[var(--foreground)]">
              {compiledPlan ? compiledPlan.planFingerprint.slice(0, 14) : 'uncompiled'}
            </dd>
          </dl>
        ) : null}
      </PopoverContent>
    </Popover>
  );

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Chaos Studio"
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
                  writeLastChaosProject(ws.slug, proj.slug);
                  setSelectorWsSlug(ws.slug);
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

            <Button
              size="sm"
              variant="secondary"
              onClick={() => setHistoryOpen(true)}
              aria-label="Experiment history"
              className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
            >
              <Icon name="clock" size={14} />
              <span className="hidden text-xs sm:inline">History</span>
            </Button>

            <ContextualHelpButton
              articleId="studio-playground"
              troubleshootingArticleId="troubleshoot-realtime"
              label="Chaos Studio help"
            />
          </div>
        }
      />

      {errorMsg ? <Alert tone="danger" title="Experiment error" description={errorMsg} /> : null}

      {/* Manual registered-device transport fault strip (only when local runtime is available) */}
      {selectedRuntimeDevice && registry.can('device:isolate') && !registry.query.isError ? (
        <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-9 w-11 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 p-0.5">
              <DeviceArtwork profile={selectedRuntimeDevice.config.profile} className="h-7 w-9" />
            </div>
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <Select
                aria-label="Transport fault target"
                value={selectedRuntimeDevice.identity.deviceId}
                onValueChange={setTarget}
                options={runtimeCandidates.map((d) => ({
                  value: d.identity.deviceId,
                  label: `${d.config.displayName} · ${d.dimensions.transport}`,
                }))}
              />
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="w-full justify-center whitespace-nowrap sm:w-auto"
            onClick={() => {
              const manager = registry.query.data?.manager;
              if (!manager) return;
              try {
                const id = selectedRuntimeDevice.identity.deviceId;
                if (manager.getDevice(id)?.dimensions.transport === 'isolated')
                  manager.enableTransport(id);
                else manager.isolateTransport(id);
                registry.refresh();
                setErrorMsg(null);
              } catch (e) {
                setErrorMsg(e instanceof Error ? e.message : 'Fault could not be applied.');
              }
            }}
          >
            <Icon
              name={
                selectedRuntimeDevice.dimensions.transport === 'isolated' ? 'network' : 'warning'
              }
              size={13}
            />
            {selectedRuntimeDevice.dimensions.transport === 'isolated'
              ? 'Restore transport'
              : 'Isolate transport'}
          </Button>
        </Card>
      ) : null}

      {/* Compact Experiment Summary Card (progressive disclosure) */}
      {scenario ? (() => {
        const targetCount =
          activeMode === 'project' && selectedProjectDeviceIds.length > 0
            ? selectedProjectDeviceIds.length
            : scenario.targetDeviceIds.length;
        const scopeLabel =
          activeMode === 'project' && activeProject ? activeProject.name : 'Isolated lab';
        return (
          <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 lg:flex-nowrap lg:items-center">
              <div className="order-1 flex min-w-0 flex-1 items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
                  <Icon name="chaos" size={18} />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2 className="min-w-0 truncate text-base font-semibold text-[var(--foreground)]">
                      {scenario.name}
                    </h2>
                    {report ? (
                      <Badge tone={verdictTone(report.verdict)} size="compact" className="shrink-0">
                        Verdict: {report.verdict}
                      </Badge>
                    ) : (
                      <Badge tone="neutral" size="compact" className="shrink-0">
                        Ready to execute
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--foreground-muted)]">
                    <span className="whitespace-nowrap">{scopeLabel}</span>
                    <span aria-hidden="true" className="text-[var(--foreground-subtle)]">
                      ·
                    </span>
                    <span className="whitespace-nowrap">
                      {targetCount} {targetCount === 1 ? 'device' : 'devices'}
                    </span>
                    <span aria-hidden="true" className="text-[var(--foreground-subtle)]">
                      ·
                    </span>
                    <span className="whitespace-nowrap">
                      {totalStages} {totalStages === 1 ? 'stage' : 'stages'}
                    </span>
                    <span aria-hidden="true" className="text-[var(--foreground-subtle)]">
                      ·
                    </span>
                    <span className="font-mono whitespace-nowrap tabular-nums">
                      {Math.round(durationMs / 1000)}s
                    </span>
                  </div>
                </div>
              </div>

              <div className="order-3 grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-nowrap sm:items-center lg:order-2 lg:shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfigOpen(true)}
                  className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                >
                  <Icon name="settings" size={14} />
                  <span className="truncate">Configure</span>
                </Button>
                <Button
                  size="sm"
                  loading={running}
                  loadingText="Running…"
                  aria-label="Compile & run experiment"
                  onClick={() => void handleCompileAndRun()}
                  className="min-w-0 w-full justify-center whitespace-nowrap sm:w-auto"
                >
                  <Icon name="play" size={13} />
                  <span className="truncate sm:hidden">Run</span>
                  <span className="hidden truncate sm:inline">Compile &amp; run experiment</span>
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setStopConfirmOpen(true)}
                  className="col-span-2 min-w-0 w-full justify-center whitespace-nowrap sm:col-span-1 sm:w-auto"
                >
                  <Icon name="close" size={13} />
                  <span className="truncate">Emergency stop</span>
                </Button>
              </div>

              <div className="order-2 shrink-0 lg:order-3">
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label="Experiment actions"
                      className="size-9 min-h-0 shrink-0 rounded-full p-0"
                    >
                      <Icon name="more" size={15} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuItem onSelect={() => setTab('safety')}>
                      <Icon name="shield" size={14} />
                      View hypothesis &amp; safety
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={!compiledPlan}
                      onSelect={() => setPlanSheetOpen(true)}
                    >
                      <Icon name="code" size={14} />
                      View compiled plan
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={!report} onSelect={handleExportReport}>
                      <Icon name="download" size={14} />
                      Export report (JSON)
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => {
                        setStageIndex(0);
                        setCompiledPlan(null);
                        setReport(null);
                        setElapsedMs(null);
                        setOpenStageId(null);
                      }}
                    >
                      <Icon name="refresh" size={14} />
                      Reset experiment
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void navigate(links.playground)}>
                      <Icon name="topology" size={14} />
                      Open Network Playground
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void navigate(links.network)}>
                      <Icon name="network" size={14} />
                      Open Network Conditions
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void navigate(links.operations)}>
                      <Icon name="activity" size={14} />
                      Open Operations
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </Card>
        );
      })() : null}

      {/* 4 operational execution metrics (no giant uncompiled fingerprint card) */}
      {scenario ? (
        <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
            <span className="truncate text-xs text-[var(--foreground-muted)]">
              Experiment progress
            </span>
            <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:text-2xl">
              {stageIndex}
              <span className="text-sm font-normal text-[var(--foreground-muted)]">
                {' '}
                / {totalStages}
              </span>
            </span>
            <Progress value={progressPct} max={100} label="Scenario stage progress" />
          </Card>

          <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
            <span className="truncate text-xs text-[var(--foreground-muted)]">Target devices</span>
            <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:text-2xl">
              {activeMode === 'project' && selectedProjectDeviceIds.length > 0
                ? selectedProjectDeviceIds.length
                : scenario.targetDeviceIds.length}
            </span>
            <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
              {activeMode === 'project' ? 'Project scope' : 'Lab replicas'}
            </span>
          </Card>

          <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
            <span className="truncate text-xs text-[var(--foreground-muted)]">
              Recovery assertions
            </span>
            <span className="truncate font-mono text-lg font-bold text-[var(--foreground)] tabular-nums sm:text-xl">
              {report
                ? `${assertionCounts.passed} / ${report.assertionResults.length}`
                : 'Not evaluated'}
            </span>
            <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
              {report
                ? assertionCounts.failed > 0
                  ? `${assertionCounts.failed} failed`
                  : `${assertionCounts.inconclusive} inconclusive`
                : 'Run to evaluate'}
            </span>
          </Card>

          <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
            <span className="truncate text-xs text-[var(--foreground-muted)]">Elapsed time</span>
            <span className="font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:text-2xl">
              {formatDurationMs(elapsedMs)}
            </span>
            <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
              Plan duration {Math.round(durationMs / 1000)}s
            </span>
          </Card>
        </div>
      ) : null}

      {/* Responsive Tabs + flush technical details Popover */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as ChaosTab)}
        className="w-full min-w-0 space-y-4"
      >
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="timeline" className="whitespace-nowrap">
                Timeline
              </TabsTrigger>
              <TabsTrigger value="assertions" className="whitespace-nowrap">
                Assertions &amp; Report
              </TabsTrigger>
              <TabsTrigger value="safety" className="whitespace-nowrap">
                Safety
              </TabsTrigger>
              <TabsTrigger value="results" className="whitespace-nowrap">
                Results
              </TabsTrigger>
            </TabsList>
          </div>
          {technicalInfoPopover}
        </div>

        {/* TIMELINE TAB */}
        <TabsContent value="timeline" className="min-w-0">
          <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
                <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Experiment timeline ({durationMs / 1000}s)
                </h3>
                <div className="flex shrink-0 items-center gap-1">
                  <Tooltip content="Previous stage">
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label="Previous stage"
                      disabled={stageIndex <= 0}
                      onClick={() => setStageIndex((s) => Math.max(0, s - 1))}
                      className="size-7 min-h-0 rounded-full p-0"
                    >
                      <Icon name="arrowLeft" size={14} />
                    </Button>
                  </Tooltip>
                  <Tooltip content="Next stage">
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label="Next stage"
                      disabled={stageIndex >= totalStages}
                      onClick={() => setStageIndex((s) => Math.min(totalStages, s + 1))}
                      className="size-7 min-h-0 rounded-full p-0"
                    >
                      <Icon name="arrowRight" size={14} />
                    </Button>
                  </Tooltip>
                </div>
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                  <Select
                    aria-label="Filter target device"
                    value={deviceFilter}
                    onValueChange={setDeviceFilter}
                    options={[
                      { value: 'all', label: 'All targets' },
                      ...[...new Set(actions.map((a) => a.targetDeviceId))].map((id) => ({
                        value: id,
                        label: id,
                      })),
                    ]}
                  />
                </div>
                <SegmentedControl
                  aria-label="Timeline view mode"
                  value={viewMode}
                  onValueChange={setViewMode}
                  options={[
                    { value: 'timeline', label: 'Timeline' },
                    { value: 'table', label: 'Table' },
                  ]}
                  className="h-9 shrink-0 [&>button]:h-full [&>button]:min-h-0 [&>button]:px-3 [&>button]:text-xs"
                />
              </div>
            </div>

            {viewMode === 'timeline' ? (
              <>
                {/* Desktop proportional swimlanes with interactive stage Popovers */}
                <div className="hidden overflow-x-auto md:block">
                  <div className="min-w-[46rem] space-y-2">
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 px-2.5">
                      <span className="text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                        Target
                      </span>
                      <div className="relative h-4">
                        {timeTicks.map((t, i) => {
                          const pct = (i / (timeTicks.length - 1)) * 100;
                          return (
                            <span
                              key={t}
                              style={{ left: `${pct}%` }}
                              className={cn(
                                'absolute top-0 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums',
                                i === 0
                                  ? 'translate-x-0'
                                  : i === timeTicks.length - 1
                                    ? '-translate-x-full'
                                    : '-translate-x-1/2',
                              )}
                            >
                              {t}s
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {targetLanes.map((laneId) => {
                      const laneActions = actions.filter((a) => a.targetDeviceId === laneId);
                      return (
                        <div
                          key={laneId}
                          className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-stretch gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-1.5 font-mono text-xs font-semibold text-[var(--foreground)]">
                            <Icon
                              name="device"
                              size={14}
                              className="shrink-0 text-[var(--foreground-muted)]"
                            />
                            <span className="truncate">{laneId}</span>
                          </div>

                          <div className="relative min-w-0 space-y-1.5 py-0.5">
                            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                              {timeTicks.map((t, i) => (
                                <span
                                  key={t}
                                  style={{ left: `${(i / (timeTicks.length - 1)) * 100}%` }}
                                  className="absolute inset-y-0 w-px bg-[var(--border)]/50"
                                />
                              ))}
                            </div>

                            {laneActions.map((act) => {
                              const idx = actions.indexOf(act);
                              const executed = idx < stageIndex;
                              const cancelled = cancelledSet.has(act.actionId);
                              const pct = Math.max(
                                0,
                                Math.min(100, (act.startOffsetMs / durationMs) * 100),
                              );
                              const alignRight = pct >= 60;
                              const dotClass = cancelled
                                ? 'bg-[var(--warning)]'
                                : executed
                                  ? 'bg-[var(--success)]'
                                  : act.kind.includes('blackout')
                                    ? 'bg-[var(--danger)]'
                                    : act.kind.includes('latency')
                                      ? 'bg-[var(--warning)]'
                                      : act.kind.includes('restore')
                                        ? 'bg-[var(--info)]'
                                        : 'bg-[var(--foreground-muted)]';

                              return (
                                <div key={act.actionId} className="relative h-8 w-full">
                                  <span
                                    aria-hidden="true"
                                    className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-[var(--border)]/40"
                                  />
                                  <span
                                    aria-hidden="true"
                                    style={{ left: `${pct}%` }}
                                    className={cn(
                                      'absolute top-1/2 z-10 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--surface)]',
                                      dotClass,
                                    )}
                                  />
                                  <Popover
                                    open={openStageId === act.actionId}
                                    onOpenChange={(open) =>
                                      setOpenStageId(open ? act.actionId : null)
                                    }
                                  >
                                    <PopoverTrigger asChild>
                                      <button
                                        type="button"
                                        style={
                                          alignRight
                                            ? { right: `calc(${100 - pct}% + 0.625rem)` }
                                            : { left: `calc(${pct}% + 0.625rem)` }
                                        }
                                        className="absolute top-1/2 z-20 inline-flex max-w-[60%] -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs shadow-sm transition-colors hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                                      >
                                        <Icon
                                          name={actionIcon(act.kind)}
                                          size={12}
                                          className="shrink-0 text-[var(--foreground-muted)]"
                                        />
                                        <span className="shrink-0 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
                                          {act.startOffsetMs / 1000}s
                                        </span>
                                        <span className="truncate text-[var(--foreground)]">
                                          {act.label}
                                        </span>
                                        <Badge
                                          tone={actionTone(act.kind, executed, cancelled)}
                                          size="compact"
                                          className="shrink-0 whitespace-nowrap"
                                        >
                                          {cancelled
                                            ? 'cancelled'
                                            : executed
                                              ? 'executed'
                                              : 'scheduled'}
                                        </Badge>
                                      </button>
                                    </PopoverTrigger>
                                    <PopoverContent
                                      align="center"
                                      side="bottom"
                                      className="w-72 max-w-[calc(100vw-2rem)] p-3"
                                    >
                                      {renderStagePopoverContent(act, executed, cancelled)}
                                    </PopoverContent>
                                  </Popover>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Mobile vertical chronological timeline */}
                <ol className="min-w-0 md:hidden" aria-label="Scenario timeline">
                  {filteredActions.map((act, i) => {
                    const globalIdx = actions.indexOf(act);
                    const executed = globalIdx < stageIndex;
                    const cancelled = cancelledSet.has(act.actionId);
                    const isFirst = i === 0;
                    const isLast = i === filteredActions.length - 1;
                    const dotClass = cancelled
                      ? 'bg-[var(--warning)]'
                      : executed
                        ? 'bg-[var(--success)]'
                        : act.kind.includes('blackout')
                          ? 'bg-[var(--danger)]'
                          : act.kind.includes('latency')
                            ? 'bg-[var(--warning)]'
                            : act.kind.includes('restore')
                              ? 'bg-[var(--info)]'
                              : 'bg-[var(--foreground-muted)]';

                    return (
                      <li
                        key={act.actionId}
                        className="relative grid min-w-0 grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5"
                      >
                        <div className="relative flex justify-center" aria-hidden="true">
                          {!isFirst ? (
                            <span className="absolute top-0 h-[1.45rem] w-px bg-[var(--border)]" />
                          ) : null}
                          {!isLast ? (
                            <span className="absolute top-[1.45rem] bottom-0 w-px bg-[var(--border)]" />
                          ) : null}
                          <span
                            className={cn(
                              'relative z-10 mt-[1.2rem] size-2 shrink-0 rounded-full ring-4 ring-[var(--surface)]',
                              dotClass,
                            )}
                          />
                        </div>
                        <div className={cn('min-w-0', !isLast && 'pb-2.5')}>
                          <Popover
                            open={openStageId === `m-${act.actionId}`}
                            onOpenChange={(open) =>
                              setOpenStageId(open ? `m-${act.actionId}` : null)
                            }
                          >
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 px-3 py-2.5 text-left text-xs transition-colors hover:border-[var(--border-strong)]"
                              >
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <span className="min-w-0 truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                                    {act.startOffsetMs / 1000}s · {act.targetDeviceId}
                                  </span>
                                  <Badge
                                    tone={actionTone(act.kind, executed, cancelled)}
                                    size="compact"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    {cancelled ? 'cancelled' : executed ? 'executed' : 'scheduled'}
                                  </Badge>
                                </div>
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <span className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--foreground)]">
                                    <Icon
                                      name={actionIcon(act.kind)}
                                      size={13}
                                      className="shrink-0 text-[var(--foreground-muted)]"
                                    />
                                    <span className="truncate">{act.label}</span>
                                  </span>
                                  <Icon
                                    name="arrowRight"
                                    size={12}
                                    className="shrink-0 text-[var(--foreground-subtle)]"
                                  />
                                </div>
                              </button>
                            </PopoverTrigger>
                            <PopoverContent
                              align="center"
                              side="bottom"
                              className="w-72 max-w-[calc(100vw-2rem)] p-3"
                            >
                              {renderStagePopoverContent(act, executed, cancelled)}
                            </PopoverContent>
                          </Popover>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Offset</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredActions.map((act) => {
                    const idx = actions.indexOf(act);
                    const executed = idx < stageIndex;
                    const cancelled = cancelledSet.has(act.actionId);
                    return (
                      <TableRow key={act.actionId}>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {act.startOffsetMs / 1000}s
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {act.targetDeviceId}
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {act.kind}
                        </TableCell>
                        <TableCell className="text-xs">{act.label}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge tone={actionTone(act.kind, executed, cancelled)} size="compact">
                            {cancelled ? 'cancelled' : executed ? 'executed' : 'scheduled'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* ASSERTIONS TAB */}
        <TabsContent value="assertions" className="min-w-0 space-y-4">
          {!report ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8">
              <EmptyState
                icon="shield"
                title="No experiment report yet"
                description="Run the scenario to evaluate recovery assertions against compiled plan evidence."
              />
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ['Passed', assertionCounts.passed, 'success'],
                    ['Failed', assertionCounts.failed, 'danger'],
                    ['Inconclusive', assertionCounts.inconclusive, 'warning'],
                    ['Pending', assertionCounts.pending, 'neutral'],
                  ] as const
                ).map(([label, count, tone]) => (
                  <Card
                    key={label}
                    className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[var(--foreground-muted)]">{label}</span>
                      <Badge tone={tone} size="compact">
                        {count}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Mobile assertion cards */}
              <div className="grid gap-2.5 lg:hidden">
                {report.assertionResults.map((ar) => (
                  <Card
                    key={ar.assertionId}
                    className="space-y-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                        {ar.type}
                      </p>
                      <Badge tone={verdictTone(ar.status)} size="compact" className="shrink-0">
                        {ar.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--foreground-muted)]">{ar.reason}</p>
                    <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Actual: {ar.actual} · {ar.severity}
                    </p>
                  </Card>
                ))}
              </div>

              {/* Desktop single-frame Table */}
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Assertion</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actual</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.assertionResults.map((ar) => (
                      <TableRow key={ar.assertionId}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {ar.type}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">{ar.severity}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge tone={verdictTone(ar.status)} size="compact">
                            {ar.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {ar.actual}
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {ar.reason}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        {/* SAFETY TAB */}
        <TabsContent value="safety" className="min-w-0">
          {scenario ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card className="flex min-w-0 flex-col justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      Experiment hypothesis
                    </h3>
                    <Badge tone="neutral" size="compact">
                      {scenario.targetDeviceIds.length}{' '}
                      {scenario.targetDeviceIds.length === 1 ? 'replica' : 'replicas'}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--foreground-secondary)] text-pretty">
                    {scenario.hypothesis}
                  </p>
                  <div className="space-y-2 border-t border-[var(--border)]/70 pt-3">
                    <p className="text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                      Replica roles (derived from scenario actions)
                    </p>
                    <ul className="space-y-2">
                      {scenario.targetDeviceIds.map((id) => {
                        const replicaActions = scenario.actions.filter(
                          (a) => a.targetDeviceId === id,
                        );
                        const label = id.charAt(0).toUpperCase() + id.slice(1);
                        return (
                          <li
                            key={id}
                            className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Icon
                                  name="device"
                                  size={13}
                                  className="shrink-0 text-[var(--foreground-muted)]"
                                />
                                <span className="text-xs font-semibold text-[var(--foreground)]">
                                  {label}
                                </span>
                                <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                                  ({id})
                                </span>
                              </div>
                              <p className="text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)] text-pretty">
                                {replicaActions.length > 0
                                  ? replicaActions.map((a) => a.label).join(' · ')
                                  : 'Observer replica (no scheduled faults).'}
                              </p>
                            </div>
                            <Badge
                              tone="neutral"
                              size="compact"
                              className="w-fit shrink-0 whitespace-nowrap"
                            >
                              {replicaActions.length}{' '}
                              {replicaActions.length === 1 ? 'action' : 'actions'}
                            </Badge>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </Card>

              <Card className="flex min-w-0 flex-col justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">
                    Safety &amp; resource budgets
                  </h3>
                  <KeyValueList
                    items={[
                      {
                        label: 'Max actions',
                        value: String(scenario.budget.maxActions),
                        mono: true,
                      },
                      {
                        label: 'Max operations',
                        value: String(scenario.budget.maxOperations),
                        mono: true,
                      },
                      {
                        label: 'Max duration',
                        value: `${scenario.budget.maxDurationMs / 1000}s`,
                        mono: true,
                      },
                      {
                        label: 'Recovery deadline',
                        value: `${scenario.recoveryPolicy.recoveryDeadlineMs / 1000}s`,
                        mono: true,
                      },
                      { label: 'Seed', value: String(scenario.seed), mono: true },
                    ]}
                  />
                </div>
                <div className="space-y-2 border-t border-[var(--border)]/70 pt-3">
                  <p className="text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                    Recovery policy
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {scenario.recoveryPolicy.restoreExperimentFaults ? (
                      <Badge tone="neutral" size="compact">
                        Restore faults
                      </Badge>
                    ) : null}
                    {scenario.recoveryPolicy.resumeEligibleDevices ? (
                      <Badge tone="neutral" size="compact">
                        Resume devices
                      </Badge>
                    ) : null}
                    {scenario.recoveryPolicy.reconcileUnknownOutcomes ? (
                      <Badge tone="neutral" size="compact">
                        Reconcile outcomes
                      </Badge>
                    ) : null}
                    {scenario.recoveryPolicy.requestSynchronization ? (
                      <Badge tone="neutral" size="compact">
                        Sync on recovery
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </Card>
            </div>
          ) : null}
        </TabsContent>

        {/* RESULTS TAB */}
        <TabsContent value="results" className="min-w-0">
          {!report ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8">
              <EmptyState
                icon="analytics"
                title="No results recorded yet"
                description="Execute a scenario to view measured verdict, run identifiers, and cleanup status."
              />
            </Card>
          ) : (
            <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">
                    Execution result summary
                  </h3>
                  <Badge tone={verdictTone(report.verdict)} size="compact">
                    {report.verdict}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isAuth && activeProject ? (
                    <Button
                      size="sm"
                      loading={savingReport}
                      loadingText="Saving…"
                      disabled={savedReportId !== null}
                      onClick={() => void handleSaveReport()}
                    >
                      <Icon name={savedReportId ? 'check' : 'database'} size={13} />
                      {savedReportId ? 'Saved' : 'Save report'}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={handleExportReport}>
                    <Icon name="download" size={13} />
                    Export JSON
                  </Button>
                </div>
              </div>
              {executionSummary ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3">
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Dispatches</p>
                    <p className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums">
                      {executionSummary.totalDispatches}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3">
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                      Duplicates blocked
                    </p>
                    <p className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums">
                      {executionSummary.duplicatesBlocked}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3">
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                      Unknown recovered
                    </p>
                    <p className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums">
                      {executionSummary.unknownOutcomesRecovered}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3">
                    <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                      Replica balances
                    </p>
                    <p className="truncate font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums">
                      {Object.entries(executionSummary.perReplicaBalances)
                        .map(([k, v]) => `${k}:${v}`)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              ) : null}
              <div className="grid gap-x-8 gap-y-0 lg:grid-cols-2">
                <KeyValueList
                  items={[
                    {
                      label: 'Run ID',
                      value: <CopyableValue value={report.runId} label="Copy run ID" />,
                    },
                    { label: 'Lifecycle', value: report.lifecycle, mono: true },
                    { label: 'Execution mode', value: report.executionMode, mono: true },
                  ]}
                />
                <KeyValueList
                  items={[
                    {
                      label: 'Measured duration',
                      value: formatDurationMs(elapsedMs),
                      mono: true,
                    },
                    {
                      label: 'Plan fingerprint',
                      value: (
                        <CopyableValue
                          value={report.planFingerprint}
                          displayValue={report.planFingerprint.slice(0, 12)}
                          label="Copy plan fingerprint"
                        />
                      ),
                    },
                    {
                      label: 'Report storage',
                      value: savedReportId
                        ? `Saved in Supabase (${savedReportId.slice(0, 8)})`
                        : 'Session memory (click Save report)',
                    },
                  ]}
                />
              </div>
              <p className="border-t border-[var(--border)]/70 pt-3 text-xs leading-relaxed text-[var(--foreground-muted)]">
                {report.limitationNote}
              </p>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Configuration Sheet */}
      <ChaosConfigSheet
        open={configOpen}
        onOpenChange={setConfigOpen}
        mode={activeMode}
        scenario={scenario}
        initialDraft={{
          scenarioId: selectedId,
          seed: seedOverride ?? String(scenario?.seed ?? '2027'),
          selectedDeviceIds: selectedProjectDeviceIds,
        }}
        projectDevices={projectDevices}
        devicesLoading={projectDevicesQuery.isLoading}
        onApply={handleApplyConfig}
        onOpenDevices={() => void navigate(links.devices)}
      />

      {/* History Sheet (session runs + honest API status) */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent
          side="right"
          title="Experiment history"
          description="Session runs recorded in memory. Cloud experiment storage is not enabled live."
          className="w-full max-w-lg"
        >
          {runHistory.length === 0 ? (
            <EmptyState
              icon="clock"
              title="No runs in this session"
              description="Execute a scenario to inspect its report here."
            />
          ) : (
            <div className="space-y-2.5">
              {runHistory.map((r) => (
                <Card
                  key={r.runId}
                  className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                      {r.scenarioName}
                    </span>
                    <Badge tone={verdictTone(r.verdict)} size="compact">
                      {r.verdict}
                    </Badge>
                  </div>
                  <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                    {r.runId} · {r.lifecycle}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Compiled Plan Sheet */}
      <Sheet open={planSheetOpen} onOpenChange={setPlanSheetOpen}>
        <SheetContent
          side="right"
          title="Compiled execution plan"
          description="Canonical dependency-ordered actions emitted by compileChaosScenario."
          className="w-full max-w-xl"
        >
          {compiledPlan ? (
            <CodeBlock
              title="Compiled plan"
              language="json"
              code={JSON.stringify(compiledPlan, null, 2)}
              allowCopy
              allowWrapToggle
              allowDownload
              filename={`chaos-plan-${selectedId}.json`}
            />
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Emergency Stop Confirmation */}
      <AlertDialog open={stopConfirmOpen} onOpenChange={setStopConfirmOpen}>
        <AlertDialogContent
          title="Trigger emergency stop?"
          description="Stops pending experiment execution, clears experiment-owned fault overlays, and marks unevaluated stages as cancelled. Queued operations and authoritative records are never deleted."
          confirmLabel="Emergency stop"
          cancelLabel="Cancel"
          destructive
          onConfirm={() => void handleEmergencyStop()}
        />
      </AlertDialog>
    </PageLayout>
  );
}
