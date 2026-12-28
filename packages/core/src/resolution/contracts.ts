import type { QuantityAdjustmentOperation, SerializedCausalClockV1 } from '@synclab/algorithms';
import type { ConflictClassification } from '../conflicts/types.js';

export type ResolutionStrategyId =
  | 'last-write-wins'
  | 'first-write-wins'
  | 'server-wins'
  | 'client-wins'
  | 'field-level-merge'
  | 'three-way-merge'
  | 'operation-based-merge'
  | 'delete-wins'
  | 'manual-resolution'
  | 'custom-domain-resolution';

export type ValidationCheckStatus =
  'passed' | 'failed' | 'warning' | 'not_evaluated' | 'not_applicable';

export interface ResolutionValidationFinding {
  readonly checkId: string;
  readonly label: string;
  readonly status: ValidationCheckStatus;
  readonly message: string;
}

export interface ResolutionPolicy {
  readonly policyId: string;
  readonly policyVersion: number;
  readonly defaultStrategyId: ResolutionStrategyId;
  readonly defaultStrategyVersion: number;
  readonly automaticResolutionEnabled: boolean;
  readonly allowedStrategies: readonly ResolutionStrategyId[];
  readonly allowLwwOnDomainSensitive: boolean;
  readonly allowClientWinsOverride: boolean;
  readonly allowNegativeInventory: boolean;
  readonly deletionPolicy: 'delete-wins' | 'manual-review';
}

export const DEFAULT_CONSERVATIVE_POLICY: ResolutionPolicy = {
  policyId: 'default-conservative',
  policyVersion: 1,
  defaultStrategyId: 'manual-resolution',
  defaultStrategyVersion: 1,
  automaticResolutionEnabled: false,
  allowedStrategies: [
    'manual-resolution',
    'server-wins',
    'three-way-merge',
    'field-level-merge',
    'operation-based-merge',
    'delete-wins',
  ],
  allowLwwOnDomainSensitive: false,
  allowClientWinsOverride: false,
  allowNegativeInventory: false,
  deletionPolicy: 'manual-review',
};

export interface CandidateVersion {
  readonly replicaId: string;
  readonly operationId: string;
  readonly fingerprint: string;
  readonly revision: string | null;
  readonly deletedAt: string | null;
  readonly payload: Readonly<Record<string, unknown>> | null;
  readonly clock: SerializedCausalClockV1 | null;
}

export interface ResolutionContext {
  readonly conflictId: string;
  readonly evidenceVersion: number;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly recordIncarnation: string;
  readonly domainKind: 'generic' | 'inventory' | 'tasks' | 'ledger';
  readonly classification: ConflictClassification;
  readonly authoritativeRevision: string;
  readonly schemaVersion: number;
  readonly policy: ResolutionPolicy;
  readonly basePayload: Readonly<Record<string, unknown>> | null;
  readonly local: CandidateVersion;
  readonly remote: CandidateVersion;
  readonly explicitOperations?: readonly QuantityAdjustmentOperation[];
  readonly alreadyAppliedOperationIds?: ReadonlySet<string>;
  readonly manualPayload?: Readonly<Record<string, unknown>> | null;
  readonly manualReason?: string;
}

export interface ResolutionPlan {
  readonly resolutionPlanId: string;
  readonly conflictId: string;
  readonly evidenceVersion: number;
  readonly strategyId: ResolutionStrategyId;
  readonly strategyVersion: number;
  readonly policyVersion: number;
  readonly expectedAuthoritativeRevision: string;
  readonly sourceOperationIds: readonly string[];
  readonly proposedPayload: Readonly<Record<string, unknown>> | null;
  readonly proposedDeleted: boolean;
  readonly unresolvedFields: readonly string[];
  readonly supersededOperationIds: readonly string[];
  readonly isNoChange: boolean;
  readonly explanation: string;
  readonly planFingerprint: string;
}

export type ResolutionDecision =
  | { readonly kind: 'proposed'; readonly plan: ResolutionPlan }
  | { readonly kind: 'no-change'; readonly plan: ResolutionPlan; readonly reason: string }
  | { readonly kind: 'manual-required'; readonly reasons: readonly string[] }
  | { readonly kind: 'blocked'; readonly code: string; readonly message: string }
  | { readonly kind: 'unsupported'; readonly reason: string };

export interface ResolutionStrategyMeta {
  readonly id: ResolutionStrategyId;
  readonly version: number;
  readonly label: string;
  readonly description: string;
  readonly dataLossRisk: 'none' | 'low' | 'high';
  readonly automaticEligible: boolean;
  readonly deterministic: boolean;
  readonly limitation: string;
}

export interface ResolutionStrategy {
  readonly meta: ResolutionStrategyMeta;
  evaluate(context: ResolutionContext): ResolutionDecision;
}

/**
 * Deterministic canonical plan fingerprint (independent of volatile timestamps, `RES-012`).
 */
export function computePlanFingerprint(input: {
  readonly conflictId: string;
  readonly evidenceVersion: number;
  readonly strategyId: ResolutionStrategyId;
  readonly strategyVersion: number;
  readonly policyVersion: number;
  readonly expectedAuthoritativeRevision: string;
  readonly proposedDeleted: boolean;
  readonly proposedPayload: Readonly<Record<string, unknown>> | null;
}): string {
  const canonicalPayload = input.proposedPayload
    ? JSON.stringify(
        Object.fromEntries(
          Object.entries(input.proposedPayload).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        ),
      )
    : 'null';
  return [
    'rplan-v1',
    input.conflictId,
    String(input.evidenceVersion),
    `${input.strategyId}@${input.strategyVersion}`,
    `pol-${input.policyVersion}`,
    `rev-${input.expectedAuthoritativeRevision}`,
    input.proposedDeleted ? 'del' : 'live',
    canonicalPayload,
  ].join(':');
}
