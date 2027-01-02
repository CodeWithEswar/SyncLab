import { useState } from 'react';
import {
  OP_8F21_INITIAL_STATE,
  advanceOp8f21Demo,
  deriveOperationStatus,
  type Op8f21LifecycleState,
} from '@synclab/core';
import {
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Icon,
  Sheet,
  SheetContent,
  cn,
} from '@synclab/ui';
import { formatOperationStatusLabel, operationStatusTone } from './operations-api';

interface SimulatorStepMeta {
  readonly id: Op8f21LifecycleState['step'];
  readonly title: string;
  readonly detail: string;
  readonly actionLabel?: string;
  readonly action?: 'persist' | 'dispatch' | 'reconcile' | 'apply_receipt';
}

const SIMULATOR_STEPS: readonly SimulatorStepMeta[] = [
  {
    id: 'not_created',
    title: 'Local operation persisted',
    detail: 'Commit op_8f21 (-10 units) and its durable outbox entry atomically.',
    actionLabel: 'Persist local operation',
    action: 'persist',
  },
  {
    id: 'local_persisted',
    title: 'Server committed; acknowledgement lost',
    detail: 'Dispatch op_8f21. The server commits (90 units), then the response is dropped.',
    actionLabel: 'Dispatch operation',
    action: 'dispatch',
  },
  {
    id: 'dispatched_lost_ack',
    title: 'Existing receipt recovered',
    detail: 'Reconcile via receipt lookup using the same operationId — zero duplicate effect.',
    actionLabel: 'Reconcile lost acknowledgement',
    action: 'reconcile',
  },
  {
    id: 'reconciled',
    title: 'Receipt applied locally',
    detail: 'Apply the recovered receipt so the local queue marks op_8f21 acknowledged.',
    actionLabel: 'Apply receipt locally',
    action: 'apply_receipt',
  },
];

const STEP_INDEX: Readonly<Record<Op8f21LifecycleState['step'], number>> = {
  not_created: 0,
  local_persisted: 1,
  dispatched_lost_ack: 2,
  reconciled: 3,
  receipt_applied: 4,
};

export interface LifecycleSimulatorSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * Isolated educational lost-acknowledgement recovery simulator (`OPS-002`, `OPS-006`–`008`).
 * Never modifies actual operations, devices, queues, receipts, or observability metrics.
 */
export function LifecycleSimulatorSheet({ open, onOpenChange }: LifecycleSimulatorSheetProps) {
  const [sim, setSim] = useState<Op8f21LifecycleState>(OP_8F21_INITIAL_STATE);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const currentIdx = STEP_INDEX[sim.step];
  const activeStep = SIMULATOR_STEPS[currentIdx];
  const derivedStatus = deriveOperationStatus(sim.dimensions);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Operation lifecycle simulator"
        description="Interactive educational model only. No actual database mutations are performed."
        className="w-[min(32rem,100%)]"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSim(OP_8F21_INITIAL_STATE)}
              disabled={sim.step === 'not_created'}
            >
              Reset
            </Button>
            {activeStep?.action ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const nextAction = activeStep.action;
                  if (nextAction) setSim((s) => advanceOp8f21Demo(s, nextAction));
                }}
              >
                {activeStep.actionLabel}
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono text-xs font-medium text-[var(--foreground)]">op_8f21</span>
              <span className="text-xs text-[var(--foreground-muted)]">· Device Alpha · Sell 10 units</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge size="compact" tone="info">
                Simulation
              </Badge>
              <Badge size="compact" tone={operationStatusTone(derivedStatus)}>
                {formatOperationStatusLabel(derivedStatus)}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-[0.6875rem] text-[var(--foreground-muted)]">Inventory</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {sim.serverInventory}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-[0.6875rem] text-[var(--foreground-muted)]">Attempts</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {sim.pushAttempts}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="text-[0.6875rem] text-[var(--foreground-muted)]">Effects</span>
              <p className="mt-1 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums">
                {sim.serverEffects}
              </p>
            </div>
          </div>

          <ol className="space-y-2.5" aria-label="Recovery lifecycle steps">
            {SIMULATOR_STEPS.map((step, index) => {
              const completed = currentIdx > index;
              const isCurrent = currentIdx === index;
              return (
                <li
                  key={step.id}
                  className={cn(
                    'flex items-start gap-3 rounded-[var(--radius-panel)] border p-3.5 transition-colors',
                    isCurrent
                      ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/25'
                      : 'border-[var(--border)] bg-[var(--surface)]',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold',
                      completed
                        ? 'bg-[var(--success-bg)] text-[var(--success-foreground)]'
                        : isCurrent
                          ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'bg-[var(--surface-elevated)] text-[var(--foreground-muted)]',
                    )}
                  >
                    {completed ? <Icon name="check" size={12} /> : index + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-[var(--foreground)]">{step.title}</p>
                      {isCurrent ? (
                        <Badge size="compact" tone="info">
                          Current step
                        </Badge>
                      ) : completed ? (
                        <Badge size="compact" tone="success">
                          Completed
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                      {step.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <span>State dimensions &amp; event log</span>
                <Icon name={detailsOpen ? 'chevronUp' : 'chevronDown'} size={14} />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2 space-y-3">
              <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] text-xs">
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Local mutation</dt>
                  <dd className="font-mono text-[var(--foreground)]">{sim.dimensions.localMutation}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Delivery state</dt>
                  <dd className="font-mono text-[var(--foreground)]">{sim.dimensions.delivery}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Authoritative outcome</dt>
                  <dd className="font-mono text-[var(--foreground)]">
                    {sim.dimensions.authoritativeOutcome}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <dt className="text-[var(--foreground-muted)]">Receipt state</dt>
                  <dd className="font-mono text-[var(--foreground)]">{sim.dimensions.receipt}</dd>
                </div>
              </dl>

              <div className="max-h-40 overflow-y-auto rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-dark)] p-3 font-mono text-[0.6875rem] leading-relaxed text-[var(--foreground-dark)]">
                {sim.eventLog.map((entry) => (
                  <div key={entry}>{entry}</div>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </SheetContent>
    </Sheet>
  );
}
