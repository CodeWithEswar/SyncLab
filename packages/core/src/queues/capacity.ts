import { measureEncodedBytes } from '@synclab/protocol';
import {
  DEFAULT_QUEUE_CAPACITY_POLICY,
  type QueueCapacityPolicy,
  type QueueCapacitySnapshot,
  type QueueOperationRecord,
} from './contracts.js';
import { ACTIVE_CAPACITY_STATUSES } from './state-machine.js';

/**
 * Evaluates backpressure and durable queue capacity without discarding
 * pending operations (QUE-015, QUE-019).
 */
export function evaluateQueueCapacity(
  pendingCount: number,
  pendingBytes: number,
  incomingBytes = 0,
  policy: QueueCapacityPolicy = DEFAULT_QUEUE_CAPACITY_POLICY,
): QueueCapacitySnapshot {
  const projectedCount = pendingCount + (incomingBytes > 0 ? 1 : 0);
  const projectedBytes = pendingBytes + Math.max(0, incomingBytes);

  const countRatio =
    policy.maxPendingOperations > 0 ? pendingCount / policy.maxPendingOperations : 1;
  const bytesRatio = policy.maxPendingBytes > 0 ? pendingBytes / policy.maxPendingBytes : 1;
  const maxRatio = Math.max(countRatio, bytesRatio);

  if (projectedCount > policy.maxPendingOperations) {
    return {
      pendingCount,
      pendingBytes,
      maxPendingOperations: policy.maxPendingOperations,
      maxPendingBytes: policy.maxPendingBytes,
      countRatio,
      bytesRatio,
      level: 'critical',
      canAccept: false,
      reason: `Pending operation limit reached (${pendingCount}/${policy.maxPendingOperations}).`,
    };
  }

  if (projectedBytes > policy.maxPendingBytes) {
    return {
      pendingCount,
      pendingBytes,
      maxPendingOperations: policy.maxPendingOperations,
      maxPendingBytes: policy.maxPendingBytes,
      countRatio,
      bytesRatio,
      level: 'critical',
      canAccept: false,
      reason: `Pending byte limit reached (${pendingBytes}/${policy.maxPendingBytes} bytes).`,
    };
  }

  if (maxRatio >= 1) {
    return {
      pendingCount,
      pendingBytes,
      maxPendingOperations: policy.maxPendingOperations,
      maxPendingBytes: policy.maxPendingBytes,
      countRatio,
      bytesRatio,
      level: 'critical',
      canAccept: false,
      reason: 'Queue capacity is full.',
    };
  }

  if (maxRatio >= policy.warnRatio) {
    return {
      pendingCount,
      pendingBytes,
      maxPendingOperations: policy.maxPendingOperations,
      maxPendingBytes: policy.maxPendingBytes,
      countRatio,
      bytesRatio,
      level: 'warning',
      canAccept: true,
      reason: 'Queue is approaching configured capacity threshold.',
    };
  }

  return {
    pendingCount,
    pendingBytes,
    maxPendingOperations: policy.maxPendingOperations,
    maxPendingBytes: policy.maxPendingBytes,
    countRatio,
    bytesRatio,
    level: 'ok',
    canAccept: true,
    reason: null,
  };
}

export function measureQueueCapacity(
  operations: readonly QueueOperationRecord[],
  policy: QueueCapacityPolicy = DEFAULT_QUEUE_CAPACITY_POLICY,
  incomingBytes = 0,
): QueueCapacitySnapshot {
  let pendingCount = 0;
  let pendingBytes = 0;
  for (const op of operations) {
    if (ACTIVE_CAPACITY_STATUSES.has(op.status)) {
      pendingCount += 1;
      pendingBytes += measureEncodedBytes(op.canonicalEnvelope);
    }
  }
  return evaluateQueueCapacity(pendingCount, pendingBytes, incomingBytes, policy);
}
