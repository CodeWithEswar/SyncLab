import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  APPROVED_METRIC_ATTRIBUTES,
  METRIC_REGISTRY,
  evaluateEventBasedSlo,
  type MetricDefinition,
} from '@synclab/core';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  FieldDescription,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Progress,
  Select,
  Sheet,
  SheetContent,
  Switch,
} from '@synclab/ui';
import {
  SLO_TARGET_OPTIONS,
  formatCompactAge,
  formatHealthLabel,
  healthTone,
  type StoredAlertRule,
  type UnifiedServiceItem,
} from './observability-api';

const SLO_TARGETS = [
  { label: '99%', value: 0.99 },
  { label: '99.5%', value: 0.995 },
  { label: '99.9%', value: 0.999 },
  { label: '99.99%', value: 0.9999 },
] as const;

export interface SloSimulatorSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly defaultTargetRatio: number;
}

/**
 * Dedicated educational SLO & error budget simulator sheet (`OBS-002`).
 * Strictly isolated from live observed reliability metrics.
 */
export function SloSimulatorSheet({
  open,
  onOpenChange,
  defaultTargetRatio,
}: SloSimulatorSheetProps) {
  const [eligibleText, setEligibleText] = useState('10000');
  const [badText, setBadText] = useState('25');
  const [targetRatio, setTargetRatio] = useState(defaultTargetRatio);

  const slo = useMemo(
    () =>
      evaluateEventBasedSlo({
        eligibleEvents: Number(eligibleText) || 0,
        badEvents: Number(badText) || 0,
        targetRatio,
      }),
    [eligibleText, badText, targetRatio],
  );

  const consumedPct =
    slo.consumedBudgetRatio === null
      ? 0
      : Number.isFinite(slo.consumedBudgetRatio)
        ? Math.min(100, Math.max(0, slo.consumedBudgetRatio * 100))
        : 100;

  const reset = () => {
    setEligibleText('10000');
    setBadText('25');
    setTargetRatio(0.995);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="SLO error budget simulator"
        description="Educational event-based model. Never mixed into live reliability metrics."
        className="w-[min(30rem,100%)]"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button size="sm" variant="outline" onClick={reset}>
              Reset simulation
            </Button>
            <Button size="sm" variant="primary" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge size="compact" tone="info">
              Simulated model
            </Badge>
            <Badge size="compact" tone={healthTone(slo.status)}>
              SLO: {slo.status}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="slo-sim-eligible">Eligible operations</FieldLabel>
              <Input
                id="slo-sim-eligible"
                type="number"
                min={0}
                value={eligibleText}
                onChange={(e) => setEligibleText(e.target.value)}
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="slo-sim-bad">Failed operations</FieldLabel>
              <Input
                id="slo-sim-bad"
                type="number"
                min={0}
                value={badText}
                onChange={(e) => setBadText(e.target.value)}
              />
            </FormField>
          </div>

          <div className="space-y-2">
            <span className="text-[0.8125rem] font-medium text-[var(--foreground-secondary)]">
              Target objective
            </span>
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

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <span className="text-xs text-[var(--foreground-muted)]">Observed success rate</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {slo.observedSuccessRate !== null
                  ? `${(slo.observedSuccessRate * 100).toFixed(3)}%`
                  : 'insufficient data'}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <span className="text-xs text-[var(--foreground-muted)]">Allowed bad events</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {slo.allowedBadEvents}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <span className="text-xs text-[var(--foreground-muted)]">Budget consumed</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {slo.consumedBudgetRatio === null
                  ? '—'
                  : Number.isFinite(slo.consumedBudgetRatio)
                    ? `${(slo.consumedBudgetRatio * 100).toFixed(1)}%`
                    : 'Infinity'}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <span className="text-xs text-[var(--foreground-muted)]">Remaining bad events</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {slo.remainingBadEvents}
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--foreground-muted)]">Error budget consumption</span>
              <span className="font-mono text-[var(--foreground)] tabular-nums">
                {slo.consumedBudgetRatio === null
                  ? '—'
                  : Number.isFinite(slo.consumedBudgetRatio)
                    ? `${(slo.consumedBudgetRatio * 100).toFixed(1)}%`
                    : '>100%'}
              </span>
            </div>
            <Progress
              value={consumedPct}
              label="Simulated error budget consumption"
            />
            <p className="text-xs text-[var(--foreground-muted)]">
              {slo.status === 'satisfied'
                ? 'Objective satisfied — simulated failures remain within the configured budget.'
                : slo.status === 'exhausted'
                  ? 'Objective exhausted — exhausted error budgets are never silently clamped.'
                  : 'Insufficient data — denominator is zero.'}
            </p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export interface TelemetrySettingsSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly sloTargetRatio: number;
  readonly onSloTargetChange: (ratio: number) => void;
  readonly autoRefresh: boolean;
  readonly onAutoRefreshChange: (enabled: boolean) => void;
  readonly showSampleAlerts: boolean;
  readonly onShowSampleAlertsChange: (enabled: boolean) => void;
  readonly serverRejectedDimensions: number;
  readonly clientRejectedDimensions: number;
  readonly serverSeriesCount: number;
  readonly serverMaxSeries: number;
}

export function TelemetrySettingsSheet({
  open,
  onOpenChange,
  sloTargetRatio,
  onSloTargetChange,
  autoRefresh,
  onAutoRefreshChange,
  showSampleAlerts,
  onShowSampleAlertsChange,
  serverRejectedDimensions,
  clientRejectedDimensions,
  serverSeriesCount,
  serverMaxSeries,
}: TelemetrySettingsSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Telemetry settings"
        className="w-[min(28rem,100%)]"
        footer={
          <Button
            size="sm"
            variant="primary"
            className="w-full justify-center sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        }
      >
        <div className="space-y-5">
          <FormField>
            <FieldLabel htmlFor="obs-slo-target">Default SLO target</FieldLabel>
            <Select
              id="obs-slo-target"
              value={String(sloTargetRatio)}
              onValueChange={(value) => {
                const parsed = Number(value);
                if (Number.isFinite(parsed) && parsed > 0 && parsed <= 1) {
                  onSloTargetChange(parsed);
                }
              }}
              options={SLO_TARGET_OPTIONS.map((opt) => ({
                value: opt.value,
                label: `${opt.label} availability target`,
              }))}
            />
            <FieldDescription>
              Evaluates observed uptime and error budgets.
            </FieldDescription>
          </FormField>

          <div className="space-y-3.5 border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-[var(--foreground)]">Auto-refresh</p>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Poll every 60s while this tab is visible.
                </p>
              </div>
              <Switch
                aria-label="Toggle auto-refresh probes"
                checked={autoRefresh}
                onCheckedChange={onAutoRefreshChange}
                className="shrink-0"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-[var(--foreground)]">Sample alerts</p>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Preview firing and acknowledged rows in Alerts.
                </p>
              </div>
              <Switch
                aria-label="Toggle sample alert preview"
                checked={showSampleAlerts}
                onCheckedChange={onShowSampleAlertsChange}
                className="shrink-0"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <h3 className="text-[11px] font-semibold tracking-wider text-[var(--foreground-subtle)] uppercase">
              Collector &amp; cardinality guard
            </h3>
            <div className="space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[var(--foreground-muted)]">OTel Collector</span>
                <Badge size="compact" tone="neutral">
                  Not configured
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[var(--foreground-muted)]">Metric series</span>
                <span className="shrink-0 font-mono text-[var(--foreground)] tabular-nums">
                  {serverSeriesCount} / {serverMaxSeries}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[var(--foreground-muted)]">Rejected labels</span>
                <span className="shrink-0 font-mono text-[var(--foreground)] tabular-nums">
                  {serverRejectedDimensions} / {clientRejectedDimensions}
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs text-[var(--foreground-muted)]">
                Approved attributes (OBS-010)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[...APPROVED_METRIC_ATTRIBUTES].map((attr) => (
                  <Badge key={attr} size="compact" tone="neutral">
                    <span className="font-mono text-[11px]">{attr}</span>
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export interface ServiceDetailSheetProps {
  readonly service: UnifiedServiceItem | null;
  readonly onOpenChange: (open: boolean) => void;
}

export function ServiceDetailSheet({ service, onOpenChange }: ServiceDetailSheetProps) {
  return (
    <Sheet open={service !== null} onOpenChange={onOpenChange}>
      <SheetContent
        title={service?.name ?? 'Service details'}
        {...(service ? { description: `Evidence source: ${service.evidenceSource}` } : {})}
        className="w-[min(28rem,100%)]"
        footer={
          service?.studioPath ? (
            <Button asChild size="sm" variant="primary" trailingIcon={<Icon name="arrowRight" size={14} />}>
              <Link to={service.studioPath} onClick={() => onOpenChange(false)}>
                Open {service.studioLabel ?? 'studio'}
              </Link>
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          )
        }
      >
        {service ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge size="compact" tone={healthTone(service.status)}>
                {formatHealthLabel(service.status)}
              </Badge>
              {service.stale ? (
                <Badge size="compact" tone="warning">
                  Stale observation
                </Badge>
              ) : null}
              <Badge size="compact" tone="neutral">
                {service.group === 'server'
                  ? 'Platform & server'
                  : service.group === 'client'
                    ? 'Browser & local'
                    : 'Optional integration'}
              </Badge>
            </div>

            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--foreground-secondary)]">
              {service.reason}
            </div>

            <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] text-xs">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Component ID</dt>
                <dd className="font-mono text-[var(--foreground)]">{service.id}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Last observed</dt>
                <dd className="font-mono text-[var(--foreground)]">
                  {formatCompactAge(service.observedAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Latest latency</dt>
                <dd className="font-mono text-[var(--foreground)] tabular-nums">
                  {service.latencyMs !== null ? `${Math.round(service.latencyMs)} ms` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Range uptime</dt>
                <dd className="font-mono text-[var(--foreground)] tabular-nums">
                  {service.uptimePercent !== null ? `${service.uptimePercent.toFixed(2)}%` : 'No data yet'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Freshness TTL</dt>
                <dd className="font-mono text-[var(--foreground)] tabular-nums">
                  {service.freshnessTtlMs !== null ? `${Math.round(service.freshnessTtlMs / 1000)}s` : '—'}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export interface InspectedMetric {
  readonly definition: MetricDefinition;
  readonly observedValue: string;
  readonly sampleCount: number | null;
  readonly source: 'server' | 'client' | 'none';
}

export interface MetricDetailSheetProps {
  readonly metric: InspectedMetric | null;
  readonly onOpenChange: (open: boolean) => void;
}

export function MetricDetailSheet({ metric, onOpenChange }: MetricDetailSheetProps) {
  return (
    <Sheet open={metric !== null} onOpenChange={onOpenChange}>
      <SheetContent
        title={metric?.definition.name ?? 'Metric details'}
        {...(metric ? { description: metric.definition.description } : {})}
        className="w-[min(28rem,100%)]"
        footer={
          <Button size="sm" variant="primary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        }
      >
        {metric ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge size="compact" tone="neutral">
                {metric.definition.type}
              </Badge>
              <Badge size="compact" tone={metric.source === 'none' ? 'neutral' : 'success'}>
                {metric.source === 'server'
                  ? 'Live server'
                  : metric.source === 'client'
                    ? 'Browser session'
                    : 'Awaiting data'}
              </Badge>
            </div>

            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Current observed value</span>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                {metric.observedValue}
              </p>
              {metric.sampleCount !== null ? (
                <p className="mt-1 text-xs text-[var(--foreground-muted)] tabular-nums">
                  {metric.sampleCount} observation{metric.sampleCount === 1 ? '' : 's'} recorded
                </p>
              ) : null}
            </div>

            <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] text-xs">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Unit</dt>
                <dd className="font-mono text-[var(--foreground)]">{metric.definition.unit}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Owner</dt>
                <dd className="text-[var(--foreground)]">{metric.definition.owner}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-[var(--foreground-muted)]">Measurement boundary</dt>
                <dd className="font-mono text-[var(--foreground)]">
                  {metric.definition.measurementBoundary}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                Approved bounded attributes
              </span>
              <div className="flex flex-wrap gap-1.5">
                {metric.definition.approvedAttributes.map((attr) => (
                  <Badge key={attr} size="compact" tone="neutral">
                    <span className="font-mono">{attr}</span>
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export interface CreateAlertRuleDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCreate: (rule: StoredAlertRule) => void;
}

export function CreateAlertRuleDialog({
  open,
  onOpenChange,
  onCreate,
}: CreateAlertRuleDialogProps) {
  const [metricName, setMetricName] = useState(METRIC_REGISTRY[0]?.name ?? 'synclab.queue.pending');
  const [op, setOp] = useState<'gt' | 'gte' | 'lt'>('gt');
  const [thresholdText, setThresholdText] = useState('100');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'critical'>('warning');
  const [minSamplesText, setMinSamplesText] = useState('1');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const threshold = Number(thresholdText);
    const minSamples = Math.max(1, Math.floor(Number(minSamplesText) || 1));
    if (!Number.isFinite(threshold)) {
      setError('Enter a valid numeric threshold.');
      return;
    }
    setError(null);
    const slug = metricName.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    onCreate({
      ruleId: `custom-${slug}-${Date.now()}`,
      metricName,
      op,
      threshold,
      minSamples,
      severity,
      description: `Declarative rule: ${metricName} ${op === 'gt' ? '>' : op === 'gte' ? '>=' : '<'} ${threshold} (min ${minSamples} samples).`,
      builtin: false,
      acknowledged: false,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New alert rule"
        description="Declarative threshold rule evaluated without dynamic code execution (OBS-020)."
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" form="create-alert-rule-form">
              Add rule
            </Button>
          </>
        }
      >
        <form id="create-alert-rule-form" className="space-y-4" onSubmit={handleSubmit}>
          <FormField>
            <FieldLabel htmlFor="alert-metric">Metric</FieldLabel>
            <Select
              id="alert-metric"
              value={metricName}
              onValueChange={setMetricName}
              options={METRIC_REGISTRY.map((m) => ({
                value: m.name,
                label: `${m.name} (${m.unit})`,
              }))}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="alert-op">Operator</FieldLabel>
              <Select
                id="alert-op"
                value={op}
                onValueChange={(v) => setOp(v === 'gte' ? 'gte' : v === 'lt' ? 'lt' : 'gt')}
                options={[
                  { value: 'gt', label: 'Greater than (>)' },
                  { value: 'gte', label: 'At least (>=)' },
                  { value: 'lt', label: 'Less than (<)' },
                ]}
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="alert-threshold">Threshold</FieldLabel>
              <Input
                id="alert-threshold"
                type="number"
                value={thresholdText}
                onChange={(e) => setThresholdText(e.target.value)}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField>
              <FieldLabel htmlFor="alert-severity">Severity</FieldLabel>
              <Select
                id="alert-severity"
                value={severity}
                onValueChange={(v) =>
                  setSeverity(v === 'info' ? 'info' : v === 'critical' ? 'critical' : 'warning')
                }
                options={[
                  { value: 'info', label: 'Info' },
                  { value: 'warning', label: 'Warning' },
                  { value: 'critical', label: 'Critical' },
                ]}
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="alert-min-samples">Min samples</FieldLabel>
              <Input
                id="alert-min-samples"
                type="number"
                min={1}
                value={minSamplesText}
                onChange={(e) => setMinSamplesText(e.target.value)}
              />
            </FormField>
          </div>

          {error ? <p className="text-xs text-[var(--danger-foreground)]">{error}</p> : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
