import type { QuiescenceEvidence, QuiescenceResult } from './contracts.js';

/**
 * Evaluates distributed quiescence strictly from durable coordinator evidence (`CONS-010`, `CONS-031`).
 * A quiet UI or open network connection never proves synchronization quiescence.
 */
export function evaluateQuiescence(evidence: QuiescenceEvidence | undefined): QuiescenceResult {
  if (!evidence) {
    return {
      status: 'unknown',
      safeForConvergenceClaim: false,
      explanation: 'Coordinator evidence is unavailable; cannot declare system quiescent.',
    };
  }
  if (!evidence.authenticated) {
    return {
      status: 'waiting_for_authentication',
      safeForConvergenceClaim: false,
      explanation: 'Replica requires valid authentication before synchronizing.',
    };
  }
  if (evidence.unresolvedConflictCount > 0) {
    return {
      status: 'waiting_for_conflict_resolution',
      safeForConvergenceClaim: false,
      explanation: `${evidence.unresolvedConflictCount} unresolved conflict(s) block convergence.`,
    };
  }
  if (evidence.inFlightCount > 0 || evidence.activeLocalMutation || evidence.stagedInboxCount > 0) {
    return {
      status: 'actively_synchronizing',
      safeForConvergenceClaim: false,
      explanation: 'In-flight operations, active local mutations, or staged inbox entries exist.',
    };
  }
  if (evidence.outcomeUnknownCount > 0) {
    return {
      status: 'waiting_for_retry',
      safeForConvergenceClaim: false,
      explanation: `${evidence.outcomeUnknownCount} operation(s) have unknown delivery outcomes requiring receipt lookup.`,
    };
  }
  if (!evidence.networkAvailable && evidence.pendingOutgoingCount > 0) {
    return {
      status: 'waiting_for_network',
      safeForConvergenceClaim: false,
      explanation: `${evidence.pendingOutgoingCount} pending local operation(s) waiting for connectivity.`,
    };
  }
  if (evidence.retryWaitingCount > 0) {
    return {
      status: 'waiting_for_retry',
      safeForConvergenceClaim: false,
      explanation: `${evidence.retryWaitingCount} operation(s) scheduled in backoff retry queue.`,
    };
  }
  if (evidence.dependencyBlockedCount > 0) {
    return {
      status: 'waiting_for_dependency',
      safeForConvergenceClaim: false,
      explanation: `${evidence.dependencyBlockedCount} operation(s) blocked behind predecessor dependencies.`,
    };
  }
  if (evidence.pendingOutgoingCount > 0) {
    return {
      status: 'actively_synchronizing',
      safeForConvergenceClaim: false,
      explanation: `${evidence.pendingOutgoingCount} pending local operation(s) awaiting push.`,
    };
  }

  return {
    status: 'quiescent',
    safeForConvergenceClaim: true,
    explanation: 'No pending, in-flight, staged, retry-waiting, or conflicted operations observed.',
  };
}
