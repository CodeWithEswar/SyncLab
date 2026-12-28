import {
  computeThreeWayDiff,
  deepStructuralEqual,
  type DomainCausalRelationship,
} from '@synclab/algorithms';
import { analyzeConflictDependencies, type OperationDependencyEdge } from './dependencies.js';

export type EvidenceSnapshot =
  | {
      readonly status: 'available';
      readonly revision: string | null;
      readonly payload: Readonly<Record<string, unknown>>;
    }
  | { readonly status: 'unavailable'; readonly reason: string }
  | { readonly status: 'redacted'; readonly reason: string };

export type ThreeWayFieldClassification =
  | 'unchanged'
  | 'local-only-change'
  | 'remote-only-change'
  | 'identical-concurrent-change'
  | 'overlapping-change'
  | 'structural-conflict'
  | 'insufficient-evidence'
  | 'redacted';

export interface ComparedFieldRow {
  readonly path: string;
  readonly fieldName: string;
  readonly classification: ThreeWayFieldClassification;
  readonly baseValue: unknown;
  readonly basePresent: boolean;
  readonly localValue: unknown;
  readonly localPresent: boolean;
  readonly remoteValue: unknown;
  readonly remotePresent: boolean;
  readonly safeCandidateValue: unknown;
  readonly hasSafeCandidate: boolean;
}

export interface ConflictComparisonModel {
  readonly conflictId: string;
  readonly evidenceVersion: string;
  readonly base: EvidenceSnapshot;
  readonly local: EvidenceSnapshot;
  readonly remote: EvidenceSnapshot;
  readonly currentAuthoritativeRevision: string | null;
  readonly causalRelationship: DomainCausalRelationship;
  readonly completeness: 'complete' | 'partial' | 'unavailable' | 'redacted';
  readonly fields: readonly ComparedFieldRow[];
  readonly requiresManualDecision: boolean;
  readonly missingBaseNotice: string | null;
}

/**
 * Builds a canonical three-way comparison model from immutable evidence snapshots (`INS-001`–`007`).
 * Strictly distinguishes missing (`present: false`) from explicit `null`.
 * NEVER substitutes current authoritative state for an unavailable common ancestor.
 */
export function buildConflictComparison(input: {
  readonly conflictId: string;
  readonly evidenceVersion: string;
  readonly base: EvidenceSnapshot;
  readonly local: EvidenceSnapshot;
  readonly remote: EvidenceSnapshot;
  readonly currentAuthoritativeRevision: string | null;
  readonly causalRelationship: DomainCausalRelationship;
  readonly redactedFields?: readonly string[];
}): ConflictComparisonModel {
  const redactedSet = new Set(input.redactedFields ?? []);

  if (input.local.status === 'redacted' || input.remote.status === 'redacted') {
    return {
      conflictId: input.conflictId,
      evidenceVersion: input.evidenceVersion,
      base: input.base,
      local: input.local,
      remote: input.remote,
      currentAuthoritativeRevision: input.currentAuthoritativeRevision,
      causalRelationship: input.causalRelationship,
      completeness: 'redacted',
      fields: [],
      requiresManualDecision: true,
      missingBaseNotice: 'One or more version snapshots are redacted by authorization policy.',
    };
  }

  if (input.local.status === 'unavailable' || input.remote.status === 'unavailable') {
    return {
      conflictId: input.conflictId,
      evidenceVersion: input.evidenceVersion,
      base: input.base,
      local: input.local,
      remote: input.remote,
      currentAuthoritativeRevision: input.currentAuthoritativeRevision,
      causalRelationship: input.causalRelationship,
      completeness: 'unavailable',
      fields: [],
      requiresManualDecision: true,
      missingBaseNotice: 'Required local or remote version snapshot is unavailable.',
    };
  }

  const basePayload = input.base.status === 'available' ? input.base.payload : null;
  const localPayload = input.local.payload;
  const remotePayload = input.remote.payload;

  const keys = new Set<string>([
    ...Object.keys(basePayload ?? {}),
    ...Object.keys(localPayload),
    ...Object.keys(remotePayload),
  ]);

  const threeWay = computeThreeWayDiff(basePayload, localPayload, remotePayload);
  const structuralSet = new Set(
    threeWay.overlaps
      .filter((o) => o.kind === 'structural_overlap')
      .flatMap((o) => [o.localPath, o.remotePath]),
  );

  const fields: ComparedFieldRow[] = [];
  for (const fieldName of [...keys].sort()) {
    const path = `/${fieldName}`;
    const basePresent =
      basePayload !== null && Object.prototype.hasOwnProperty.call(basePayload, fieldName);
    const localPresent = Object.prototype.hasOwnProperty.call(localPayload, fieldName);
    const remotePresent = Object.prototype.hasOwnProperty.call(remotePayload, fieldName);
    const baseValue = basePresent ? basePayload[fieldName] : undefined;
    const localValue = localPresent ? localPayload[fieldName] : undefined;
    const remoteValue = remotePresent ? remotePayload[fieldName] : undefined;

    if (redactedSet.has(fieldName)) {
      fields.push({
        path,
        fieldName,
        classification: 'redacted',
        baseValue: undefined,
        basePresent: false,
        localValue: undefined,
        localPresent: false,
        remoteValue: undefined,
        remotePresent: false,
        safeCandidateValue: undefined,
        hasSafeCandidate: false,
      });
      continue;
    }

    if (basePayload === null) {
      const equal = localPresent === remotePresent && deepStructuralEqual(localValue, remoteValue);
      fields.push({
        path,
        fieldName,
        classification: equal ? 'identical-concurrent-change' : 'insufficient-evidence',
        baseValue: undefined,
        basePresent: false,
        localValue,
        localPresent,
        remoteValue,
        remotePresent,
        safeCandidateValue: equal ? localValue : undefined,
        hasSafeCandidate: equal,
      });
      continue;
    }

    const localChanged =
      localPresent !== basePresent || !deepStructuralEqual(localValue, baseValue);
    const remoteChanged =
      remotePresent !== basePresent || !deepStructuralEqual(remoteValue, baseValue);

    let classification: ThreeWayFieldClassification;
    let safeCandidateValue: unknown;
    let hasSafeCandidate = false;

    if (!localChanged && !remoteChanged) {
      classification = 'unchanged';
      safeCandidateValue = baseValue;
      hasSafeCandidate = true;
    } else if (localChanged && !remoteChanged) {
      classification = 'local-only-change';
      safeCandidateValue = localValue;
      hasSafeCandidate = true;
    } else if (!localChanged && remoteChanged) {
      classification = 'remote-only-change';
      safeCandidateValue = remoteValue;
      hasSafeCandidate = true;
    } else if (localPresent === remotePresent && deepStructuralEqual(localValue, remoteValue)) {
      classification = 'identical-concurrent-change';
      safeCandidateValue = localValue;
      hasSafeCandidate = true;
    } else if (structuralSet.has(path)) {
      classification = 'structural-conflict';
    } else {
      classification = 'overlapping-change';
    }

    fields.push({
      path,
      fieldName,
      classification,
      baseValue,
      basePresent,
      localValue,
      localPresent,
      remoteValue,
      remotePresent,
      safeCandidateValue,
      hasSafeCandidate,
    });
  }

  const hasConflict = fields.some(
    (f) =>
      f.classification === 'overlapping-change' ||
      f.classification === 'structural-conflict' ||
      f.classification === 'insufficient-evidence' ||
      f.classification === 'redacted',
  );

  return {
    conflictId: input.conflictId,
    evidenceVersion: input.evidenceVersion,
    base: input.base,
    local: input.local,
    remote: input.remote,
    currentAuthoritativeRevision: input.currentAuthoritativeRevision,
    causalRelationship: input.causalRelationship,
    completeness: basePayload === null ? 'partial' : redactedSet.size > 0 ? 'partial' : 'complete',
    fields,
    requiresManualDecision: hasConflict,
    missingBaseNotice:
      basePayload === null
        ? 'Common ancestor is unavailable; three-way resolution is blocked without guessing a base (INS-003, INS-004).'
        : null,
  };
}

export type FieldSelectionSource = 'local' | 'remote' | 'base' | 'custom';

export interface ResolutionDraftState {
  readonly conflictId: string;
  readonly expectedAuthoritativeRevision: string;
  readonly selections: Readonly<
    Record<string, { readonly source: FieldSelectionSource; readonly value: unknown }>
  >;
  readonly generation: number;
}

/**
 * Transient, bounded undo/redo draft controller for the Four-Way Merge Workspace (`INS-011`, `INS-024`, `INS-025`).
 * Never mutates immutable conflict evidence or authoritative records.
 */
export class ResolutionDraftController {
  private readonly past: ResolutionDraftState[] = [];
  private readonly future: ResolutionDraftState[] = [];
  private current: ResolutionDraftState;

  constructor(
    initial: ResolutionDraftState,
    private readonly maxHistory = 50,
  ) {
    this.current = initial;
  }

  public getState(): ResolutionDraftState {
    return this.current;
  }

  public canUndo(): boolean {
    return this.past.length > 0;
  }

  public canRedo(): boolean {
    return this.future.length > 0;
  }

  public selectField(
    fieldName: string,
    source: FieldSelectionSource,
    value: unknown,
  ): ResolutionDraftState {
    this.past.push(this.current);
    if (this.past.length > this.maxHistory) this.past.shift();
    this.future.length = 0;
    this.current = {
      ...this.current,
      generation: this.current.generation + 1,
      selections: {
        ...this.current.selections,
        [fieldName]: { source, value },
      },
    };
    return this.current;
  }

  public undo(): ResolutionDraftState {
    const prev = this.past.pop();
    if (!prev) return this.current;
    this.future.push(this.current);
    this.current = prev;
    return this.current;
  }

  public redo(): ResolutionDraftState {
    const next = this.future.pop();
    if (!next) return this.current;
    this.past.push(this.current);
    this.current = next;
    return this.current;
  }

  public reset(initial: ResolutionDraftState): ResolutionDraftState {
    this.past.length = 0;
    this.future.length = 0;
    this.current = initial;
    return this.current;
  }
}

export interface StalePreviewValidationResult {
  readonly status: 'ready' | 'stale' | 'blocked';
  readonly expectedRevision: string;
  readonly currentRevision: string;
  readonly preservedDraft: true;
  readonly reason: string;
}

/**
 * Optimistic concurrency guard preventing stale resolution overwrites (`INS-014`, `INS-015`, Scenario F).
 */
export function validatePreviewPreconditions(input: {
  readonly expectedRevision: string;
  readonly currentRevision: string;
  readonly completeness: ConflictComparisonModel['completeness'];
  readonly domainType: 'generic' | 'tasks' | 'notes' | 'inventory' | 'financial-ledger';
  readonly unresolvedFieldCount: number;
}): StalePreviewValidationResult {
  if (input.domainType === 'financial-ledger') {
    return {
      status: 'blocked',
      expectedRevision: input.expectedRevision,
      currentRevision: input.currentRevision,
      preservedDraft: true,
      reason: 'Posted financial journal history cannot be modified via generic merge (INS-024).',
    };
  }
  if (input.domainType === 'inventory') {
    return {
      status: 'blocked',
      expectedRevision: input.expectedRevision,
      currentRevision: input.currentRevision,
      preservedDraft: true,
      reason: 'Inventory stock cannot be overwritten arbitrarily via manual merge (INS-025).',
    };
  }
  if (input.completeness !== 'complete') {
    return {
      status: 'blocked',
      expectedRevision: input.expectedRevision,
      currentRevision: input.currentRevision,
      preservedDraft: true,
      reason: `Evidence completeness is "${input.completeness}"; resolution blocked.`,
    };
  }
  if (input.expectedRevision !== input.currentRevision) {
    return {
      status: 'stale',
      expectedRevision: input.expectedRevision,
      currentRevision: input.currentRevision,
      preservedDraft: true,
      reason: `Preview bound to ${input.expectedRevision}, but authoritative record is now ${input.currentRevision}. Draft preserved for re-review.`,
    };
  }
  if (input.unresolvedFieldCount > 0) {
    return {
      status: 'blocked',
      expectedRevision: input.expectedRevision,
      currentRevision: input.currentRevision,
      preservedDraft: true,
      reason: `${input.unresolvedFieldCount} overlapping field(s) remain unresolved.`,
    };
  }
  return {
    status: 'ready',
    expectedRevision: input.expectedRevision,
    currentRevision: input.currentRevision,
    preservedDraft: true,
    reason: `Preconditions match ${input.currentRevision}. Ready for Phase 18 authoritative submission.`,
  };
}

export type DependencyImpactClass = 'unaffected' | 'blocked' | 'requires-manual-review' | 'unknown';

export interface DependencyImpactEntry {
  readonly operationId: string;
  readonly impact: DependencyImpactClass;
  readonly relation: 'observed' | 'transitive_inferred';
}

/**
 * Classifies operation impact reusing Phase 17 `analyzeConflictDependencies` (`INS-020`).
 */
export function classifyDependencyImpact(
  edges: readonly OperationDependencyEdge[],
  conflictedOperationIds: readonly string[],
): readonly DependencyImpactEntry[] {
  const analysis = analyzeConflictDependencies(edges, conflictedOperationIds);
  const entries: DependencyImpactEntry[] = [];
  for (const id of analysis.conflictedOperationIds) {
    entries.push({ operationId: id, impact: 'requires-manual-review', relation: 'observed' });
  }
  for (const id of analysis.directBlockedIds) {
    entries.push({ operationId: id, impact: 'blocked', relation: 'observed' });
  }
  for (const id of analysis.transitiveBlockedIds) {
    entries.push({ operationId: id, impact: 'blocked', relation: 'transitive_inferred' });
  }
  for (const id of analysis.eligibleOperationIds) {
    entries.push({ operationId: id, impact: 'unaffected', relation: 'observed' });
  }
  return entries;
}

export interface BulkConflictCandidate {
  readonly conflictId: string;
  readonly recordId: string;
  readonly domainType: 'generic' | 'tasks' | 'notes' | 'inventory' | 'financial-ledger';
  readonly expectedRevision: string;
  readonly currentRevision: string;
  readonly completeness: ConflictComparisonModel['completeness'];
  readonly authorized: boolean;
  readonly requiresManualDecision: boolean;
}

export interface BulkConflictPlanItem {
  readonly conflictId: string;
  readonly recordId: string;
  readonly status: 'eligible' | 'blocked' | 'manual-review';
  readonly reason: string;
}

/**
 * Evaluates bulk resolution eligibility independently per conflict (`INS-022`, Scenario K).
 * Blocks overlapping records, stale revisions, unauthorized items, and protected domains.
 */
export function planBulkConflictResolution(candidates: readonly BulkConflictCandidate[]): {
  readonly executionSemantics: 'per_conflict_atomic';
  readonly items: readonly BulkConflictPlanItem[];
  readonly eligibleCount: number;
  readonly blockedCount: number;
  readonly manualReviewCount: number;
} {
  const seenRecords = new Set<string>();
  const items: BulkConflictPlanItem[] = [];

  for (const c of candidates) {
    if (!c.authorized) {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'blocked',
        reason: 'Missing required permission.',
      });
    } else if (c.domainType === 'financial-ledger' || c.domainType === 'inventory') {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'blocked',
        reason: `Protected domain "${c.domainType}" forbids generic bulk merge.`,
      });
    } else if (c.completeness !== 'complete') {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'blocked',
        reason: `Incomplete evidence (${c.completeness}).`,
      });
    } else if (c.expectedRevision !== c.currentRevision) {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'blocked',
        reason: `Stale preview (${c.expectedRevision} vs ${c.currentRevision}).`,
      });
    } else if (seenRecords.has(c.recordId)) {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'blocked',
        reason: 'Overlapping conflict on same record within batch.',
      });
    } else if (c.requiresManualDecision) {
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'manual-review',
        reason: 'Requires explicit manual field decision.',
      });
    } else {
      seenRecords.add(c.recordId);
      items.push({
        conflictId: c.conflictId,
        recordId: c.recordId,
        status: 'eligible',
        reason: 'Passed independent authorization, revision, and policy checks.',
      });
    }
  }

  return {
    executionSemantics: 'per_conflict_atomic',
    items,
    eligibleCount: items.filter((i) => i.status === 'eligible').length,
    blockedCount: items.filter((i) => i.status === 'blocked').length,
    manualReviewCount: items.filter((i) => i.status === 'manual-review').length,
  };
}

/**
 * Interactive Conflict CF-0082 fixture matching the Phase 26 design preview.
 */
export const CF_0082_DEMO = {
  conflictId: 'CF-0082',
  collection: 'tasks',
  authoritativeRevision: 'v12',
  base: {
    status: 'available' as const,
    revision: 'v11',
    payload: {
      title: 'Prepare report',
      status: 'Pending',
      priority: 'Medium',
      assignee: 'Arjun',
    },
  },
  local: {
    status: 'available' as const,
    revision: 'v12-local',
    payload: {
      title: 'Prepare report',
      status: 'In progress',
      priority: 'High',
      assignee: 'Arjun',
    },
  },
  remote: {
    status: 'available' as const,
    revision: 'v12',
    payload: {
      title: 'Prepare report',
      status: 'Completed',
      priority: 'Medium',
      assignee: 'Arjun',
    },
  },
} as const;
