import { describe, expect, it } from 'vitest';
import { RECRUITER_DEMO_STEPS, getRecruiterDemoStep } from './recruiter-demo.js';

describe('Phase 40 — Recruiter Guided Demo State Model', () => {
  it('progresses from 100 initial stock to 70 converged stock with exactly 2 unique effects', () => {
    expect(RECRUITER_DEMO_STEPS).toHaveLength(7);

    const first = getRecruiterDemoStep(0);
    expect(first.authoritativeStock).toBe(100);
    expect(first.pendingOperations).toBe(0);
    expect(first.uniqueAuthoritativeEffects).toBe(0);

    const dupStep = getRecruiterDemoStep(4);
    expect(dupStep.deliveryAttempts).toBe(4);
    expect(dupStep.uniqueAuthoritativeEffects).toBe(2);
    expect(dupStep.authoritativeStock).toBe(70);

    const last = getRecruiterDemoStep(99);
    expect(last.stepNumber).toBe(7);
    expect(last.deviceAStock).toBe(70);
    expect(last.deviceBStock).toBe(70);
    expect(last.authoritativeStock).toBe(70);
    expect(last.pendingOperations).toBe(0);
  });
});
