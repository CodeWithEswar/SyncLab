import {
  compareHlcTimestamps,
  deserializeCausalClockV1,
  mergeQuantityAdjustments,
  mergeThreeWay,
} from '@synclab/algorithms';
import {
  computePlanFingerprint,
  type CandidateVersion,
  type ResolutionContext,
  type ResolutionPlan,
  type ResolutionStrategy,
  type ResolutionStrategyId,
} from './contracts.js';

function makePlan(
  ctx: ResolutionContext,
  strategyId: ResolutionStrategyId,
  strategyVersion: number,
  parts: {
    readonly proposedPayload: Readonly<Record<string, unknown>> | null;
    readonly proposedDeleted: boolean;
    readonly unresolvedFields: readonly string[];
    readonly supersededOperationIds: readonly string[];
    readonly isNoChange: boolean;
    readonly explanation: string;
  },
): ResolutionPlan {
  const planFingerprint = computePlanFingerprint({
    conflictId: ctx.conflictId,
    evidenceVersion: ctx.evidenceVersion,
    strategyId,
    strategyVersion,
    policyVersion: ctx.policy.policyVersion,
    expectedAuthoritativeRevision: ctx.authoritativeRevision,
    proposedDeleted: parts.proposedDeleted,
    proposedPayload: parts.proposedPayload,
  });
  return {
    resolutionPlanId: `plan-${ctx.conflictId}-${strategyId}-v${strategyVersion}`,
    conflictId: ctx.conflictId,
    evidenceVersion: ctx.evidenceVersion,
    strategyId,
    strategyVersion,
    policyVersion: ctx.policy.policyVersion,
    expectedAuthoritativeRevision: ctx.authoritativeRevision,
    sourceOperationIds: [ctx.local.operationId, ctx.remote.operationId].sort(),
    proposedPayload: parts.proposedPayload,
    proposedDeleted: parts.proposedDeleted,
    unresolvedFields: parts.unresolvedFields,
    supersededOperationIds: parts.supersededOperationIds,
    isNoChange: parts.isNoChange,
    explanation: parts.explanation,
    planFingerprint,
  };
}

/**
 * Deterministic total-order comparison using Phase 16 HLC -> replicaId -> operationId (`RES-004`).
 * Never uses local wall-clock time alone.
 */
function compareCandidatesByLogicalOrder(a: CandidateVersion, b: CandidateVersion): -1 | 0 | 1 {
  if (a.clock && b.clock) {
    const ca = deserializeCausalClockV1(a.clock);
    const cb = deserializeCausalClockV1(b.clock);
    const hlcCmp = compareHlcTimestamps(ca.hlc, cb.hlc);
    if (hlcCmp !== 0) return hlcCmp;
  }
  if (a.replicaId < b.replicaId) return -1;
  if (a.replicaId > b.replicaId) return 1;
  if (a.operationId < b.operationId) return -1;
  if (a.operationId > b.operationId) return 1;
  return 0;
}

const lastWriteWinsStrategy: ResolutionStrategy = {
  meta: {
    id: 'last-write-wins',
    version: 1,
    label: 'Last-Write-Wins (Logical)',
    description: 'Selects the later candidate using HLC -> replicaId -> operationId total order.',
    dataLossRisk: 'high',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Discards losing candidate from active record; unsuitable for financial ledgers.',
  },
  evaluate(ctx) {
    if (
      (ctx.domainKind === 'ledger' || ctx.domainKind === 'inventory') &&
      !ctx.policy.allowLwwOnDomainSensitive
    ) {
      return {
        kind: 'blocked',
        code: 'LWW_FORBIDDEN_FOR_DOMAIN',
        message: `Automatic/default LWW is prohibited for "${ctx.domainKind}" records (RES-031).`,
      };
    }
    const cmp = compareCandidatesByLogicalOrder(ctx.local, ctx.remote);
    const winner = cmp >= 0 ? ctx.local : ctx.remote;
    const loser = winner === ctx.local ? ctx.remote : ctx.local;
    const isNoChange = winner === ctx.remote;

    const plan = makePlan(ctx, 'last-write-wins', 1, {
      proposedPayload: winner.payload,
      proposedDeleted: winner.deletedAt !== null,
      unresolvedFields: [],
      supersededOperationIds: [loser.operationId],
      isNoChange,
      explanation: `Logical total order selected ${winner.replicaId} (${winner.operationId}); superseded ${loser.operationId}.`,
    });
    return isNoChange
      ? { kind: 'no-change', plan, reason: 'Authoritative remote candidate won logical order.' }
      : { kind: 'proposed', plan };
  },
};

const firstWriteWinsStrategy: ResolutionStrategy = {
  meta: {
    id: 'first-write-wins',
    version: 1,
    label: 'First-Write-Wins (Logical)',
    description: 'Preserves the earliest eligible candidate by logical total order.',
    dataLossRisk: 'high',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Logical ordering is not physical arrival order.',
  },
  evaluate(ctx) {
    const cmp = compareCandidatesByLogicalOrder(ctx.local, ctx.remote);
    const winner = cmp <= 0 ? ctx.local : ctx.remote;
    const loser = winner === ctx.local ? ctx.remote : ctx.local;
    const isNoChange = winner === ctx.remote;

    const plan = makePlan(ctx, 'first-write-wins', 1, {
      proposedPayload: winner.payload,
      proposedDeleted: winner.deletedAt !== null,
      unresolvedFields: [],
      supersededOperationIds: [loser.operationId],
      isNoChange,
      explanation: `First-write logical order preserved ${winner.replicaId} (${winner.operationId}).`,
    });
    return isNoChange
      ? { kind: 'no-change', plan, reason: 'Authoritative remote candidate was earliest.' }
      : { kind: 'proposed', plan };
  },
};

const serverWinsStrategy: ResolutionStrategy = {
  meta: {
    id: 'server-wins',
    version: 1,
    label: 'Server Wins',
    description: 'Preserves authoritative remote state without fabricating a new revision.',
    dataLossRisk: 'high',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Local competing edit is superseded (retained in history).',
  },
  evaluate(ctx) {
    const plan = makePlan(ctx, 'server-wins', 1, {
      proposedPayload: ctx.remote.payload,
      proposedDeleted: ctx.remote.deletedAt !== null,
      unresolvedFields: [],
      supersededOperationIds: [ctx.local.operationId],
      isNoChange: true,
      explanation: 'Preserved authoritative server record; local intent retained as superseded.',
    });
    return { kind: 'no-change', plan, reason: 'Authoritative server version preserved.' };
  },
};

const clientWinsStrategy: ResolutionStrategy = {
  meta: {
    id: 'client-wins',
    version: 1,
    label: 'Client Wins (Override)',
    description: 'Proposes local candidate as an authorized override against remote state.',
    dataLossRisk: 'high',
    automaticEligible: false,
    deterministic: true,
    limitation: 'Requires explicit policy allowance; cannot silently resurrect tombstones.',
  },
  evaluate(ctx) {
    if (!ctx.policy.allowClientWinsOverride) {
      return {
        kind: 'blocked',
        code: 'CLIENT_WINS_POLICY_DENIED',
        message: 'Client-wins override is disabled by active resolution policy (RES-032).',
      };
    }
    if (ctx.remote.deletedAt !== null && ctx.local.deletedAt === null) {
      return {
        kind: 'blocked',
        code: 'TOMBSTONE_RESURRECTION_BLOCKED',
        message: 'Client-wins cannot silently resurrect an authoritative tombstone (RES-018).',
      };
    }
    return {
      kind: 'proposed',
      plan: makePlan(ctx, 'client-wins', 1, {
        proposedPayload: ctx.local.payload,
        proposedDeleted: ctx.local.deletedAt !== null,
        unresolvedFields: [],
        supersededOperationIds: [ctx.remote.operationId],
        isNoChange: false,
        explanation: 'Authorized client override proposed against current authoritative revision.',
      }),
    };
  },
};

const threeWayMergeStrategy: ResolutionStrategy = {
  meta: {
    id: 'three-way-merge',
    version: 1,
    label: 'Three-Way Merge',
    description: 'Combines disjoint structural changes using verified common base snapshot.',
    dataLossRisk: 'low',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Requires common base; overlapping paths remain manual-required.',
  },
  evaluate(ctx) {
    if (ctx.remote.deletedAt !== null || ctx.local.deletedAt !== null) {
      return {
        kind: 'manual-required',
        reasons: ['Three-way merge cannot combine updates with deletion tombstones (RES-018).'],
      };
    }
    if (!ctx.basePayload || !ctx.local.payload || !ctx.remote.payload) {
      return {
        kind: 'manual-required',
        reasons: ['Missing common base, local, or remote snapshot (RES-019).'],
      };
    }
    const merged = mergeThreeWay(ctx.basePayload, ctx.local.payload, ctx.remote.payload);
    if (!merged.fullyMerged) {
      return {
        kind: 'manual-required',
        reasons: [`Unresolved overlapping paths: ${merged.unresolvedPaths.join(', ')}.`],
      };
    }
    return {
      kind: 'proposed',
      plan: makePlan(ctx, 'three-way-merge', 1, {
        proposedPayload: merged.proposedPayload,
        proposedDeleted: false,
        unresolvedFields: [],
        supersededOperationIds: [],
        isNoChange: false,
        explanation: `Merged ${merged.appliedLocalPaths.length} local and ${merged.appliedRemotePaths.length} remote disjoint path(s). Requires authoritative validation.`,
      }),
    };
  },
};

const fieldLevelMergeStrategy: ResolutionStrategy = {
  meta: {
    ...threeWayMergeStrategy.meta,
    id: 'field-level-merge',
    label: 'Field-Level Merge',
    description: 'Combines non-overlapping field modifications from common base.',
  },
  evaluate(ctx) {
    const baseRes = threeWayMergeStrategy.evaluate(ctx);
    if (baseRes.kind !== 'proposed') return baseRes;
    return {
      kind: 'proposed',
      plan: makePlan(ctx, 'field-level-merge', 1, {
        proposedPayload: baseRes.plan.proposedPayload,
        proposedDeleted: false,
        unresolvedFields: [],
        supersededOperationIds: [],
        isNoChange: false,
        explanation: baseRes.plan.explanation,
      }),
    };
  },
};

const operationBasedMergeStrategy: ResolutionStrategy = {
  meta: {
    id: 'operation-based-merge',
    version: 1,
    label: 'Operation-Based Merge',
    description: 'Combines explicit validated adjustment deltas without double-counting receipts.',
    dataLossRisk: 'none',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Requires explicit integer adjustment ops — never inferred from snapshots.',
  },
  evaluate(ctx) {
    if (!ctx.explicitOperations || ctx.explicitOperations.length === 0) {
      return {
        kind: 'manual-required',
        reasons: [
          'No explicit adjustment operations provided; refusing to infer deltas from snapshots (RES-022).',
        ],
      };
    }
    const baseQty = ctx.remote.payload?.['quantity'];
    if (typeof baseQty !== 'number' || !Number.isInteger(baseQty)) {
      return {
        kind: 'blocked',
        code: 'INVALID_AUTHORITATIVE_QUANTITY',
        message: 'Authoritative quantity must be an exact integer for operation-based merge.',
      };
    }
    const merged = mergeQuantityAdjustments({
      currentQuantity: baseQty,
      expectedIncarnation: ctx.recordIncarnation,
      operations: ctx.explicitOperations,
      ...(ctx.alreadyAppliedOperationIds
        ? { alreadyAppliedIds: ctx.alreadyAppliedOperationIds }
        : {}),
      allowNegative: ctx.policy.allowNegativeInventory,
    });
    if (!merged.ok || merged.proposedQuantity === null) {
      return {
        kind: 'blocked',
        code: merged.errorCode ?? 'OPERATION_MERGE_FAILED',
        message: merged.message,
      };
    }
    return {
      kind: 'proposed',
      plan: makePlan(ctx, 'operation-based-merge', 1, {
        proposedPayload: { ...(ctx.remote.payload ?? {}), quantity: merged.proposedQuantity },
        proposedDeleted: false,
        unresolvedFields: [],
        supersededOperationIds: [],
        isNoChange: false,
        explanation: merged.message,
      }),
    };
  },
};

const deleteWinsStrategy: ResolutionStrategy = {
  meta: {
    id: 'delete-wins',
    version: 1,
    label: 'Delete Wins',
    description:
      'Preserves deletion intent and prevents stale updates from resurrecting tombstones.',
    dataLossRisk: 'high',
    automaticEligible: true,
    deterministic: true,
    limitation: 'Updates competing with deletion are retained as superseded history.',
  },
  evaluate(ctx) {
    if (ctx.local.deletedAt === null && ctx.remote.deletedAt === null) {
      return {
        kind: 'unsupported',
        reason: 'delete-wins applies only when at least one competing operation is a deletion.',
      };
    }
    const isNoChange = ctx.remote.deletedAt !== null;
    const superseded =
      ctx.remote.deletedAt !== null ? [ctx.local.operationId] : [ctx.remote.operationId];
    const plan = makePlan(ctx, 'delete-wins', 1, {
      proposedPayload: null,
      proposedDeleted: true,
      unresolvedFields: [],
      supersededOperationIds: superseded,
      isNoChange,
      explanation: 'Preserved deletion tombstone; competing update marked superseded (RES-018).',
    });
    return isNoChange
      ? { kind: 'no-change', plan, reason: 'Authoritative tombstone preserved.' }
      : { kind: 'proposed', plan };
  },
};

const manualResolutionStrategy: ResolutionStrategy = {
  meta: {
    id: 'manual-resolution',
    version: 1,
    label: 'Manual Resolution',
    description: 'Authorized user selects or edits validated values with explicit reason.',
    dataLossRisk: 'low',
    automaticEligible: false,
    deterministic: false,
    limitation: 'Requires explicit payload, reason, and commit authorization.',
  },
  evaluate(ctx) {
    if (!ctx.manualPayload) {
      return {
        kind: 'manual-required',
        reasons: ['Awaiting authorized user field selection or validated custom payload.'],
      };
    }
    if (!ctx.manualReason || ctx.manualReason.trim().length < 3) {
      return {
        kind: 'blocked',
        code: 'REASON_REQUIRED',
        message: 'Manual resolution requires an explicit reason (min 3 characters).',
      };
    }
    return {
      kind: 'proposed',
      plan: makePlan(ctx, 'manual-resolution', 1, {
        proposedPayload: ctx.manualPayload,
        proposedDeleted: false,
        unresolvedFields: [],
        supersededOperationIds: [ctx.local.operationId, ctx.remote.operationId],
        isNoChange: false,
        explanation: `Manual resolution: ${ctx.manualReason.trim()}`,
      }),
    };
  },
};

/**
 * Centralized versioned strategy registry (`RES-002`, `RES-029`, `RES-033`).
 * Never silently falls back to last-write-wins or executes client-supplied code.
 */
export class ResolutionStrategyRegistry {
  private readonly strategies = new Map<string, ResolutionStrategy>();

  constructor() {
    for (const s of [
      lastWriteWinsStrategy,
      firstWriteWinsStrategy,
      serverWinsStrategy,
      clientWinsStrategy,
      fieldLevelMergeStrategy,
      threeWayMergeStrategy,
      operationBasedMergeStrategy,
      deleteWinsStrategy,
      manualResolutionStrategy,
    ]) {
      this.register(s);
    }
  }

  public register(strategy: ResolutionStrategy): void {
    this.strategies.set(`${strategy.meta.id}@${strategy.meta.version}`, strategy);
  }

  public get(id: ResolutionStrategyId, version = 1): ResolutionStrategy | null {
    return this.strategies.get(`${id}@${version}`) ?? null;
  }

  public list(): readonly ResolutionStrategy['meta'][] {
    return Array.from(this.strategies.values()).map((s) => s.meta);
  }
}
