import { DependencyGraph } from '@synclab/algorithms';
import {
  OUTBOX_STATUSES,
  type InboxEntryRecord,
  type QueueConsistencyIssue,
  type QueueConsistencyReport,
  type QueueLeaseRecord,
  type QueueOperationRecord,
} from './contracts.js';

const VALID_STATUS_SET = new Set<string>(OUTBOX_STATUSES);
const HEX_64_RE = /^[a-f0-9]{64}$/;

/**
 * Read-only consistency checker for durable queue integrity diagnostics (QUE-024, QUE-028).
 * Never mutates storage or logs sensitive record payloads.
 */
export function checkQueueConsistency(
  operations: readonly QueueOperationRecord[],
  leases: readonly QueueLeaseRecord[],
  inboxEntries: readonly InboxEntryRecord[],
  nowIso: string,
): QueueConsistencyReport {
  const issues: QueueConsistencyIssue[] = [];
  const opById = new Map<string, QueueOperationRecord>();
  const graph = new DependencyGraph();

  for (const op of operations) {
    opById.set(op.operationId, op);
    graph.addVertex(op.operationId);

    if (!VALID_STATUS_SET.has(op.status)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_STATUS',
        operationId: op.operationId,
        message: `Operation ${op.operationId} has unknown status "${op.status}".`,
      });
    }

    if (!HEX_64_RE.test(op.fingerprint)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_FINGERPRINT',
        operationId: op.operationId,
        message: `Operation ${op.operationId} does not have a valid 64-char SHA-256 fingerprint.`,
      });
    }

    if ((op.status === 'claimed' || op.status === 'in_flight') && !op.claimOwner) {
      issues.push({
        severity: 'error',
        code: 'MISSING_LEASE_OWNER',
        operationId: op.operationId,
        message: `Owned operation ${op.operationId} in status "${op.status}" lacks a claim owner.`,
      });
    }
  }

  for (const op of operations) {
    if (op.predecessorOperationId) {
      if (!opById.has(op.predecessorOperationId)) {
        issues.push({
          severity: 'warning',
          code: 'MISSING_PREDECESSOR',
          operationId: op.operationId,
          message: `Predecessor operation ${op.predecessorOperationId} is not present locally.`,
        });
      } else {
        graph.addDependency(op.operationId, op.predecessorOperationId);
      }
    }
  }

  const cycleResult = graph.detectCycle();
  if (cycleResult.hasCycle) {
    issues.push({
      severity: 'error',
      code: 'DEPENDENCY_CYCLE',
      message: `Dependency cycle detected involving ${cycleResult.cycle.join(' -> ')}.`,
    });
  }

  const activeLeases = leases.filter((l) => l.status === 'active');
  const nowMs = Date.parse(nowIso);
  for (const lease of activeLeases) {
    if (Date.parse(lease.expiresAt) <= nowMs) {
      issues.push({
        severity: 'warning',
        code: 'EXPIRED_ACTIVE_LEASE',
        message: `Lease ${lease.leaseId} is marked active past expiration (${lease.expiresAt}).`,
      });
    }
  }

  for (const entry of inboxEntries) {
    if (entry.status === 'quarantined') {
      issues.push({
        severity: 'warning',
        code: 'INBOX_QUARANTINED',
        message: `Inbox entry ${entry.streamId}:${entry.changeSequence} is quarantined (${entry.errorCode ?? 'unknown'}).`,
      });
    }
  }

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    checkedAt: nowIso,
    operationCount: operations.length,
    activeLeaseCount: activeLeases.length,
    inboxCount: inboxEntries.length,
    issues,
  };
}
