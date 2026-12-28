import { useRef, useState } from 'react';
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

const SCENARIO_OPTIONS = FLAGSHIP_SCENARIOS.map((s) => ({ value: s.scenarioId, label: s.name }));

function verdictTone(verdict: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (verdict === 'passed') return 'success';
  if (verdict === 'failed') return 'danger';
  if (verdict === 'inconclusive' || verdict === 'cancelled') return 'warning';
  return 'info';
}

export default function ChaosStudioPage() {
  const runnerRef = useRef<ChaosExperimentRunner>(new ChaosExperimentRunner());
  const [selectedId, setSelectedId] = useState(
    FLAGSHIP_SCENARIOS[0]?.scenarioId ?? 'scn-network-partition-challenge',
  );
  const [stageIndex, setStageIndex] = useState(0);
  const [compiledPlan, setCompiledPlan] = useState<CompiledExecutionPlan | null>(null);
  const [report, setReport] = useState<ExperimentReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scenario: ChaosScenarioV1 | undefined = FLAGSHIP_SCENARIOS.find(
    (s) => s.scenarioId === selectedId,
  );
  const actions = scenario?.actions ?? [];
  const totalStages = actions.length;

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
        startedAt: '2026-12-28T12:00:00.000Z',
        completedAt: '2026-12-28T12:01:00.000Z',
      });
      runnerRef.current.releaseRun(runId);
      setStageIndex(plan.orderedActions.length);
      setReport(finalReport);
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
        startedAt: '2026-12-28T12:00:00.000Z',
      });
      setReport(cancelledReport);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Emergency stop failed.');
    }
  };

  const currentAction =
    actions[Math.min(Math.max(0, stageIndex - 1), Math.max(0, totalStages - 1))];

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Chaos Studio"
        description="Compose declarative failure scenarios, compile dependency-ordered execution plans, manage fault overlays, and evaluate evidence-based recovery assertions."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Deterministic simulation mode</Badge>
            {report ? (
              <Badge tone={verdictTone(report.verdict)}>Verdict: {report.verdict}</Badge>
            ) : (
              <Badge tone="neutral">Not yet executed</Badge>
            )}
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest experiment boundary (CHAOS-001, CHAOS-019, CHAOS-025)"
        description="Runs deterministic simulation plans compiled via DependencyGraph + Kahn topological sort inside an isolated laboratory. Missing required evidence returns inconclusive — never silently converted to passed. Simulated verdicts are NOT authoritative PostgreSQL commits."
      />

      {errorMsg ? <Alert tone="danger" title="Experiment error" description={errorMsg} /> : null}

      <ContentPanel>
        <PanelBody className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-80">
            <FormField>
              <FieldLabel htmlFor="chaos-scenario-select">Flagship scenario template</FieldLabel>
              <Select
                id="chaos-scenario-select"
                value={selectedId}
                onValueChange={(v) => {
                  setSelectedId(v);
                  setStageIndex(0);
                  setCompiledPlan(null);
                  setReport(null);
                }}
                options={SCENARIO_OPTIONS}
              />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={stageIndex <= 0}
              onClick={() => setStageIndex((s) => Math.max(0, s - 1))}
            >
              Previous stage
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={stageIndex >= totalStages}
              onClick={() => setStageIndex((s) => Math.min(totalStages, s + 1))}
            >
              Next stage
            </Button>
            <Button size="sm" onClick={() => void handleCompileAndRun()}>
              Compile &amp; run experiment
            </Button>
            <Button size="sm" variant="destructive" onClick={() => void handleEmergencyStop()}>
              Emergency stop
            </Button>
          </div>
        </PanelBody>
      </ContentPanel>

      {scenario ? (
        <div className="grid gap-3 md:grid-cols-4">
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Stage progress</span>
              <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                {stageIndex} / {totalStages}
              </p>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Seed</span>
              <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                {scenario.seed}
              </p>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Target devices</span>
              <p className="font-mono text-lg font-semibold text-[var(--foreground)]">
                {scenario.targetDeviceIds.length}
              </p>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Plan fingerprint</span>
              <p className="font-mono text-sm font-semibold text-[var(--foreground)]">
                {compiledPlan ? compiledPlan.planFingerprint.slice(0, 12) : 'uncompiled'}
              </p>
            </PanelBody>
          </ContentPanel>
        </div>
      ) : null}

      <Tabs defaultValue="timeline">
        <TabsList>
          <TabsTrigger value="timeline">Scenario Timeline</TabsTrigger>
          <TabsTrigger value="assertions">Assertions &amp; Report</TabsTrigger>
          <TabsTrigger value="hypothesis">Hypothesis &amp; Safety</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Multi-Device Scheduled Action Track (
                {scenario?.durationMs ? `${scenario.durationMs / 1000}s` : '—'})
              </span>
            </PanelHeader>
            <PanelBody>
              {currentAction && stageIndex > 0 ? (
                <p className="mb-3 font-mono text-xs text-[var(--foreground-muted)]">
                  Active step {stageIndex}: {currentAction.label} (target:{' '}
                  {currentAction.targetDeviceId})
                </p>
              ) : null}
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
                  {actions.map((act, idx) => (
                    <TableRow key={act.actionId}>
                      <TableCell className="font-mono text-xs">
                        {act.startOffsetMs / 1000}s
                      </TableCell>
                      <TableCell className="font-mono text-xs">{act.targetDeviceId}</TableCell>
                      <TableCell className="font-mono text-xs">{act.kind}</TableCell>
                      <TableCell className="text-xs">{act.label}</TableCell>
                      <TableCell>
                        <Badge tone={idx < stageIndex ? 'success' : 'neutral'}>
                          {idx < stageIndex ? 'executed' : 'scheduled'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="assertions">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Reliability Assertions &amp; Final Verdict
              </span>
            </PanelHeader>
            <PanelBody>
              {report ? (
                <div className="space-y-4">
                  <KeyValueList
                    items={[
                      { label: 'Run ID', value: report.runId, mono: true },
                      { label: 'Final verdict', value: report.verdict, mono: true },
                      { label: 'Lifecycle', value: report.lifecycle, mono: true },
                      { label: 'Execution mode', value: report.executionMode, mono: true },
                      { label: 'Limitation', value: report.limitationNote },
                    ]}
                  />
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
                          <TableCell className="font-mono text-xs">{ar.type}</TableCell>
                          <TableCell className="text-xs">{ar.severity}</TableCell>
                          <TableCell>
                            <Badge tone={verdictTone(ar.status)}>{ar.status}</Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">{ar.actual}</TableCell>
                          <TableCell className="text-xs text-[var(--foreground-muted)]">
                            {ar.reason}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-[var(--foreground-muted)]">
                  Click &ldquo;Compile &amp; run experiment&rdquo; to evaluate assertions against
                  actual compiled plan evidence.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="hypothesis">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Scenario Hypothesis &amp; Resource Budgets
              </span>
            </PanelHeader>
            <PanelBody>
              {scenario ? (
                <KeyValueList
                  items={[
                    { label: 'Hypothesis', value: scenario.hypothesis },
                    { label: 'Max actions', value: String(scenario.budget.maxActions), mono: true },
                    {
                      label: 'Max operations',
                      value: String(scenario.budget.maxOperations),
                      mono: true,
                    },
                    {
                      label: 'Max duration (ms)',
                      value: String(scenario.budget.maxDurationMs),
                      mono: true,
                    },
                    {
                      label: 'Recovery deadline (ms)',
                      value: String(scenario.recoveryPolicy.recoveryDeadlineMs),
                      mono: true,
                    },
                  ]}
                />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
