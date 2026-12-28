export type ComparisonMode =
  | 'authoritative-replica-state'
  | 'local-working-state'
  | 'crdt-internal-state'
  | 'projected-application-state'
  | 'replication-metadata';

export type CanonicalRecordKind = 'missing' | 'empty' | 'null' | 'active' | 'tombstone' | 'crdt';

export interface ComparisonModeSpec {
  readonly mode: ComparisonMode;
  readonly includedFields: readonly string[];
  readonly excludedFields: readonly string[];
  readonly provesCrdtEquivalence: boolean;
  readonly description: string;
}

export const COMPARISON_MODE_SPECS: Readonly<Record<ComparisonMode, ComparisonModeSpec>> = {
  'authoritative-replica-state': {
    mode: 'authoritative-replica-state',
    includedFields: [
      'collectionId',
      'recordId',
      'recordIncarnation',
      'schemaVersion',
      'stateKind',
      'payload',
      'deletedAt',
      'serverRevision',
    ],
    excludedFields: [
      'localFilePath',
      'uiPreferences',
      'lastViewedAt',
      'retryAttemptCount',
      'workerId',
      'temporaryConnectionState',
    ],
    provesCrdtEquivalence: false,
    description: 'Authoritative replicated record state including tombstones and revisions.',
  },
  'local-working-state': {
    mode: 'local-working-state',
    includedFields: [
      'collectionId',
      'recordId',
      'recordIncarnation',
      'schemaVersion',
      'stateKind',
      'payload',
      'deletedAt',
      'localRevision',
    ],
    excludedFields: [
      'localFilePath',
      'uiPreferences',
      'lastViewedAt',
      'retryAttemptCount',
      'workerId',
      'temporaryConnectionState',
    ],
    provesCrdtEquivalence: false,
    description: 'Local working state including uncommitted offline mutations.',
  },
  'crdt-internal-state': {
    mode: 'crdt-internal-state',
    includedFields: [
      'collectionId',
      'recordId',
      'recordIncarnation',
      'crdtType',
      'crdtVersion',
      'internalState',
      'causalContext',
    ],
    excludedFields: ['projectedValueOnly', 'localFilePath', 'uiPreferences', 'workerId'],
    provesCrdtEquivalence: true,
    description: 'Complete internal CRDT metadata (replica slots, dots, removedDots).',
  },
  'projected-application-state': {
    mode: 'projected-application-state',
    includedFields: ['collectionId', 'recordId', 'stateKind', 'projectedValue'],
    excludedFields: ['internalCrdtMetadata', 'localFilePath', 'retryAttemptCount', 'workerId'],
    provesCrdtEquivalence: false,
    description:
      'Diagnostic user-visible projection only; matching values do NOT prove CRDT internal equivalence (CONS-004).',
  },
  'replication-metadata': {
    mode: 'replication-metadata',
    includedFields: ['streamId', 'checkpointSequence', 'vectorClock', 'hlc', 'executionGeneration'],
    excludedFields: ['recordPayload', 'localFilePath', 'uiPreferences'],
    provesCrdtEquivalence: false,
    description: 'Replication progress checkpoints and causal vector metadata without payloads.',
  },
};

export interface CanonicalRecordInput {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly recordIncarnation: string;
  readonly schemaVersion: number;
  readonly stateKind: CanonicalRecordKind;
  readonly revision: string;
  readonly deletedAt: string | null;
  readonly payload: unknown;
  readonly crdtType?: string;
  readonly crdtVersion?: number;
  readonly causalContext?: unknown;
}

/**
 * Classifies an arbitrary record payload into an explicit canonical state kind
 * so `missing`, `empty`, `null`, `tombstone`, `crdt`, and `active` never collide (`CONS-016`).
 */
export function classifyRecordStateKind(input: {
  readonly exists: boolean;
  readonly deletedAt: string | null;
  readonly isCrdt?: boolean;
  readonly payload: unknown;
}): CanonicalRecordKind {
  if (!input.exists) return 'missing';
  if (input.deletedAt !== null) return 'tombstone';
  if (input.isCrdt) return 'crdt';
  if (input.payload === null || input.payload === undefined) return 'null';
  if (
    typeof input.payload === 'object' &&
    !Array.isArray(input.payload) &&
    Object.keys(input.payload as Record<string, unknown>).length === 0
  ) {
    return 'empty';
  }
  return 'active';
}

export function buildCanonicalRecordEnvelope(
  mode: ComparisonMode,
  input: CanonicalRecordInput,
): Record<string, unknown> {
  const base = {
    collectionId: input.collectionId,
    comparisonMode: mode,
    projectId: input.projectId,
    recordId: input.recordId,
    recordIncarnation: input.recordIncarnation,
    schemaVersion: input.schemaVersion,
    stateKind: input.stateKind,
    workspaceId: input.workspaceId,
  };

  if (mode === 'projected-application-state') {
    return {
      ...base,
      projectedValue: input.stateKind === 'tombstone' ? null : (input.payload ?? null),
    };
  }

  if (mode === 'crdt-internal-state') {
    return {
      ...base,
      causalContext: input.causalContext ?? null,
      crdtType: input.crdtType ?? null,
      crdtVersion: input.crdtVersion ?? null,
      internalState: input.payload ?? null,
    };
  }

  if (mode === 'replication-metadata') {
    return {
      ...base,
      causalContext: input.causalContext ?? null,
      deletedAt: input.deletedAt,
      revision: input.revision,
    };
  }

  // authoritative-replica-state | local-working-state
  return {
    ...base,
    causalContext: input.causalContext ?? null,
    deletedAt: input.deletedAt,
    payload: input.stateKind === 'tombstone' ? null : (input.payload ?? null),
    revision: input.revision,
  };
}
