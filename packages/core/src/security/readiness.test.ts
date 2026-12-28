import { describe, expect, it } from 'vitest';
import {
  SECURITY_RELEASE_GATES,
  evaluateSecurityReadiness,
  type SecurityGateStatus,
} from './readiness.js';

describe('Phase 36 — Security Release Readiness Evaluator', () => {
  it('defaults to verification_incomplete with 12 unknown gates and never treats unknown as pass', () => {
    const empty = evaluateSecurityReadiness({});
    expect(empty.verdict).toBe('verification_incomplete');
    expect(empty.passed).toBe(0);
    expect(empty.unknown).toBe(SECURITY_RELEASE_GATES.length);
  });

  it('prioritizes failed > blocked > unknown > ready_for_review', () => {
    const allPass: Record<string, SecurityGateStatus> = {};
    for (const g of SECURITY_RELEASE_GATES) allPass[g.id] = 'pass';
    expect(evaluateSecurityReadiness(allPass).verdict).toBe('ready_for_review');

    expect(evaluateSecurityReadiness({ ...allPass, supabase_rls: 'blocked' }).verdict).toBe(
      'blocked',
    );
    expect(
      evaluateSecurityReadiness({ ...allPass, supabase_rls: 'blocked', auth: 'fail' }).verdict,
    ).toBe('failed');
  });
});
