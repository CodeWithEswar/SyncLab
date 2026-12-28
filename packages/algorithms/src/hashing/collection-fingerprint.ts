import type { ComparisonMode } from './canonical-state.js';
import {
  HASH_DOMAINS,
  HASH_FORMAT_VERSION,
  canonicalizeStateValue,
  hashDomainSeparated,
} from './domain-separation.js';
import type { RecordFingerprint } from './record-fingerprint.js';

export interface CollectionFingerprint {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly comparisonMode: ComparisonMode;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly hashFormatVersion: typeof HASH_FORMAT_VERSION;
  readonly digest: string;
}

export interface ProjectFingerprint {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly collectionCount: number;
  readonly totalRecordCount: number;
  readonly totalTombstoneCount: number;
  readonly hashFormatVersion: typeof HASH_FORMAT_VERSION;
  readonly digest: string;
}

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Computes a deterministic collection fingerprint independent of retrieval order.
 * Rejects duplicate record IDs and sorts strictly by UTF-16 code units.
 * Complexity: O(N log N) sorting + O(N) canonicalization & SHA-256.
 */
export async function computeCollectionFingerprint(input: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly comparisonMode: ComparisonMode;
  readonly records: readonly RecordFingerprint[];
}): Promise<CollectionFingerprint> {
  const seen = new Set<string>();
  const ordered = [...input.records].sort((a, b) => compareUtf16(a.recordId, b.recordId));

  let tombstoneCount = 0;
  const entries: { readonly id: string; readonly inc: string; readonly h: string }[] = [];

  for (const rec of ordered) {
    if (seen.has(rec.recordId)) {
      throw new Error(
        `Duplicate recordId "${rec.recordId}" in collection "${input.collectionId}".`,
      );
    }
    if (rec.comparisonMode !== input.comparisonMode) {
      throw new Error(
        `Incompatible record comparisonMode "${rec.comparisonMode}" for collection "${input.collectionId}" (${input.comparisonMode}).`,
      );
    }
    seen.add(rec.recordId);
    if (rec.stateKind === 'tombstone') tombstoneCount += 1;
    entries.push({ id: rec.recordId, inc: rec.recordIncarnation, h: rec.digest });
  }

  const payload = {
    collectionId: input.collectionId,
    comparisonMode: input.comparisonMode,
    domain: HASH_DOMAINS.collectionState,
    entries,
    hashFormatVersion: HASH_FORMAT_VERSION,
    projectId: input.projectId,
    recordCount: ordered.length,
    schemaVersion: input.schemaVersion,
    tombstoneCount,
    workspaceId: input.workspaceId,
  };

  const canonical = canonicalizeStateValue(payload);
  const digest = await hashDomainSeparated(HASH_DOMAINS.collectionState, canonical);

  return {
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    collectionId: input.collectionId,
    schemaVersion: input.schemaVersion,
    comparisonMode: input.comparisonMode,
    recordCount: ordered.length,
    tombstoneCount,
    hashFormatVersion: HASH_FORMAT_VERSION,
    digest,
  };
}

/**
 * Computes a project-level fingerprint from authorized collection manifests.
 * Excludes workspace membership metadata from application data fingerprints.
 */
export async function computeProjectFingerprint(input: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly collections: readonly CollectionFingerprint[];
}): Promise<ProjectFingerprint> {
  const seen = new Set<string>();
  const ordered = [...input.collections].sort((a, b) =>
    compareUtf16(a.collectionId, b.collectionId),
  );

  let totalRecordCount = 0;
  let totalTombstoneCount = 0;
  const entries: { readonly id: string; readonly v: number; readonly h: string }[] = [];

  for (const col of ordered) {
    if (seen.has(col.collectionId)) {
      throw new Error(`Duplicate collectionId "${col.collectionId}" in project fingerprint.`);
    }
    if (col.comparisonMode !== input.comparisonMode) {
      throw new Error(`Incompatible collection comparisonMode "${col.comparisonMode}".`);
    }
    seen.add(col.collectionId);
    totalRecordCount += col.recordCount;
    totalTombstoneCount += col.tombstoneCount;
    entries.push({ id: col.collectionId, v: col.schemaVersion, h: col.digest });
  }

  const payload = {
    collectionCount: ordered.length,
    collections: entries,
    comparisonBoundary: input.comparisonBoundary,
    comparisonMode: input.comparisonMode,
    domain: HASH_DOMAINS.projectState,
    hashFormatVersion: HASH_FORMAT_VERSION,
    projectId: input.projectId,
    workspaceId: input.workspaceId,
  };
  const canonical = canonicalizeStateValue(payload);
  const digest = await hashDomainSeparated(HASH_DOMAINS.projectState, canonical);

  return {
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    comparisonMode: input.comparisonMode,
    comparisonBoundary: input.comparisonBoundary,
    collectionCount: ordered.length,
    totalRecordCount,
    totalTombstoneCount,
    hashFormatVersion: HASH_FORMAT_VERSION,
    digest,
  };
}
