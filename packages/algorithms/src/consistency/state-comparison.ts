import type { ComparisonMode } from '../hashing/canonical-state.js';

export interface ComparableManifestHeader {
  readonly replicaId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly schemaVersion: number;
  readonly stateFormatVersion: number;
  readonly hashFormatVersion: number;
  readonly treeFormatVersion: number;
  readonly rootFingerprint: string;
}

export interface EquivalenceGroup {
  readonly groupKey: string;
  readonly rootFingerprint: string;
  readonly replicaIds: readonly string[];
}

/**
 * Groups compatible manifests sharing an identical root fingerprint to avoid
 * redundant quadratic pairwise comparisons across large replica sets.
 */
export function groupEquivalentManifests(
  manifests: readonly ComparableManifestHeader[],
): readonly EquivalenceGroup[] {
  const groups = new Map<string, { rootFingerprint: string; replicaIds: string[] }>();

  for (const m of manifests) {
    const key = [
      m.workspaceId,
      m.projectId,
      m.comparisonMode,
      m.schemaVersion,
      m.stateFormatVersion,
      m.hashFormatVersion,
      m.treeFormatVersion,
      m.rootFingerprint,
    ].join('|');
    const existing = groups.get(key);
    if (existing) {
      existing.replicaIds.push(m.replicaId);
    } else {
      groups.set(key, { rootFingerprint: m.rootFingerprint, replicaIds: [m.replicaId] });
    }
  }

  return Array.from(groups.entries()).map(([groupKey, g]) => ({
    groupKey,
    rootFingerprint: g.rootFingerprint,
    replicaIds: g.replicaIds.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  }));
}

export function checkManifestCompatibility(
  left: ComparableManifestHeader,
  right: ComparableManifestHeader,
): { readonly compatible: boolean; readonly reason: string | null } {
  if (left.workspaceId !== right.workspaceId || left.projectId !== right.projectId) {
    return { compatible: false, reason: 'Cross-tenant or cross-project scope mismatch.' };
  }
  if (left.comparisonMode !== right.comparisonMode) {
    return {
      compatible: false,
      reason: `Comparison mode mismatch (${left.comparisonMode} vs ${right.comparisonMode}).`,
    };
  }
  if (left.schemaVersion !== right.schemaVersion) {
    return {
      compatible: false,
      reason: `Schema version mismatch (${left.schemaVersion} vs ${right.schemaVersion}).`,
    };
  }
  if (left.stateFormatVersion !== right.stateFormatVersion) {
    return {
      compatible: false,
      reason: `State format version mismatch (${left.stateFormatVersion} vs ${right.stateFormatVersion}).`,
    };
  }
  if (
    left.hashFormatVersion !== right.hashFormatVersion ||
    left.treeFormatVersion !== right.treeFormatVersion
  ) {
    return { compatible: false, reason: 'Hash or Merkle tree format version mismatch.' };
  }
  return { compatible: true, reason: null };
}
