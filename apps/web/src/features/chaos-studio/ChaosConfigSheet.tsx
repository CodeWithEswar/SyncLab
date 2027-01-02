import { useEffect, useState } from 'react';
import { FLAGSHIP_SCENARIOS, type ChaosScenarioV1 } from '@synclab/core';
import {
  Accordion,
  Badge,
  Button,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Select,
  Sheet,
  SheetContent,
} from '@synclab/ui';
import type { ProjectDeviceOption } from '../operation-studio/operations-api';

export interface ChaosConfigDraft {
  readonly scenarioId: string;
  readonly seed: string;
  readonly selectedDeviceIds: readonly string[];
}

export interface ChaosConfigSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly mode: 'lab' | 'project';
  readonly scenario: ChaosScenarioV1 | undefined;
  readonly initialDraft: ChaosConfigDraft;
  readonly projectDevices: readonly ProjectDeviceOption[];
  readonly devicesLoading?: boolean;
  readonly onApply: (draft: ChaosConfigDraft) => void;
  readonly onOpenDevices: () => void;
}

const SCENARIO_OPTIONS = FLAGSHIP_SCENARIOS.map((s) => ({
  value: s.scenarioId,
  label: s.name,
}));

/**
 * Responsive configuration Sheet separating draft chaos configuration from the
 * active compiled execution plan (zero DB writes or compilation on keystroke).
 */
export function ChaosConfigSheet({
  open,
  onOpenChange,
  mode,
  scenario,
  initialDraft,
  projectDevices,
  devicesLoading = false,
  onApply,
  onOpenDevices,
}: ChaosConfigSheetProps) {
  const [draft, setDraft] = useState<ChaosConfigDraft>(initialDraft);

  useEffect(() => {
    if (open) {
      setDraft(initialDraft);
    }
  }, [initialDraft, open]);

  const activeScenario =
    FLAGSHIP_SCENARIOS.find((s) => s.scenarioId === draft.scenarioId) ?? scenario;

  const toggleProjectDevice = (id: string) => {
    setDraft((prev) => {
      const exists = prev.selectedDeviceIds.includes(id);
      return {
        ...prev,
        selectedDeviceIds: exists
          ? prev.selectedDeviceIds.filter((d) => d !== id)
          : [...prev.selectedDeviceIds, id],
      };
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        title="Configure experiment"
        description={
          mode === 'project'
            ? 'Adjust scenario template, target project devices, and deterministic seed.'
            : 'Configure isolated laboratory scenario parameters before running.'
        }
        className="w-full max-w-lg"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setDraft({
                  scenarioId:
                    FLAGSHIP_SCENARIOS[0]?.scenarioId ?? 'scn-network-partition-challenge',
                  seed: String(FLAGSHIP_SCENARIOS[0]?.seed ?? '2027'),
                  selectedDeviceIds: [],
                })
              }
            >
              Reset draft
            </Button>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  onApply(draft);
                  onOpenChange(false);
                }}
              >
                Apply configuration
              </Button>
            </div>
          </div>
        }
      >
        <div className="min-w-0 space-y-4">
          <FormField>
            <FieldLabel htmlFor="chaos-config-scenario">Scenario template</FieldLabel>
            <Select
              id="chaos-config-scenario"
              value={draft.scenarioId}
              onValueChange={(value) => {
                const next = FLAGSHIP_SCENARIOS.find((s) => s.scenarioId === value);
                setDraft((prev) => ({
                  ...prev,
                  scenarioId: value,
                  seed: next ? String(next.seed) : prev.seed,
                }));
              }}
              options={SCENARIO_OPTIONS}
            />
          </FormField>

          {activeScenario ? (
            <div className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/35 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--foreground)]">
                  {activeScenario.name}
                </span>
                <Badge tone="neutral" size="compact">
                  {activeScenario.actions.length} stages ·{' '}
                  {Math.round(activeScenario.durationMs / 1000)}s
                </Badge>
              </div>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                {activeScenario.hypothesis}
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel>Target devices</FieldLabel>
              <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                {mode === 'project'
                  ? `${draft.selectedDeviceIds.length} selected`
                  : `${activeScenario?.targetDeviceIds.length ?? 0} lab replicas`}
              </span>
            </div>

            {mode === 'project' ? (
              devicesLoading ? (
                <p className="text-xs text-[var(--foreground-muted)]">Loading project devices…</p>
              ) : projectDevices.length === 0 ? (
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] p-4">
                  <EmptyState
                    icon="device"
                    title="No registered devices"
                    description="Register devices in Device Studio to target real project replicas."
                    primaryAction={
                      <Button
                        size="compact"
                        variant="secondary"
                        onClick={() => {
                          onOpenChange(false);
                          onOpenDevices();
                        }}
                      >
                        Open Devices
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="grid gap-1.5">
                  {projectDevices.map((dev) => {
                    const selected = draft.selectedDeviceIds.includes(dev.id);
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleProjectDevice(dev.id)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-panel)] border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                          selected
                            ? 'border-[var(--border-interactive,var(--focus-ring))] bg-[var(--selected-background)]/40 text-[var(--foreground)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Icon name="device" size={14} className="shrink-0" />
                          <span className="truncate font-medium text-[var(--foreground)]">
                            {dev.name}
                          </span>
                        </span>
                        <Badge tone={selected ? 'info' : 'neutral'} size="compact">
                          {selected ? 'Selected' : dev.deviceProfile}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="flex flex-wrap gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3">
                {(activeScenario?.targetDeviceIds ?? []).map((id) => (
                  <Badge key={id} tone="neutral" size="compact" className="font-mono">
                    <Icon name="device" size={11} />
                    {id}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-4 [&>*]:border-b-0">
            <Accordion title="Advanced & safety limits" variant="settings">
              <div className="space-y-3 pt-1">
                <FormField>
                  <FieldLabel htmlFor="chaos-config-seed">Deterministic seed</FieldLabel>
                  <Input
                    id="chaos-config-seed"
                    value={draft.seed}
                    maxLength={64}
                    onChange={(e) => setDraft((prev) => ({ ...prev, seed: e.target.value }))}
                  />
                </FormField>
                {activeScenario ? (
                  <dl className="divide-y divide-[var(--border)] text-xs">
                    {[
                      ['Max actions', String(activeScenario.budget.maxActions)],
                      ['Max operations', String(activeScenario.budget.maxOperations)],
                      ['Max duration', `${activeScenario.budget.maxDurationMs / 1000}s`],
                      [
                        'Recovery deadline',
                        `${activeScenario.recoveryPolicy.recoveryDeadlineMs / 1000}s`,
                      ],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between gap-2 py-2">
                        <dt className="text-[var(--foreground-muted)]">{label}</dt>
                        <dd className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            </Accordion>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
