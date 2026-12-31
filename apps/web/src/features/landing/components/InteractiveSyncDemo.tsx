import { useState } from 'react';
import {
  RECRUITER_DEMO_STEPS,
  getRecruiterDemoStep,
  simulateDuplicateDeliveryInventory,
} from '@synclab/core';
import { Badge, Button, Icon, Switch } from '@synclab/ui';

function StockLevel({
  label,
  value,
  tone = 'var(--information-foreground)',
}: {
  readonly label: string;
  readonly value: number;
  readonly tone?: string;
}) {
  return (
    <div className="grid grid-cols-[5rem_1fr_2rem] items-center gap-3 text-sm">
      <span>{label}</span>
      <div
        aria-hidden="true"
        className="h-4 overflow-hidden rounded-sm bg-[var(--surface-elevated)]"
        style={{
          maskImage:
            'repeating-linear-gradient(90deg, black 0 calc(10% - 3px),transparent calc(10% - 3px) 10%)',
        }}
      >
        <div
          className="h-full origin-left motion-safe:transition-transform motion-safe:duration-500"
          style={{ background: tone, transform: `scaleX(${value / 100})` }}
        />
      </div>
      <span className="text-right font-mono">{value}</span>
    </div>
  );
}

/**
 * Interactive landing demonstration strictly reusing @synclab/core models (LANDING-005).
 * Clearly labeled as a local educational state simulation (does not execute live cloud infra).
 */
export function InteractiveSyncDemo() {
  const [stepIndex, setStepIndex] = useState(0);
  const [duplicateDeliveries, setDuplicateDeliveries] = useState(3);
  const [idempotencyEnabled, setIdempotencyEnabled] = useState(true);

  const step = getRecruiterDemoStep(stepIndex);
  const dupSim = simulateDuplicateDeliveryInventory({
    initialInventory: 100,
    deviceASale: 10,
    deviceBSale: 20,
    duplicateDeliveriesOfA: duplicateDeliveries,
    idempotencyEnabled,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      {/* Left: 7-step @synclab/core walkthrough */}
      <div className="flex min-w-0 flex-col justify-between rounded-[var(--radius-xl)] bg-[var(--background)] p-4 sm:p-8">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge size="compact" tone="neutral">
                Step {step.stepNumber} / {RECRUITER_DEMO_STEPS.length}
              </Badge>
              <Badge
                size="compact"
                icon={step.deviceAStatus === 'online' ? 'network' : 'networkOff'}
                tone={step.deviceAStatus === 'online' ? 'success' : 'warning'}
              >
                Device A: {step.deviceAStatus}
              </Badge>
            </div>
          </div>

          <div aria-live="polite">
            <h3 className="text-xl font-semibold tracking-[-0.015em] text-[var(--foreground)]">
              {step.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-secondary)]">
              {step.summary}
            </p>
          </div>

          {/* Step rail */}
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Simulation steps">
            {RECRUITER_DEMO_STEPS.map((entry, idx) => (
              <button
                key={entry.stepNumber}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Go to step ${entry.stepNumber}: ${entry.title}`}
                aria-current={idx === stepIndex ? 'step' : undefined}
                className={`h-6 rounded-full border-y-8 border-transparent bg-clip-padding transition-colors ${
                  idx === stepIndex
                    ? 'bg-[var(--foreground)]'
                    : idx < stepIndex
                      ? 'bg-[var(--success-foreground)]/70'
                      : 'bg-[var(--border-strong)]/60 hover:bg-[var(--border-strong)]'
                }`}
              />
            ))}
          </div>

          <div className="space-y-3" role="group" aria-label="Stock in units">
            <StockLevel
              label="Device A"
              value={step.deviceAStock}
              tone={
                step.deviceAStatus === 'offline'
                  ? 'var(--warning-foreground)'
                  : 'var(--information-foreground)'
              }
            />
            <StockLevel
              label="Server"
              value={step.authoritativeStock}
              tone="var(--success-foreground)"
            />
            <StockLevel label="Device B" value={step.deviceBStock} />
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            {step.outcomeNote}
          </p>
          <p className="font-mono text-xs text-[var(--foreground-muted)]">
            Attempts {step.deliveryAttempts} · Effects {step.uniqueAuthoritativeEffects} · Pending{' '}
            {step.pendingOperations}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              Previous
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={stepIndex >= RECRUITER_DEMO_STEPS.length - 1}
              onClick={() => setStepIndex((i) => Math.min(RECRUITER_DEMO_STEPS.length - 1, i + 1))}
              trailingIcon={<Icon name="arrowRight" size={14} />}
            >
              Next step
            </Button>
          </div>
          <Button variant="ghost" size="compact" onClick={() => setStepIndex(0)}>
            Reset
          </Button>
        </div>
      </div>

      {/* Right: Interactive idempotency toggle backed by simulateDuplicateDeliveryInventory */}
      <div className="flex min-w-0 flex-col justify-between rounded-[var(--radius-xl)] bg-[var(--background)] p-4 sm:p-8">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl tracking-tight font-semibold text-[var(--foreground)]">
              Retry a sale
            </h3>
            <Badge
              icon={dupSim.invariantViolated ? 'error' : 'check'}
              tone={dupSim.invariantViolated ? 'danger' : 'success'}
            >
              {dupSim.invariantViolated ? 'Invariant broken' : 'Invariant intact'}
            </Badge>
          </div>
          <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
            Start with 100 units. A sells 10 offline and B sells 20 online. What happens if A sends
            the sale again?
          </p>

          <div className="flex items-center justify-between gap-3 border-y border-[var(--border)] py-4">
            <span className="text-sm font-medium text-[var(--foreground)]">
              Transactional idempotency
            </span>
            <Switch
              checked={idempotencyEnabled}
              onCheckedChange={setIdempotencyEnabled}
              aria-label="Toggle transactional idempotency"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--foreground-muted)]">Extra attempts by A</span>
              <span className="font-mono font-medium text-[var(--foreground)]">
                {duplicateDeliveries}×
              </span>
            </div>
            <div
              className="grid grid-cols-5 gap-1.5"
              role="group"
              aria-label="Duplicate retry count"
            >
              {[0, 1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setDuplicateDeliveries(count)}
                  aria-pressed={duplicateDeliveries === count}
                  className={`rounded-[var(--radius-sm)] border py-2 font-mono text-sm transition-colors ${
                    duplicateDeliveries === count
                      ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                      : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {count}×
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-3" aria-live="polite">
            <StockLevel
              label="Expected"
              value={dupSim.expectedStock}
              tone="var(--foreground-muted)"
            />
            <StockLevel
              label="Actual"
              value={dupSim.actualStock}
              tone={
                dupSim.invariantViolated ? 'var(--danger-foreground)' : 'var(--success-foreground)'
              }
            />
            <p className="text-sm text-[var(--foreground-muted)]">
              {dupSim.duplicateEffects === 0
                ? 'Each sale counted once.'
                : `Extra units deducted: ${dupSim.expectedStock - dupSim.actualStock}`}
            </p>
          </div>
        </div>
        <p className="mt-5 border-t border-[var(--border)] pt-4 text-xs text-[var(--foreground-muted)]">
          Duplicate effects: {dupSim.duplicateEffects} · Local @synclab/core model
        </p>
      </div>
    </div>
  );
}
