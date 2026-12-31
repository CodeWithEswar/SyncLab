import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  FieldLabel,
  FormField,
  Icon,
  Input,
  KeyValueList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  Select,
  Tooltip,
  type SelectOption,
} from '@synclab/ui';
import { formatReadableBytes } from '../local-storage/schema-parser';
import { SANDBOX_CAPACITY_POLICY } from './scenarios';

export type ScenarioRunStatus = 'idle' | 'running' | 'paused' | 'completed';

const SIMULATOR_SPEED_OPTIONS: readonly SelectOption[] = [
  { value: '1400', label: '0.5×' },
  { value: '850', label: '1×' },
  { value: '560', label: '1.5×' },
  { value: '420', label: '2×' },
  { value: '220', label: '4×' },
];

export interface SimulatorControlPanelProps {
  readonly scenarioOptions: readonly SelectOption[];
  readonly selectedScenarioId: string;
  readonly selectedScenarioSummary: string;
  readonly onScenarioChange: (scenarioId: string) => void;
  readonly runStatus: ScenarioRunStatus;
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly lastStepSummary: string | null;
  readonly speedMs: string;
  readonly onSpeedChange: (speedMs: string) => void;
  readonly busy: boolean;
  readonly onRunOrResume: () => void;
  readonly onPause: () => void;
  readonly onStep: () => void;
  readonly onReset: () => void;
  readonly clockDisplay: string;
  readonly clockIso: string;
  // Categorized manual queue actions (progressive disclosure inside Actions dropdown)
  readonly hasRootRecord: boolean;
  readonly eligibleBatchCount: number;
  readonly expiredLeaseCount: number;
  readonly onAddOperation: () => void;
  readonly onAddDependentOperation: () => void;
  readonly onOpenCustomOperation: () => void;
  readonly onProcessNextBatch: () => void;
  readonly onAdvanceClockMs: (deltaMs: number) => void;
  readonly onRecoverExpiredClaims: () => void;
  // Overflow menu utilities
  readonly onOpenEngineInfo: () => void;
  readonly onInspectDiagnostics: () => void;
  readonly onCopyState: () => void;
  // Centralized simulation persistence actions
  readonly saveStatus?:
    'temporary' | 'saving_local' | 'saved_local' | 'syncing' | 'saved_cloud' | 'save_failed';
  readonly activeSessionName?: string | null;
  readonly onSaveSession?: () => void;
  readonly onOpenSavedSessions?: () => void;
  readonly onExportCurrent?: () => void;
}

const CLOCK_INCREMENTS = [
  { label: '+5 seconds', ms: 5_000 },
  { label: '+15 seconds', ms: 15_000 },
  { label: '+30 seconds', ms: 30_000 },
  { label: '+1 minute', ms: 60_000 },
] as const;

export function SimulatorControlPanel({
  scenarioOptions,
  selectedScenarioId,
  selectedScenarioSummary,
  onScenarioChange,
  runStatus,
  stepIndex,
  totalSteps,
  lastStepSummary,
  speedMs,
  onSpeedChange,
  busy,
  onRunOrResume,
  onPause,
  onStep,
  onReset,
  clockDisplay,
  clockIso,
  hasRootRecord,
  eligibleBatchCount,
  expiredLeaseCount,
  onAddOperation,
  onAddDependentOperation,
  onOpenCustomOperation,
  onProcessNextBatch,
  onAdvanceClockMs,
  onRecoverExpiredClaims,
  onOpenEngineInfo,
  onInspectDiagnostics,
  onCopyState,
  saveStatus = 'temporary',
  activeSessionName = null,
  onSaveSession,
  onOpenSavedSessions,
  onExportCurrent,
}: SimulatorControlPanelProps) {
  const [customClockOpen, setCustomClockOpen] = useState(false);
  const [customSecondsRaw, setCustomSecondsRaw] = useState('45');
  const [customClockError, setCustomClockError] = useState<string | null>(null);

  const clampedStep = Math.min(stepIndex, totalSteps);
  const progressPct = totalSteps > 0 ? Math.round((clampedStep / totalSteps) * 100) : 0;
  const isCompleted = runStatus === 'completed';
  const isRunning = runStatus === 'running';

  const primaryLabel = isCompleted ? 'Replay' : runStatus === 'paused' ? 'Resume' : 'Run scenario';

  const statusTone =
    runStatus === 'running'
      ? 'info'
      : runStatus === 'completed'
        ? 'success'
        : runStatus === 'paused'
          ? 'warning'
          : 'outline';

  const statusText =
    runStatus === 'running'
      ? 'Running'
      : runStatus === 'completed'
        ? 'Completed'
        : runStatus === 'paused'
          ? 'Paused'
          : 'Idle';

  const submitCustomClock = () => {
    const secs = Number.parseInt(customSecondsRaw, 10);
    if (!Number.isFinite(secs) || secs < 1 || secs > 86_400) {
      setCustomClockError('Enter a duration between 1 and 86,400 seconds.');
      return;
    }
    setCustomClockError(null);
    onAdvanceClockMs(secs * 1000);
    setCustomClockOpen(false);
  };

  return (
    <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
      {/* Row 1: Scenario selector (left) + Execution group (right on desktop, clean stacked row on mobile) */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 lg:max-w-[20rem]">
          <Select
            aria-label="Select simulation scenario"
            value={selectedScenarioId}
            onValueChange={onScenarioChange}
            options={scenarioOptions}
          />
        </div>

        {/* Execution controls: primary CTA + Step icon + readable Speed + Actions menu + Reset + More */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between lg:justify-end">
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            {isRunning ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onPause}
                className="h-9 flex-1 rounded-full px-3.5 text-xs whitespace-nowrap sm:flex-none"
              >
                <Icon name="pause" size={13} />
                Pause
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={onRunOrResume}
                className="h-9 flex-1 rounded-full px-3.5 text-xs whitespace-nowrap sm:flex-none"
              >
                <Icon name="play" size={13} />
                {primaryLabel}
              </Button>
            )}

            <Tooltip
              content={
                isCompleted ? 'Scenario complete — replay or switch scenarios' : 'Step forward'
              }
            >
              <Button
                type="button"
                variant="icon"
                size="sm"
                disabled={busy || isRunning || isCompleted}
                aria-label="Step forward"
                onClick={onStep}
                className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="arrowRight" size={15} />
              </Button>
            </Tooltip>

            <div className="w-[5.25rem] shrink-0 sm:w-[5.75rem]">
              <Select
                aria-label="Simulation speed"
                value={speedMs}
                onValueChange={onSpeedChange}
                options={SIMULATOR_SPEED_OPTIONS}
              />
            </div>
          </div>

          <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-1.5">
            {/* Progressive-disclosure manual queue operations */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label="Manual queue actions"
                  className="h-9 rounded-full px-3.5 text-xs whitespace-nowrap"
                >
                  Actions
                  <Icon name="chevronDown" size={13} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[14.5rem]">
                <DropdownMenuLabel>Operations</DropdownMenuLabel>
                <DropdownMenuItem disabled={busy} onSelect={onAddOperation}>
                  <Icon name="add" size={14} />
                  Add operation
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={busy || !hasRootRecord}
                  onSelect={onAddDependentOperation}
                >
                  <Icon name="hierarchy" size={14} />
                  Add dependent operation
                </DropdownMenuItem>
                <DropdownMenuItem disabled={busy} onSelect={onOpenCustomOperation}>
                  <Icon name="edit" size={14} />
                  Custom operation…
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>Processing</DropdownMenuLabel>
                <DropdownMenuItem disabled={eligibleBatchCount === 0} onSelect={onProcessNextBatch}>
                  <Icon name="queue" size={14} />
                  Process next batch
                  {eligibleBatchCount > 0 ? ` (${eligibleBatchCount})` : ''}
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>Simulation clock</DropdownMenuLabel>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Icon name="clock" size={14} />
                    Advance clock
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {CLOCK_INCREMENTS.map((inc) => (
                      <DropdownMenuItem key={inc.ms} onSelect={() => onAdvanceClockMs(inc.ms)}>
                        {inc.label}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setCustomClockOpen(true)}>
                      Custom duration…
                    </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>Recovery</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={expiredLeaseCount === 0}
                  onSelect={onRecoverExpiredClaims}
                >
                  <Icon name="recovery" size={14} />
                  Recover expired claims ({expiredLeaseCount})
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="flex shrink-0 items-center gap-1.5">
              <Tooltip content="Reset isolated simulator state">
                <Button
                  type="button"
                  variant="icon"
                  size="sm"
                  aria-label="Reset simulation"
                  disabled={busy && !isRunning}
                  onClick={onReset}
                  className="size-9 min-h-0 rounded-full border border-[var(--border)] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="recovery" size={15} />
                </Button>
              </Tooltip>

              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="icon"
                    size="sm"
                    aria-label="More simulation options"
                    className="size-9 min-h-0 rounded-full border border-[var(--border)] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="more" size={15} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[14rem]">
                  {onSaveSession ? (
                    <DropdownMenuItem onSelect={onSaveSession}>
                      <Icon name="storage" size={14} />
                      {activeSessionName ? 'Save checkpoint…' : 'Save simulation…'}
                    </DropdownMenuItem>
                  ) : null}
                  {onOpenSavedSessions ? (
                    <DropdownMenuItem onSelect={onOpenSavedSessions}>
                      <Icon name="folder" size={14} />
                      Saved simulations…
                    </DropdownMenuItem>
                  ) : null}
                  {onExportCurrent ? (
                    <DropdownMenuItem onSelect={onExportCurrent}>
                      <Icon name="download" size={14} />
                      Export JSON
                    </DropdownMenuItem>
                  ) : null}
                  {onSaveSession || onOpenSavedSessions || onExportCurrent ? (
                    <DropdownMenuSeparator />
                  ) : null}
                  <DropdownMenuItem onSelect={onOpenEngineInfo}>
                    <Icon name="info" size={14} />
                    Engine details
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onInspectDiagnostics}>
                    <Icon name="shield" size={14} />
                    Inspect diagnostics
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onCopyState}>
                    <Icon name="copy" size={14} />
                    Copy simulation state
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={onReset}>
                    <Icon name="delete" size={14} />
                    Reset simulation
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Compact unwrapped scenario description, inline progress, simulation clock & Popover info */}
      <div className="space-y-2 border-t border-[var(--border)]/70 pt-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-xs leading-relaxed text-[var(--foreground-muted)]">
            <span className="text-[var(--foreground-secondary)]">{selectedScenarioSummary}</span>
            {lastStepSummary ? (
              <span className="ml-1.5 font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                · {lastStepSummary}
              </span>
            ) : null}
          </p>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Badge
              tone={
                saveStatus === 'save_failed'
                  ? 'danger'
                  : saveStatus === 'saved_cloud' || saveStatus === 'saved_local'
                    ? 'success'
                    : saveStatus === 'saving_local' || saveStatus === 'syncing'
                      ? 'info'
                      : 'outline'
              }
              size="compact"
              className="shrink-0 whitespace-nowrap"
            >
              {saveStatus === 'saved_cloud'
                ? 'Saved cloud'
                : saveStatus === 'saved_local'
                  ? 'Saved local'
                  : saveStatus === 'saving_local' || saveStatus === 'syncing'
                    ? 'Saving…'
                    : saveStatus === 'save_failed'
                      ? 'Save failed'
                      : 'Temporary'}
            </Badge>
            <Badge tone={statusTone} size="compact" className="shrink-0 whitespace-nowrap">
              {statusText}
            </Badge>
            <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums whitespace-nowrap">
              Step {clampedStep} of {totalSteps}
            </span>
            <span
              className="inline-flex items-center gap-1 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums whitespace-nowrap"
              title={`Simulated clock: ${clockIso}`}
            >
              <Icon name="clock" size={12} />
              {clockDisplay}
            </span>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="compact"
                  aria-label="Simulation isolation info"
                  className="size-6 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={13} />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3 p-3.5 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge tone="info" size="compact">
                      Simulation mode
                    </Badge>
                    <Badge tone="outline" size="compact">
                      Isolated
                    </Badge>
                  </div>
                  <p className="leading-relaxed text-[var(--foreground-muted)]">
                    Operations execute against an isolated in-memory store and never modify cloud
                    project data or trigger real network requests.
                  </p>
                </div>
                <KeyValueList
                  items={[
                    { label: 'Engine', value: 'PersistentQueueEngine', mono: true },
                    { label: 'Storage', value: 'MemoryQueueStore', mono: true },
                    { label: 'Persistence', value: 'In-memory only' },
                    {
                      label: 'Sandbox cap',
                      value: `${SANDBOX_CAPACITY_POLICY.maxPendingOperations} ops / ${formatReadableBytes(SANDBOX_CAPACITY_POLICY.maxPendingBytes)}`,
                      mono: true,
                    },
                  ]}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <Progress value={progressPct} max={100} label="Scenario progress" />
      </div>

      {/* Validated Custom Clock Increment Dialog */}
      <Dialog open={customClockOpen} onOpenChange={setCustomClockOpen}>
        <DialogContent
          title="Advance simulation clock"
          description="Fast-forward only the isolated virtual clock. Real project timestamps and system time are unaffected."
          className="w-[calc(100vw-2rem)] max-w-sm"
        >
          <div className="space-y-3">
            <FormField>
              <FieldLabel htmlFor="sim-custom-clock-seconds">Seconds to advance</FieldLabel>
              <Input
                id="sim-custom-clock-seconds"
                type="number"
                min={1}
                max={86400}
                value={customSecondsRaw}
                onChange={(e) => setCustomSecondsRaw(e.target.value)}
              />
            </FormField>
            {customClockError ? (
              <p className="text-xs text-[var(--danger)]">{customClockError}</p>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setCustomClockOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={submitCustomClock}>
                Advance clock
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
