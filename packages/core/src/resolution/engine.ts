import {
  computePlanFingerprint,
  type ResolutionContext,
  type ResolutionDecision,
  type ResolutionPlan,
  type ResolutionStrategyId,
  type ResolutionValidationFinding,
} from './contracts.js';
import { ResolutionStrategyRegistry } from './strategies.js';

export interface ResolutionPreviewOutput {
  readonly decision: ResolutionDecision;
  readonly validationFindings: readonly ResolutionValidationFinding[];
  readonly committed: false;
}

export interface CommitValidationResult {
  readonly valid: boolean;
  readonly findings: readonly ResolutionValidationFinding[];
  readonly rejectionCode: string | null;
}

/**
 * Conflict resolution coordinator (`RES-001`–`RES-035`).
 * Keeps pure previewing strictly non-mutating and revalidates every plan before commit.
 */
export class ConflictResolutionEngine {
  public readonly registry: ResolutionStrategyRegistry;

  constructor(registry: ResolutionStrategyRegistry = new ResolutionStrategyRegistry()) {
    this.registry = registry;
  }

  public previewResolution(
    context: ResolutionContext,
    strategyId: ResolutionStrategyId,
    strategyVersion = 1,
  ): ResolutionPreviewOutput {
    const strategy = this.registry.get(strategyId, strategyVersion);
    if (!strategy) {
      return {
        decision: {
          kind: 'unsupported',
          reason: `Strategy "${strategyId}@${strategyVersion}" is not registered (RES-033).`,
        },
        validationFindings: [
          {
            checkId: 'strategy-registered',
            label: 'Strategy registered',
            status: 'failed',
            message: `Unknown strategy "${strategyId}@${strategyVersion}".`,
          },
        ],
        committed: false,
      };
    }

    const allowedByPolicy = context.policy.allowedStrategies.includes(strategyId);
    const findings: ResolutionValidationFinding[] = [
      {
        checkId: 'strategy-registered',
        label: 'Strategy registered',
        status: 'passed',
        message: `${strategy.meta.id}@v${strategy.meta.version} registered.`,
      },
      {
        checkId: 'policy-allowance',
        label: 'Policy allowance',
        status: allowedByPolicy ? 'passed' : 'failed',
        message: allowedByPolicy
          ? `Allowed by policy "${context.policy.policyId}" v${context.policy.policyVersion}.`
          : `Strategy "${strategyId}" disallowed by active policy (RES-032).`,
      },
    ];

    if (!allowedByPolicy) {
      return {
        decision: {
          kind: 'blocked',
          code: 'STRATEGY_DISALLOWED_BY_POLICY',
          message: `Strategy "${strategyId}" is not permitted by policy v${context.policy.policyVersion}.`,
        },
        validationFindings: findings,
        committed: false,
      };
    }

    const decision = strategy.evaluate(context);

    findings.push({
      checkId: 'domain-constraints',
      label: 'Domain constraints',
      status:
        decision.kind === 'blocked'
          ? 'failed'
          : decision.kind === 'proposed' || decision.kind === 'no-change'
            ? 'passed'
            : 'not_evaluated',
      message:
        decision.kind === 'blocked'
          ? decision.message
          : decision.kind === 'proposed' || decision.kind === 'no-change'
            ? 'Proposed outcome passed strategy-level domain checks (revalidated at commit).'
            : 'Pending required manual input or evidence.',
    });

    findings.push({
      checkId: 'tombstone-integrity',
      label: 'Tombstone integrity',
      status:
        context.remote.deletedAt !== null &&
        decision.kind === 'proposed' &&
        !decision.plan.proposedDeleted
          ? 'failed'
          : 'passed',
      message:
        context.remote.deletedAt !== null &&
        decision.kind === 'proposed' &&
        !decision.plan.proposedDeleted
          ? 'Tombstone resurrection rejected (RES-018).'
          : 'No silent tombstone resurrection detected.',
    });

    return {
      decision,
      validationFindings: findings,
      committed: false,
    };
  }

  /**
   * Authoritative commit-time revalidation pipeline (`RES-011`, `RES-012`).
   * Rejects stale plans, tampered fingerprints, policy violations, and unresolved fields.
   */
  public validatePlanForCommit(input: {
    readonly plan: ResolutionPlan;
    readonly currentContext: ResolutionContext;
    readonly hasResolvePermission: boolean;
  }): CommitValidationResult {
    const findings: ResolutionValidationFinding[] = [];

    if (!input.hasResolvePermission) {
      return {
        valid: false,
        rejectionCode: 'PERMISSION_DENIED',
        findings: [
          {
            checkId: 'authorization',
            label: 'Actor authorization',
            status: 'failed',
            message: 'Actor lacks conflicts:resolve permission (RES-005).',
          },
        ],
      };
    }

    if (input.plan.expectedAuthoritativeRevision !== input.currentContext.authoritativeRevision) {
      findings.push({
        checkId: 'revision-precondition',
        label: 'Authoritative revision',
        status: 'failed',
        message: `Stale plan: expected rev ${input.plan.expectedAuthoritativeRevision}, current rev is ${input.currentContext.authoritativeRevision} (RES-012).`,
      });
      return { valid: false, rejectionCode: 'STALE_RESOLUTION_PLAN', findings };
    }

    if (input.plan.policyVersion !== input.currentContext.policy.policyVersion) {
      findings.push({
        checkId: 'policy-version',
        label: 'Policy version',
        status: 'failed',
        message: 'Resolution policy changed since plan creation; regenerate preview.',
      });
      return { valid: false, rejectionCode: 'STALE_POLICY_VERSION', findings };
    }

    const expectedFp = computePlanFingerprint({
      conflictId: input.plan.conflictId,
      evidenceVersion: input.plan.evidenceVersion,
      strategyId: input.plan.strategyId,
      strategyVersion: input.plan.strategyVersion,
      policyVersion: input.plan.policyVersion,
      expectedAuthoritativeRevision: input.plan.expectedAuthoritativeRevision,
      proposedDeleted: input.plan.proposedDeleted,
      proposedPayload: input.plan.proposedPayload,
    });
    if (expectedFp !== input.plan.planFingerprint) {
      findings.push({
        checkId: 'plan-integrity',
        label: 'Plan fingerprint integrity',
        status: 'failed',
        message: 'Plan payload was tampered with after preview generation (RES-011).',
      });
      return { valid: false, rejectionCode: 'PLAN_FINGERPRINT_MISMATCH', findings };
    }

    if (input.plan.unresolvedFields.length > 0) {
      return {
        valid: false,
        rejectionCode: 'UNRESOLVED_FIELDS_REMAIN',
        findings: [
          {
            checkId: 'unresolved-fields',
            label: 'Unresolved fields',
            status: 'failed',
            message: `Unresolved fields remain: ${input.plan.unresolvedFields.join(', ')}.`,
          },
        ],
      };
    }

    if (
      input.currentContext.domainKind === 'inventory' &&
      !input.currentContext.policy.allowNegativeInventory
    ) {
      const q = input.plan.proposedPayload?.['quantity'];
      if (typeof q === 'number' && q < 0) {
        return {
          valid: false,
          rejectionCode: 'DOMAIN_CONSTRAINT_VIOLATED',
          findings: [
            {
              checkId: 'domain-constraints',
              label: 'Inventory constraint',
              status: 'failed',
              message: `Proposed inventory quantity (${q}) violates non-negative stock constraint (RES-007).`,
            },
          ],
        };
      }
    }

    findings.push({
      checkId: 'commit-validation',
      label: 'Commit revalidation',
      status: 'passed',
      message:
        'Authorization, revision precondition, policy version, fingerprint & domain checks passed.',
    });

    return { valid: true, rejectionCode: null, findings };
  }
}

/**
 * Reevaluates dependent operations after a predecessor conflict resolves (`RES-023`).
 * Never blindly unblocks every descendant.
 */
export function reconcileResolvedDependencies(input: {
  readonly resolvedPredecessorRevision: string;
  readonly predecessorDeleted: boolean;
  readonly descendants: readonly {
    readonly operationId: string;
    readonly baseRevision: string;
    readonly mutationType: 'create' | 'update' | 'delete';
  }[];
}): readonly {
  readonly operationId: string;
  readonly outcome: 'eligible' | 'replan_required' | 'blocked_deleted_predecessor';
}[] {
  return input.descendants.map((d) => {
    if (input.predecessorDeleted && d.mutationType === 'update') {
      return { operationId: d.operationId, outcome: 'blocked_deleted_predecessor' };
    }
    if (d.baseRevision !== input.resolvedPredecessorRevision) {
      return { operationId: d.operationId, outcome: 'replan_required' };
    }
    return { operationId: d.operationId, outcome: 'eligible' };
  });
}
