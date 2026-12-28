import {
  buildCanonicalRecordEnvelope,
  type CanonicalRecordInput,
  type CanonicalRecordKind,
  type ComparisonMode,
} from './canonical-state.js';
import {
  HASH_DOMAINS,
  HASH_FORMAT_VERSION,
  canonicalizeStateValue,
  hashDomainSeparated,
  type CanonicalHashingBounds,
} from './domain-separation.js';

export interface RecordFingerprint {
  readonly recordId: string;
  readonly collectionId: string;
  readonly recordIncarnation: string;
  readonly stateKind: CanonicalRecordKind;
  readonly schemaVersion: number;
  readonly comparisonMode: ComparisonMode;
  readonly hashFormatVersion: typeof HASH_FORMAT_VERSION;
  readonly digest: string;
}

export async function computeRecordFingerprint(
  mode: ComparisonMode,
  input: CanonicalRecordInput,
  bounds?: CanonicalHashingBounds,
): Promise<RecordFingerprint> {
  const envelope = {
    domain: HASH_DOMAINS.recordState,
    hashFormatVersion: HASH_FORMAT_VERSION,
    ...buildCanonicalRecordEnvelope(mode, input),
  };
  const canonical = canonicalizeStateValue(envelope, bounds);
  const digest = await hashDomainSeparated(HASH_DOMAINS.recordState, canonical);

  return {
    recordId: input.recordId,
    collectionId: input.collectionId,
    recordIncarnation: input.recordIncarnation,
    stateKind: input.stateKind,
    schemaVersion: input.schemaVersion,
    comparisonMode: mode,
    hashFormatVersion: HASH_FORMAT_VERSION,
    digest,
  };
}
