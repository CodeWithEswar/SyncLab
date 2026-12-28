import type { RecordFingerprint } from '../hashing/record-fingerprint.js';

export type SetReconciliationStatus =
  | 'matching'
  | 'missing_left'
  | 'missing_right'
  | 'divergent'
  | 'tombstone_mismatch'
  | 'incarnation_mismatch';

export interface SetReconciliationEntry {
  readonly collectionId: string;
  readonly recordId: string;
  readonly status: SetReconciliationStatus;
  readonly leftDigest: string | null;
  readonly rightDigest: string | null;
}

export interface SetReconciliationSummary {
  readonly comparedCount: number;
  readonly matchingCount: number;
  readonly missingLeftCount: number;
  readonly missingRightCount: number;
  readonly divergentCount: number;
  readonly tombstoneMismatchCount: number;
  readonly incarnationMismatchCount: number;
  readonly truncated: boolean;
  readonly entries: readonly SetReconciliationEntry[];
}

function keyOf(r: RecordFingerprint): string {
  return `${r.collectionId}\u0000${r.recordId}`;
}

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Deterministic sorted-merge set reconciliation over record fingerprints.
 * NEVER infers deletion from absence (`CONS-022`).
 * Complexity: O(N log N + M log M) sort + O(N + M) merge scan.
 */
export function reconcileRecordSets(
  left: readonly RecordFingerprint[],
  right: readonly RecordFingerprint[],
  maxEntries = 1_000,
): SetReconciliationSummary {
  const sortedLeft = [...left].sort((a, b) => compareUtf16(keyOf(a), keyOf(b)));
  const sortedRight = [...right].sort((a, b) => compareUtf16(keyOf(a), keyOf(b)));

  let i = 0;
  let j = 0;
  let matchingCount = 0;
  let missingLeftCount = 0;
  let missingRightCount = 0;
  let divergentCount = 0;
  let tombstoneMismatchCount = 0;
  let incarnationMismatchCount = 0;
  let truncated = false;
  const entries: SetReconciliationEntry[] = [];

  const pushEntry = (entry: SetReconciliationEntry) => {
    if (entries.length < maxEntries) entries.push(entry);
    else truncated = true;
  };

  while (i < sortedLeft.length || j < sortedRight.length) {
    const l = sortedLeft[i];
    const r = sortedRight[j];
    const kl = l ? keyOf(l) : null;
    const kr = r ? keyOf(r) : null;

    if (l && (!r || (kl !== null && kr !== null && kl < kr))) {
      missingRightCount += 1;
      pushEntry({
        collectionId: l.collectionId,
        recordId: l.recordId,
        status: 'missing_right',
        leftDigest: l.digest,
        rightDigest: null,
      });
      i += 1;
      continue;
    }

    if (r && (!l || (kl !== null && kr !== null && kr < kl))) {
      missingLeftCount += 1;
      pushEntry({
        collectionId: r.collectionId,
        recordId: r.recordId,
        status: 'missing_left',
        leftDigest: null,
        rightDigest: r.digest,
      });
      j += 1;
      continue;
    }

    if (l && r) {
      if (l.digest === r.digest) {
        matchingCount += 1;
      } else if (l.recordIncarnation !== r.recordIncarnation) {
        incarnationMismatchCount += 1;
        pushEntry({
          collectionId: l.collectionId,
          recordId: l.recordId,
          status: 'incarnation_mismatch',
          leftDigest: l.digest,
          rightDigest: r.digest,
        });
      } else if (l.stateKind === 'tombstone' || r.stateKind === 'tombstone') {
        tombstoneMismatchCount += 1;
        pushEntry({
          collectionId: l.collectionId,
          recordId: l.recordId,
          status: 'tombstone_mismatch',
          leftDigest: l.digest,
          rightDigest: r.digest,
        });
      } else {
        divergentCount += 1;
        pushEntry({
          collectionId: l.collectionId,
          recordId: l.recordId,
          status: 'divergent',
          leftDigest: l.digest,
          rightDigest: r.digest,
        });
      }
      i += 1;
      j += 1;
    }
  }

  return {
    comparedCount:
      matchingCount +
      missingLeftCount +
      missingRightCount +
      divergentCount +
      tombstoneMismatchCount +
      incarnationMismatchCount,
    matchingCount,
    missingLeftCount,
    missingRightCount,
    divergentCount,
    tombstoneMismatchCount,
    incarnationMismatchCount,
    truncated,
    entries,
  };
}
