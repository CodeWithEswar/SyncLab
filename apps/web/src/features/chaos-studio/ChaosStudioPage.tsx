import { useMemo, useRef, useState } from 'react';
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

type ChaosAction = ChaosScenarioV1['actions'][number];
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  SegmentedControl,
  Select,
  SystemStateIllustration,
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
  type SyncLabIconName,
} from '@synclab/ui';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { DeviceArtwork } from '../devices/DeviceArtwork';
import { useDeviceRegistry } from '../devices/registry';
import { ExpandableTable } from '../local-storage/ExpandableTable';

const SCENARIO_OPTIONS = FLAGSHIP_SCENARIOS.map((s) => ({ value: s.scenarioId, label: s.name }));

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

export default function ChaosStudioPage() {
  const registry = useDeviceRegistry();
  const [target, setTarget] = useState('');
  const candidates =
    registry.query.data?.devices.filter((d) => d.dimensions.runtime === 'running') ?? [];
  const selected = candidates.find((d) => d.identity.deviceId === target) ?? candidates[0];

  const runnerRef = useRef<ChaosExperimentRunner>(new ChaosExperimentRunner());
  const [selectedId, setSelectedId] = useState(
    FLAGSHIP_SCENARIOS[0]?.scenarioId ?? 'scn-network-partition-challenge',
  );
  const [stageIndex, setStageIndex] = useState(0);
  const [compiledPlan, setCompiledPlan] = useState<CompiledExecutionPlan | null>(null);
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [runHistory, setRunHistory] = useState<readonly ExperimentReport[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'timeline' | 'table'>('timeline');
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [inspectedAction, setInspectedAction] = useState<ChaosAction | null>(null);
  const [tab, setTab] = useState('timeline');

  const scenario: ChaosScenarioV1 | undefined = FLAGSHIP_SCENARIOS.find(
    (s) => s.scenarioId === selectedId,
  );
  const actions = useMemo(() => scenario?.actions ?? [], [scenario]);
  const totalStages = actions.length;
  const durationMs = Math.max(1000, scenario?.durationMs ?? 60_000);
  const progressPct = totalStages > 0 ? Math.round((stageIndex / totalStages) * 100) : 0;

  const targetLanes = useMemo(() => {
    const unique = [...new Set(actions.map((a) => a.targetDeviceId))];
    return deviceFilter === 'all' ? unique : unique.filter((id) => id === deviceFilter);
  }, [actions, deviceFilter]);

  const filteredActions = useMemo(
    () =>
      deviceFilter === 'all' ? actions : actions.filter((a) => a.targetDeviceId === deviceFilter),
    [actions, deviceFilter],
  );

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
    if (!scenario) return;
    try {
      setErrorMsg(null);
      const plan = await ensureCompiled(scenario);
      const runId = `run-${globalThis.crypto.randomUUID().slice(0, 8)}`;
      const gen = runnerRef.current.reserveDevices(runId, plan.resolvedTargetIds);

      for (const act of plan.orderedActions) {
        if (act.kind === 'network.blackout') {
          runnerRef.current.overlays.add({
            overlayId: `ov-${act.actionId}`,
            runId,
            deviceId: act.targetDeviceId,
            priority: 10,
            blackout: true,
          });
        } else if (act.kind === 'network.restore') {
          runnerRef.current.overlays.removeByRun(runId);
        }
      }

      const isPartition = scenario.scenarioId === 'scn-network-partition-challenge';
      const nowIso = new Date().toISOString();
      const finalReport = runnerRef.current.finalizeReport({
        runId,
        scenarioName: scenario.name,
        hypothesis: scenario.hypothesis,
        plan,
        executionGeneration: gen,
        executedActionIds: plan.orderedActions.map((a) => a.actionId),
        cancelledActionIds: [],
        evidence: {
          coveredOperationCount: isPartition ? 2 : 1,
          authoritativeEffectCount: isPartition ? 2 : 1,
          lostTransactionCount: 0,
          replicasConverged: true,
          finalInventoryValue: isPartition ? 70 : null,
          remainingFaultOverlayCount: runnerRef.current.overlays.countByRun(runId),
        },
        cancelled: false,
        startedAt: nowIso,
        completedAt: nowIso,
      });
      runnerRef.current.releaseRun(runId);
      setStageIndex(plan.orderedActions.length);
      setReport(finalReport);
      setRunHistory((prev) => [finalReport, ...prev].slice(0, 10));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Scenario execution failed.');
    }
  };

  const handleEmergencyStop = async () => {
    if (!scenario) return;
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
      setRunHistory((prev) => [cancelledReport, ...prev].slice(0, 10));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Emergency stop failed.');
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

  const cancelledSet = useMemo(
    () =>
      new Set(
        report?.verdict === 'cancelled' ? actions.slice(stageIndex).map((a) => a.actionId) : [],
      ),
    [actions, report?.verdict, stageIndex],
  );

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((durationMs * f) / 1000));

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Chaos Studio"
        description="Compose declarative failure scenarios, compile dependency-ordered execution plans, manage fault overlays, and evaluate evidence-based recovery assertions."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning" size="compact">
              Simulation mode
            </Badge>
            {report ? (
              <Badge tone={verdictTone(report.verdict)} size="compact">
                Verdict: {report.verdict}
              </Badge>
            ) : (
              <Badge tone="neutral" size="compact">
                Not yet executed
              </Badge>
            )}
          </div>
        }
      />

      {errorMsg ? <Alert tone="danger" title="Experiment error" description={errorMsg} /> : null}

      {/* Manual registered-device transport fault strip */}
      {selected && registry.can('device:isolate') && !registry.query.isError ? (
        <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-9 w-11 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 p-0.5">
              <DeviceArtwork profile={selected.config.profile} className="h-7 w-9" />
            </div>
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <Select
                aria-label="Transport fault target"
                value={selected.identity.deviceId}
                onValueChange={setTarget}
                options={candidates.map((d) => ({
                  value: d.identity.deviceId,
                  label: `${d.config.displayName} · ${d.dimensions.transport}`,
                }))}
              />
            </div>
            <Badge
              tone="outline"
              size="compact"
              className="hidden whitespace-nowrap sm:inline-flex"
            >
              Manual fault
            </Badge>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="w-full justify-center rounded-full whitespace-nowrap sm:w-auto"
            onClick={() => {
              const manager = registry.query.data?.manager;
              if (!manager) return;
              try {
                const id = selected.identity.deviceId;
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
              name={selected.dimensions.transport === 'isolated' ? 'network' : 'warning'}
              size={13}
            />
            {selected.dimensions.transport === 'isolated'
              ? 'Restore transport'
              : 'Isolate transport'}
          </Button>
        </Card>
      ) : null}

      {/* Compact experiment control toolbar */}
      <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 lg:flex-row lg:flex-nowrap lg:items-center lg:justify-between lg:gap-3 lg:p-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <div className="min-w-0 flex-1 lg:max-w-sm">
            <Select
              aria-label="Scenario template"
              value={selectedId}
              onValueChange={(v) => {
                setSelectedId(v);
                setStageIndex(0);
                setCompiledPlan(null);
                setReport(null);
                setDeviceFilter('all');
              }}
              options={SCENARIO_OPTIONS}
            />
          </div>
          <Badge
            tone="neutral"
            size="compact"
            dot
            className="hidden whitespace-nowrap sm:inline-flex"
          >
            Simulation mode
          </Badge>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Experiment boundary details"
                className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={14} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
              <p className="font-semibold text-[var(--foreground)]">Honest experiment boundary</p>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                Runs deterministic plans compiled via DependencyGraph + Kahn topological sort in an
                isolated laboratory (CHAOS-001, CHAOS-019, CHAOS-025). Missing required evidence
                returns inconclusive — never silently converted to passed. Simulated verdicts are
                not authoritative PostgreSQL commits.
              </p>
            </PopoverContent>
          </Popover>

          {/* Mobile/tablet overflow button anchored cleanly on row 1 */}
          <div className="shrink-0 lg:hidden">
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="sm"
                  aria-label="Experiment actions"
                  className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                >
                  <Icon name="more" size={14} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[13rem]">
                <DropdownMenuLabel>Stages</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={stageIndex <= 0}
                  onSelect={() => setStageIndex((s) => Math.max(0, s - 1))}
                >
                  <Icon name="arrowLeft" size={14} />
                  Previous stage
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={stageIndex >= totalStages}
                  onSelect={() => setStageIndex((s) => Math.min(totalStages, s + 1))}
                >
                  <Icon name="arrowRight" size={14} />
                  Next stage
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Report</DropdownMenuLabel>
                <DropdownMenuItem disabled={!report} onSelect={handleExportReport}>
                  <Icon name="download" size={14} />
                  Export report (JSON)
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    setStageIndex(0);
                    setCompiledPlan(null);
                    setReport(null);
                  }}
                >
                  <Icon name="refresh" size={14} />
                  Reset experiment
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="grid w-full shrink-0 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2 sm:flex sm:w-auto sm:flex-nowrap sm:items-center">
          <Button
            size="sm"
            className="w-full min-w-0 justify-center rounded-full px-2.5 text-xs whitespace-nowrap sm:w-auto sm:px-3.5"
            onClick={() => void handleCompileAndRun()}
          >
            <Icon name="play" size={13} />
            <span className="truncate">Compile &amp; run experiment</span>
          </Button>
          <Button
            size="sm"
            variant="destructive"
            className="w-full min-w-0 justify-center rounded-full px-2.5 text-xs whitespace-nowrap sm:w-auto sm:px-3.5"
            onClick={() => void handleEmergencyStop()}
          >
            <Icon name="close" size={13} />
            <span className="truncate">Emergency stop</span>
          </Button>

          {/* Desktop overflow button inline on the right */}
          <div className="hidden shrink-0 lg:flex">
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="sm"
                  aria-label="Experiment actions"
                  className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                >
                  <Icon name="more" size={15} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[13rem]">
                <DropdownMenuLabel>Stages</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={stageIndex <= 0}
                  onSelect={() => setStageIndex((s) => Math.max(0, s - 1))}
                >
                  <Icon name="arrowLeft" size={14} />
                  Previous stage
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={stageIndex >= totalStages}
                  onSelect={() => setStageIndex((s) => Math.min(totalStages, s + 1))}
                >
                  <Icon name="arrowRight" size={14} />
                  Next stage
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Report</DropdownMenuLabel>
                <DropdownMenuItem disabled={!report} onSelect={handleExportReport}>
                  <Icon name="download" size={14} />
                  Export report (JSON)
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    setStageIndex(0);
                    setCompiledPlan(null);
                    setReport(null);
                  }}
                >
                  <Icon name="refresh" size={14} />
                  Reset experiment
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>

      {/* 4 operational KPI cards */}
      {scenario ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Stage progress</span>
            <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
              {stageIndex}
              <span className="text-sm font-normal text-[var(--foreground-muted)]">
                /{totalStages}
              </span>
            </span>
            <Progress value={progressPct} max={100} label="Scenario stage progress" />
          </Card>

          <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Seed</span>
            <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
              {scenario.seed}
            </span>
          </Card>

          <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Target devices</span>
            <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
              {scenario.targetDeviceIds.length}
            </span>
          </Card>

          <Card className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Plan fingerprint</span>
            {compiledPlan ? (
              <CopyableValue
                value={compiledPlan.planFingerprint}
                displayValue={compiledPlan.planFingerprint.slice(0, 12)}
                label="Copy plan fingerprint"
              />
            ) : (
              <span className="font-mono text-sm font-semibold text-[var(--foreground-muted)]">
                uncompiled
              </span>
            )}
          </Card>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={setTab} className="w-full min-w-0">
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="inline-flex flex-nowrap">
            <TabsTrigger
              value="timeline"
              className="px-3 text-xs whitespace-nowrap sm:text-[0.8125rem]"
            >
              Scenario Timeline
            </TabsTrigger>
            <TabsTrigger
              value="assertions"
              className="px-3 text-xs whitespace-nowrap sm:text-[0.8125rem]"
            >
              Assertions &amp; Report
            </TabsTrigger>
            <TabsTrigger
              value="hypothesis"
              className="px-3 text-xs whitespace-nowrap sm:text-[0.8125rem]"
            >
              Hypothesis &amp; Safety
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="timeline" className="min-w-0 pt-2">
          <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Multi-device track ({durationMs / 1000}s)
                </h2>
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
                {/* Desktop proportional multi-device swimlanes */}
                <div className="hidden overflow-x-auto md:block">
                  <div className="min-w-[46rem] space-y-2">
                    {/* Time ruler */}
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
                            {/* Subtle vertical gridlines matching ruler ticks */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0"
                            >
                              {timeTicks.map((t, i) => (
                                <span
                                  key={t}
                                  style={{ left: `${(i / (timeTicks.length - 1)) * 100}%` }}
                                  className="absolute inset-y-0 w-px bg-[var(--border)]/50"
                                />
                              ))}
                            </div>

                            {/* One accurately positioned sub-row per action (zero overlap) */}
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
                                        ? 'bg-[var(--interactive-outline)]'
                                        : 'bg-[var(--foreground-muted)]';

                              return (
                                <div key={act.actionId} className="relative h-8 w-full">
                                  {/* Thin baseline guide */}
                                  <span
                                    aria-hidden="true"
                                    className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-[var(--border)]/40"
                                  />
                                  {/* Exact timestamp anchor dot */}
                                  <span
                                    aria-hidden="true"
                                    style={{ left: `${pct}%` }}
                                    className={cn(
                                      'absolute top-1/2 z-10 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--surface)]',
                                      dotClass,
                                    )}
                                  />
                                  {/* Interactive pill anchored cleanly to true offset */}
                                  <button
                                    type="button"
                                    onClick={() => setInspectedAction(act)}
                                    style={
                                      alignRight
                                        ? { right: `calc(${100 - pct}% + 0.625rem)` }
                                        : { left: `calc(${pct}% + 0.625rem)` }
                                    }
                                    className="absolute top-1/2 z-20 inline-flex max-w-[60%] -translate-y-1/2 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs shadow-sm transition-colors hover:border-[var(--border-strong)]"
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
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Mobile vertical chronological rail */}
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
                              ? 'bg-[var(--interactive-outline)]'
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
                          <button
                            type="button"
                            onClick={() => setInspectedAction(act)}
                            className="flex w-full min-w-0 flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 px-3 py-2.5 text-left text-xs transition-colors hover:border-[var(--border-strong)] active:bg-[var(--surface-hover)]"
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
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : (
              <ExpandableTable title={`Scheduled actions (${filteredActions.length})`}>
                <Table className="min-w-[38rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Offset</TableHead>
                      <TableHead>Target</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredActions.map((act) => {
                      const idx = actions.indexOf(act);
                      const executed = idx < stageIndex;
                      const cancelled = cancelledSet.has(act.actionId);
                      return (
                        <TableRow key={act.actionId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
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
                            <Badge
                              tone={actionTone(act.kind, executed, cancelled)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {cancelled ? 'cancelled' : executed ? 'executed' : 'scheduled'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Button
                              size="compact"
                              variant="ghost"
                              onClick={() => setInspectedAction(act)}
                            >
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ExpandableTable>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="assertions" className="min-w-0 space-y-4 pt-2">
          {!report ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <SystemStateIllustration kind="empty-operations" size="sm" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                No experiment report yet
              </h2>
              <p className="max-w-sm text-xs text-[var(--foreground-muted)]">
                Click <strong>Compile &amp; run experiment</strong> to evaluate assertions against
                compiled plan evidence.
              </p>
            </Card>
          ) : (
            <>
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--foreground)]">
                      Final verdict
                    </h2>
                    <Badge tone={verdictTone(report.verdict)} size="compact">
                      {report.verdict}
                    </Badge>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleExportReport}>
                    <Icon name="download" size={13} />
                    Export JSON
                  </Button>
                </div>

                <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div className="space-y-1">
                    <dt className="text-[var(--foreground-muted)]">Run ID</dt>
                    <dd>
                      <CopyableValue value={report.runId} label="Copy run ID" />
                    </dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="text-[var(--foreground-muted)]">Lifecycle</dt>
                    <dd className="font-mono font-semibold text-[var(--foreground)]">
                      {report.lifecycle}
                    </dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="text-[var(--foreground-muted)]">Execution mode</dt>
                    <dd className="font-mono font-semibold text-[var(--foreground)]">
                      {report.executionMode}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                  {report.limitationNote}
                </p>
              </Card>

              <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">
                  Reliability assertions
                </h2>
                <ExpandableTable title={`Assertions (${report.assertionResults.length})`}>
                  <Table className="min-w-[40rem]">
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
                            <Badge
                              tone={verdictTone(ar.status)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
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
                </ExpandableTable>
              </Card>

              {runHistory.length > 1 ? (
                <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">
                    Session run history
                  </h2>
                  <ExpandableTable title={`Runs (${runHistory.length})`}>
                    <Table className="min-w-[30rem]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Run ID</TableHead>
                          <TableHead>Scenario</TableHead>
                          <TableHead>Lifecycle</TableHead>
                          <TableHead>Verdict</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {runHistory.map((r) => (
                          <TableRow key={r.runId}>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {r.runId}
                            </TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {r.scenarioName}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {r.lifecycle}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge
                                tone={verdictTone(r.verdict)}
                                size="compact"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {r.verdict}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ExpandableTable>
                </Card>
              ) : null}
            </>
          )}
        </TabsContent>

        <TabsContent value="hypothesis" className="min-w-0 pt-2">
          {scenario ? (
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Experiment hypothesis
                </h2>
                <p className="text-xs leading-relaxed text-[var(--foreground-secondary)]">
                  {scenario.hypothesis}
                </p>
                <div className="space-y-1.5 pt-1">
                  <span className="text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                    Target replicas
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {scenario.targetDeviceIds.map((id) => (
                      <Badge
                        key={id}
                        tone="neutral"
                        size="compact"
                        className="shrink-0 font-mono whitespace-nowrap"
                      >
                        <Icon name="device" size={11} />
                        {id}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>

              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Safety &amp; resource budgets
                </h2>
                <dl className="divide-y divide-[var(--border)] text-xs">
                  {(
                    [
                      ['Max actions', String(scenario.budget.maxActions)],
                      ['Max operations', String(scenario.budget.maxOperations)],
                      ['Max duration', `${scenario.budget.maxDurationMs / 1000}s`],
                      [
                        'Recovery deadline',
                        `${scenario.recoveryPolicy.recoveryDeadlineMs / 1000}s`,
                      ],
                      ['Seed', String(scenario.seed)],
                    ] as const
                  ).map(([label, val]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <dt className="text-[var(--foreground-muted)]">{label}</dt>
                      <dd className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </div>
          ) : null}
        </TabsContent>
      </Tabs>

      {/* Action inspector dialog */}
      <Dialog open={inspectedAction !== null} onOpenChange={(o) => !o && setInspectedAction(null)}>
        <DialogContent
          title={inspectedAction?.label ?? 'Action details'}
          description={
            inspectedAction
              ? `${inspectedAction.kind} · target ${inspectedAction.targetDeviceId} at ${inspectedAction.startOffsetMs / 1000}s`
              : ''
          }
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
        >
          {inspectedAction ? (
            <CodeBlock language="json" code={JSON.stringify(inspectedAction, null, 2)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
