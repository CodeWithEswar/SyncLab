import { useMemo, useState } from 'react';
import {
  APPROVED_METRIC_ATTRIBUTES,
  METRIC_REGISTRY,
  evaluateAlertRule,
  evaluateEventBasedSlo,
  type AlertState,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
  PanelBody,
  PanelHeader,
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

const SLO_TARGETS = [
  { label: '99%', value: 0.99 },
  { label: '99.5%', value: 0.995 },
  { label: '99.9%', value: 0.999 },
  { label: '99.99%', value: 0.9999 },
] as const;

const COMPONENT_HEALTH = [
  { component: 'Built-in metric collector', status: 'healthy', source: 'local_runtime' },
  { component: 'SQLite WAL adapter', status: 'unknown', source: 'not_opened_in_view' },
  { component: 'Fastify API', status: 'unknown', source: 'remote_not_polled' },
  { component: 'External OTel Collector', status: 'not-configured', source: 'optional_profile' },
] as const;

function healthTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'healthy') return 'success';
  if (status === 'degraded' || status === 'stale') return 'warning';
  if (status === 'unavailable' || status === 'exhausted' || status === 'firing') return 'danger';
  if (status === 'not-configured') return 'neutral';
  return 'info';
}

export default function ObservabilityPage() {
  const [eligibleText, setEligibleText] = useState('10000');
  const [badText, setBadText] = useState('25');
  const [targetRatio, setTargetRatio] = useState(0.995);
  const [alertAcked, setAlertAcked] = useState(false);

  const slo = useMemo(
    () =>
      evaluateEventBasedSlo({
        eligibleEvents: Number(eligibleText) || 0,
        badEvents: Number(badText) || 0,
        targetRatio,
      }),
    [eligibleText, badText, targetRatio],
  );

  const queueAlertState: AlertState = useMemo(
    () =>
      evaluateAlertRule(
        {
          ruleId: 'alert-queue-backlog',
          metricName: 'synclab.queue.pending',
          op: 'gt',
          threshold: 100,
          minSamples: 1,
          severity: 'warning',
        },
        { value: 140, sampleCount: 1 },
        { previousState: 'firing', acknowledged: alertAcked },
      ),
    [alertAcked],
  );

  const noDataAlertState: AlertState = useMemo(
    () =>
      evaluateAlertRule(
        {
          ruleId: 'alert-missing-metrics',
          metricName: 'synclab.sync.push.duration',
          op: 'gt',
          threshold: 2000,
          minSamples: 1,
          severity: 'warning',
        },
        { value: null, sampleCount: 0 },
      ),
    [],
  );

  const resetSlo = () => {
    setEligibleText('10000');
    setBadText('25');
    setTargetRatio(0.995);
  };

  return (
    <PageLayout>
      <PageHeader
        title="Observability Command Center"
        description="Vendor-independent metrics registry, cardinality limits, component health freshness, declarative alerts, and event-based SLO error budgets."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">OTel Collector: not-configured</Badge>
            <Badge tone={slo.status === 'satisfied' ? 'success' : 'danger'}>
              SLO: {slo.status}
            </Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest telemetry boundary (OBS-001, OBS-002, OBS-018)"
        description="Missing observations never become fabricated zeros or healthy indicators. The SLO calculator below is an educational event-based model; optional external OpenTelemetry/Prometheus/Grafana stacks are not required for local development."
      />

      <Tabs defaultValue="slo">
        <TabsList aria-label="Observability sections">
          <TabsTrigger value="slo">Reliability &amp; SLO</TabsTrigger>
          <TabsTrigger value="metrics">Metric Registry</TabsTrigger>
          <TabsTrigger value="health">System Health</TabsTrigger>
          <TabsTrigger value="alerts">Alert Lifecycle</TabsTrigger>
        </TabsList>

        <TabsContent value="slo" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium text-[var(--foreground)]">
                    Service-Level Objective &amp; Error Budget Calculator
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Exact event-based error budget calculation — exhausted budgets are never clamped
                    away.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={resetSlo}>
                  Reset simulation
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <FormField className="w-44">
                  <FieldLabel htmlFor="slo-eligible">Eligible operations</FieldLabel>
                  <Input
                    id="slo-eligible"
                    type="number"
                    min={0}
                    value={eligibleText}
                    onChange={(e) => setEligibleText(e.target.value)}
                  />
                </FormField>
                <FormField className="w-44">
                  <FieldLabel htmlFor="slo-bad">Failed operations</FieldLabel>
                  <Input
                    id="slo-bad"
                    type="number"
                    min={0}
                    value={badText}
                    onChange={(e) => setBadText(e.target.value)}
                  />
                </FormField>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="SLO target">
                  {SLO_TARGETS.map((t) => (
                    <Button
                      key={t.label}
                      size="sm"
                      variant={targetRatio === t.value ? 'primary' : 'outline'}
                      onClick={() => setTargetRatio(t.value)}
                    >
                      {t.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">
                    Observed success rate
                  </span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {slo.observedSuccessRate !== null
                      ? `${(slo.observedSuccessRate * 100).toFixed(3)}%`
                      : 'insufficient data'}
                  </p>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">Allowed bad events</span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {slo.allowedBadEvents}
                  </p>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">Budget consumed</span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {slo.consumedBudgetRatio === null
                      ? '—'
                      : Number.isFinite(slo.consumedBudgetRatio)
                        ? `${(slo.consumedBudgetRatio * 100).toFixed(1)}%`
                        : 'Infinity'}
                  </p>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">
                    Remaining bad events
                  </span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {slo.remainingBadEvents}
                  </p>
                </div>
              </div>

              <p className="text-xs font-medium text-[var(--foreground)]">
                {slo.status === 'satisfied'
                  ? 'Objective satisfied — observed success meets the configured target.'
                  : slo.status === 'exhausted'
                    ? 'Objective exhausted — observed failures exceed error budget.'
                    : 'Insufficient data — denominator is zero.'}
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="metrics" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Canonical Metric Registry
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  {`Approved bounded labels: ${[...APPROVED_METRIC_ATTRIBUTES].join(', ')} (OBS-010)`}
                </p>
              </div>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Owner</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {METRIC_REGISTRY.map((m) => (
                    <TableRow key={m.name}>
                      <TableCell className="font-mono text-xs">{m.name}</TableCell>
                      <TableCell>
                        <Badge tone="neutral">{m.type}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{m.unit}</TableCell>
                      <TableCell className="text-xs">{m.owner}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="health" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Component Health Matrix
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  No fabricated health scores; unpolled components report unknown or not-configured.
                </p>
              </div>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Component</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Evidence Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {COMPONENT_HEALTH.map((h) => (
                    <TableRow key={h.component}>
                      <TableCell className="text-xs font-medium">{h.component}</TableCell>
                      <TableCell>
                        <Badge tone={healthTone(h.status)}>{h.status}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{h.source}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="alerts" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium text-[var(--foreground)]">
                    Declarative Alert Lifecycle (Sample)
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Acknowledgement never marks an active violation resolved; missing data evaluates
                    to no-data.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAlertAcked((a) => !a)}>
                  {alertAcked ? 'Clear acknowledgement' : 'Acknowledge queue alert'}
                </Button>
              </div>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rule</TableHead>
                    <TableHead>Condition</TableHead>
                    <TableHead>State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-mono text-xs">alert-queue-backlog</TableCell>
                    <TableCell className="text-xs">pending &gt; 100 (sample: 140)</TableCell>
                    <TableCell>
                      <Badge tone={healthTone(queueAlertState)}>{queueAlertState}</Badge>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">alert-missing-metrics</TableCell>
                    <TableCell className="text-xs">push p95 &gt; 2000ms (sample: null)</TableCell>
                    <TableCell>
                      <Badge tone={healthTone(noDataAlertState)}>{noDataAlertState}</Badge>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
