import { useState } from 'react';
import {
  RECRUITER_DEMO_STEPS,
  getRecruiterDemoStep,
  simulateDuplicateDeliveryInventory,
} from '@synclab/core';
import { Badge, Button, Icon, Switch } from '@synclab/ui';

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
      <div className="flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="neutral">
                Step {step.stepNumber} / {RECRUITER_DEMO_STEPS.length}
              </Badge>
              <Badge tone={step.deviceAStatus === 'online' ? 'success' : 'warning'}>
                Device A: {step.deviceAStatus}
              </Badge>
            </div>
            <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
              @synclab/core model
            </span>
          </div>

          <div>
            <h3 className="text-lg font-semibold tracking-[-0.015em] text-[var(--foreground)]">
              {step.title}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--foreground-secondary)]">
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
                className={`h-2 rounded-full transition-colors ${
                  idx === stepIndex
                    ? 'bg-[var(--foreground)]'
                    : idx < stepIndex
                      ? 'bg-[var(--success-foreground)]/70'
                      : 'bg-[var(--border-strong)]/60 hover:bg-[var(--border-strong)]'
                }`}
              />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Authoritative stock</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                {step.authoritativeStock}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Device A / B</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                {step.deviceAStock} / {step.deviceBStock}
              </p>
            </div>
            <div className="col-span-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3 sm:col-span-1">
              <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Attempts / Effects</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                {step.deliveryAttempts} / {step.uniqueAuthoritativeEffects}
              </p>
            </div>
          </div>

          <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 font-mono text-xs text-[var(--foreground-secondary)]">
            {step.outcomeNote}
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
      <div className="flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              Duplicate-delivery experiment
            </h3>
            <Badge tone={dupSim.invariantViolated ? 'danger' : 'success'}>
              {dupSim.invariantViolated ? 'Invariant broken' : 'Invariant intact'}
            </Badge>
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            Start with 100 units. Device A sells 10 offline, Device B sells 20 online. Toggle
            idempotency to see what happens when <code className="font-mono">op_a</code> is
            redelivered.
          </p>

          <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] px-3.5 py-3">
            <span className="text-xs font-medium text-[var(--foreground)]">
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
              <span className="text-[var(--foreground-muted)]">Duplicate retries of op_a</span>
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
                  className={`rounded-[var(--radius-sm)] border py-1.5 font-mono text-xs transition-colors ${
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

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Expected stock</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                {dupSim.expectedStock}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="text-[0.6875rem] text-[var(--foreground-muted)]">Resulting stock</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold ${
                  dupSim.invariantViolated
                    ? 'text-[var(--danger-foreground)]'
                    : 'text-[var(--success-foreground)]'
                }`}
              >
                {dupSim.actualStock}
              </p>
            </div>
          </div>
        </div>

        <p className="mt-4 border-t border-[var(--border)] pt-3 text-[0.6875rem] text-[var(--foreground-subtle)]">
          Duplicate effects recorded:{' '}
          <span className="font-mono text-[var(--foreground)]">{dupSim.duplicateEffects}</span> ·
          Local educational model (does not call live cloud APIs).
        </p>
      </div>
    </div>
  );
}
