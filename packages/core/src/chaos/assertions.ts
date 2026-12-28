import type {
  AssertionDefinition,
  AssertionResult,
  ExperimentObservationEvidence,
  ExperimentVerdict,
} from './contracts.js';

/**
 * Evaluates registered reliability assertions strictly from actual evidence (`CHAOS-016`–`018`).
 * Missing evidence ALWAYS returns `inconclusive` — NEVER silently converted to `passed`!
 */
export function evaluateReliabilityAssertions(
  definitions: readonly AssertionDefinition[],
  evidence: ExperimentObservationEvidence,
  nowIso = new Date().toISOString(),
): readonly AssertionResult[] {
  return definitions.map((def): AssertionResult => {
    switch (def.type) {
      case 'no_duplicate_effects': {
        if (evidence.coveredOperationCount === null || evidence.authoritativeEffectCount === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: 'authoritativeEffectCount <= coveredOperationCount',
            actual: 'missing evidence',
            reason: 'Receipt or effect counts unavailable; cannot claim no duplicates (CHAOS-017).',
            evaluatedAt: nowIso,
          };
        }
        const ok = evidence.authoritativeEffectCount <= evidence.coveredOperationCount;
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: ok ? 'passed' : 'failed',
          expected: `<= ${evidence.coveredOperationCount}`,
          actual: String(evidence.authoritativeEffectCount),
          reason: ok
            ? 'Every covered logical operation produced at most one authoritative effect.'
            : 'Duplicate authoritative effects detected!',
          evaluatedAt: nowIso,
        };
      }
      case 'no_lost_transactions': {
        if (evidence.lostTransactionCount === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: '0 lost transactions',
            actual: 'missing evidence',
            reason: 'Missing transaction fate evidence (CHAOS-017).',
            evaluatedAt: nowIso,
          };
        }
        const ok = evidence.lostTransactionCount === 0;
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: ok ? 'passed' : 'failed',
          expected: '0',
          actual: String(evidence.lostTransactionCount),
          reason: ok
            ? 'Zero lost transactions.'
            : `${evidence.lostTransactionCount} transaction(s) lost!`,
          evaluatedAt: nowIso,
        };
      }
      case 'replica_convergence': {
        if (evidence.replicasConverged === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: 'true',
            actual: 'unknown',
            reason: 'Convergence verification evidence unavailable.',
            evaluatedAt: nowIso,
          };
        }
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: evidence.replicasConverged ? 'passed' : 'failed',
          expected: 'true',
          actual: String(evidence.replicasConverged),
          reason: evidence.replicasConverged
            ? 'All target replicas converged at comparable boundary.'
            : 'Target replicas remain divergent after recovery.',
          evaluatedAt: nowIso,
        };
      }
      case 'inventory_equals': {
        if (evidence.finalInventoryValue === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: String(def.expectedValue),
            actual: 'missing evidence',
            reason: 'Final inventory value unavailable.',
            evaluatedAt: nowIso,
          };
        }
        const ok = evidence.finalInventoryValue === Number(def.expectedValue);
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: ok ? 'passed' : 'failed',
          expected: String(def.expectedValue),
          actual: String(evidence.finalInventoryValue),
          reason: ok
            ? `Final inventory matched expected ${String(def.expectedValue)}.`
            : `Expected ${String(def.expectedValue)}, observed ${evidence.finalInventoryValue}.`,
          evaluatedAt: nowIso,
        };
      }
      case 'domain_non_negative': {
        if (evidence.finalInventoryValue === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: '>= 0',
            actual: 'missing evidence',
            reason: 'Domain value unavailable for non-negative check.',
            evaluatedAt: nowIso,
          };
        }
        const ok = evidence.finalInventoryValue >= 0;
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: ok ? 'passed' : 'failed',
          expected: '>= 0',
          actual: String(evidence.finalInventoryValue),
          reason: ok ? 'Domain constraint satisfied.' : 'Negative domain value detected!',
          evaluatedAt: nowIso,
        };
      }
      case 'fault_overlays_cleaned': {
        if (evidence.remainingFaultOverlayCount === null) {
          return {
            assertionId: def.assertionId,
            type: def.type,
            severity: def.severity,
            status: 'inconclusive',
            expected: '0',
            actual: 'missing evidence',
            reason: 'Overlay cleanup count unavailable.',
            evaluatedAt: nowIso,
          };
        }
        const ok = evidence.remainingFaultOverlayCount === 0;
        return {
          assertionId: def.assertionId,
          type: def.type,
          severity: def.severity,
          status: ok ? 'passed' : 'failed',
          expected: '0',
          actual: String(evidence.remainingFaultOverlayCount),
          reason: ok ? 'All experiment-owned fault overlays removed.' : 'Dangling overlays remain.',
          evaluatedAt: nowIso,
        };
      }
    }
  });
}

export function computeExperimentVerdict(
  results: readonly AssertionResult[],
  cancelled = false,
): ExperimentVerdict {
  if (cancelled) return 'cancelled';
  const blocking = results.filter((r) => r.severity === 'critical' || r.severity === 'required');
  if (blocking.some((r) => r.status === 'failed')) return 'failed';
  if (blocking.some((r) => r.status === 'blocked')) return 'blocked';
  if (blocking.some((r) => r.status === 'inconclusive' || r.status === 'not-evaluated')) {
    return 'inconclusive';
  }
  return 'passed';
}
