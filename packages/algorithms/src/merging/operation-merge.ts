export interface QuantityAdjustmentOperation {
  readonly operationId: string;
  readonly recordIncarnation: string;
  readonly delta: number;
}

export interface OperationMergeResult {
  readonly ok: boolean;
  readonly proposedQuantity: number | null;
  readonly appliedOperationIds: readonly string[];
  readonly skippedAlreadyAppliedIds: readonly string[];
  readonly skippedDuplicateIds: readonly string[];
  readonly errorCode:
    | null
    | 'INVALID_BASE_QUANTITY'
    | 'INVALID_DELTA'
    | 'INCARNATION_MISMATCH'
    | 'NEGATIVE_INVENTORY_VIOLATION';
  readonly message: string;
}

/**
 * Pure explicit operation-based merge for integer quantity adjustments (`RES-022`, `RES-031`).
 * Never infers deltas from snapshots; deduplicates repeated `operationId`s and excludes
 * already-applied operations identified by authoritative receipts.
 */
export function mergeQuantityAdjustments(input: {
  readonly currentQuantity: number;
  readonly expectedIncarnation: string;
  readonly operations: readonly QuantityAdjustmentOperation[];
  readonly alreadyAppliedIds?: ReadonlySet<string>;
  readonly allowNegative?: boolean;
}): OperationMergeResult {
  if (!Number.isInteger(input.currentQuantity)) {
    return {
      ok: false,
      proposedQuantity: null,
      appliedOperationIds: [],
      skippedAlreadyAppliedIds: [],
      skippedDuplicateIds: [],
      errorCode: 'INVALID_BASE_QUANTITY',
      message: 'Authoritative quantity must be an exact integer.',
    };
  }

  const seen = new Set<string>();
  const alreadyApplied = input.alreadyAppliedIds ?? new Set<string>();
  const appliedOperationIds: string[] = [];
  const skippedAlreadyAppliedIds: string[] = [];
  const skippedDuplicateIds: string[] = [];
  let running = input.currentQuantity;

  for (const op of input.operations) {
    if (!Number.isInteger(op.delta)) {
      return {
        ok: false,
        proposedQuantity: null,
        appliedOperationIds: [],
        skippedAlreadyAppliedIds,
        skippedDuplicateIds,
        errorCode: 'INVALID_DELTA',
        message: `Adjustment operation "${op.operationId}" delta must be an integer.`,
      };
    }
    if (op.recordIncarnation !== input.expectedIncarnation) {
      return {
        ok: false,
        proposedQuantity: null,
        appliedOperationIds: [],
        skippedAlreadyAppliedIds,
        skippedDuplicateIds,
        errorCode: 'INCARNATION_MISMATCH',
        message: `Operation "${op.operationId}" targets incompatible record incarnation "${op.recordIncarnation}".`,
      };
    }
    if (alreadyApplied.has(op.operationId)) {
      skippedAlreadyAppliedIds.push(op.operationId);
      continue;
    }
    if (seen.has(op.operationId)) {
      skippedDuplicateIds.push(op.operationId);
      continue;
    }
    seen.add(op.operationId);
    running += op.delta;
    appliedOperationIds.push(op.operationId);
  }

  if (!input.allowNegative && running < 0) {
    return {
      ok: false,
      proposedQuantity: null,
      appliedOperationIds: [],
      skippedAlreadyAppliedIds,
      skippedDuplicateIds,
      errorCode: 'NEGATIVE_INVENTORY_VIOLATION',
      message: `Combined adjustments would yield negative inventory (${running}).`,
    };
  }

  return {
    ok: true,
    proposedQuantity: running,
    appliedOperationIds,
    skippedAlreadyAppliedIds,
    skippedDuplicateIds,
    errorCode: null,
    message: `Applied ${appliedOperationIds.length} adjustment(s); proposed quantity ${running}.`,
  };
}
