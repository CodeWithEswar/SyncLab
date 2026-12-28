import { DependencyGraph, topologicalSort } from '@synclab/algorithms';
import { DEFAULT_PROTOCOL_LIMITS, measureEncodedBytes } from '@synclab/protocol';
import type {
  QueueBatch,
  QueueBatchOptions,
  QueueOperationRecord,
  SkippedOperationInfo,
} from './contracts.js';

function compareOps(a: QueueOperationRecord, b: QueueOperationRecord): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.localSequence !== b.localSequence) return a.localSequence - b.localSequence;
  return a.operationId < b.operationId ? -1 : a.operationId > b.operationId ? 1 : 0;
}

/**
 * Pure deterministic batch builder (QUE-007, QUE-008, QUE-018).
 * Selects eligible operations in topological priority order while enforcing
 * both operation count and UTF-8 encoded byte limits.
 */
export function buildDeterministicBatch(
  allOperations: readonly QueueOperationRecord[],
  options: QueueBatchOptions = {},
): QueueBatch {
  const maxOperations = options.maxOperations ?? DEFAULT_PROTOCOL_LIMITS.maxBatchOperations;
  const maxBytes = options.maxBytes ?? DEFAULT_PROTOCOL_LIMITS.maxRequestBytes;
  const nowMs = Date.parse(options.nowIso ?? new Date().toISOString());

  const byId = new Map<string, QueueOperationRecord>();
  const graph = new DependencyGraph();

  for (const op of allOperations) {
    byId.set(op.operationId, op);
    graph.addVertex(op.operationId);
  }

  const skipped: SkippedOperationInfo[] = [];
  const missingPredIds = new Set<string>();

  for (const op of allOperations) {
    if (op.predecessorOperationId) {
      if (byId.has(op.predecessorOperationId)) {
        graph.addDependency(op.operationId, op.predecessorOperationId);
      } else {
        missingPredIds.add(op.operationId);
      }
    }
  }

  const sorted = topologicalSort(graph, (idA, idB) => {
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (!a || !b) return idA < idB ? -1 : idA > idB ? 1 : 0;
    return compareOps(a, b);
  });

  const cycleSet = new Set(sorted.blockedByCycle);
  for (const id of sorted.blockedByCycle) {
    skipped.push({ operationId: id, reason: 'cycle_blocked' });
  }

  const selected: QueueOperationRecord[] = [];
  const selectedIds = new Set<string>();
  let totalBytes = 0;

  for (const id of sorted.ordered) {
    const op = byId.get(id);
    if (!op) continue;

    if (op.status === 'acknowledged') continue;

    if (op.status !== 'pending' && op.status !== 'retry_waiting') {
      skipped.push({ operationId: id, reason: 'ineligible_status' });
      continue;
    }

    if (op.status === 'retry_waiting' && op.nextEligibleAt) {
      const eligibleMs = Date.parse(op.nextEligibleAt);
      if (Number.isFinite(eligibleMs) && eligibleMs > nowMs) {
        skipped.push({ operationId: id, reason: 'delayed' });
        continue;
      }
    }

    if (missingPredIds.has(id)) {
      skipped.push({ operationId: id, reason: 'dependency_missing' });
      continue;
    }

    if (op.predecessorOperationId) {
      const pred = byId.get(op.predecessorOperationId);
      if (!pred) {
        skipped.push({ operationId: id, reason: 'dependency_missing' });
        continue;
      }
      if (pred.status !== 'acknowledged' && !selectedIds.has(pred.operationId)) {
        skipped.push({
          operationId: id,
          reason: cycleSet.has(pred.operationId) ? 'cycle_blocked' : 'dependency_blocked',
        });
        continue;
      }
    }

    if (selected.length >= maxOperations) {
      skipped.push({ operationId: id, reason: 'batch_limit_count' });
      continue;
    }

    const encodedBytes = measureEncodedBytes(op.canonicalEnvelope);
    if (selected.length > 0 && totalBytes + encodedBytes > maxBytes) {
      skipped.push({ operationId: id, reason: 'batch_limit_bytes' });
      continue;
    }
    if (encodedBytes > maxBytes) {
      skipped.push({ operationId: id, reason: 'batch_limit_bytes' });
      continue;
    }

    selected.push(op);
    selectedIds.add(id);
    totalBytes += encodedBytes;
  }

  return {
    operations: selected,
    totalBytes,
    skipped,
    hasCycle: sorted.hasCycle,
    cycleBlockedIds: sorted.blockedByCycle,
  };
}
