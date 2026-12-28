import {
  DEFAULT_MERKLE_BOUNDS,
  type MerkleComparisonOptions,
  type MerkleComparisonResult,
  type MerkleLeafEntry,
  type MerkleManifest,
  type MerkleNode,
  type MerkleRecordDifference,
  type MerkleTree,
} from './contracts.js';

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function areMerkleManifestsCompatible(
  left: MerkleManifest,
  right: MerkleManifest,
): { readonly compatible: boolean; readonly reason: string | null } {
  if (left.treeFormatVersion !== right.treeFormatVersion) {
    return {
      compatible: false,
      reason: `Incompatible treeFormatVersion (${left.treeFormatVersion} vs ${right.treeFormatVersion}).`,
    };
  }
  if (left.hashFormatVersion !== right.hashFormatVersion) {
    return {
      compatible: false,
      reason: `Incompatible hashFormatVersion (${left.hashFormatVersion} vs ${right.hashFormatVersion}).`,
    };
  }
  if (left.workspaceId !== right.workspaceId || left.projectId !== right.projectId) {
    return {
      compatible: false,
      reason: 'Cross-tenant or cross-project Merkle comparison is prohibited (CONS-027).',
    };
  }
  if (left.comparisonMode !== right.comparisonMode) {
    return {
      compatible: false,
      reason: `Incompatible comparisonMode (${left.comparisonMode} vs ${right.comparisonMode}).`,
    };
  }
  if (left.branchingFactor !== right.branchingFactor || left.maxDepth !== right.maxDepth) {
    return {
      compatible: false,
      reason: `Incompatible partitioning (${left.branchingFactor}^${left.maxDepth} vs ${right.branchingFactor}^${right.maxDepth}).`,
    };
  }
  return { compatible: true, reason: null };
}

function classifyLeafDiff(
  left: MerkleLeafEntry | undefined,
  right: MerkleLeafEntry | undefined,
): MerkleRecordDifference | null {
  if (left && !right) {
    return {
      collectionId: left.collectionId,
      recordId: left.recordId,
      kind: 'missing_right',
      leftDigest: left.digest,
      rightDigest: null,
      leftIncarnation: left.recordIncarnation,
      rightIncarnation: null,
      leftStateKind: left.stateKind,
      rightStateKind: null,
    };
  }
  if (!left && right) {
    return {
      collectionId: right.collectionId,
      recordId: right.recordId,
      kind: 'missing_left',
      leftDigest: null,
      rightDigest: right.digest,
      leftIncarnation: null,
      rightIncarnation: right.recordIncarnation,
      leftStateKind: null,
      rightStateKind: right.stateKind,
    };
  }
  if (!left || !right || left.digest === right.digest) return null;

  const kind: MerkleRecordDifference['kind'] =
    left.recordIncarnation !== right.recordIncarnation
      ? 'incarnation_mismatch'
      : left.stateKind === 'tombstone' || right.stateKind === 'tombstone'
        ? 'tombstone_mismatch'
        : 'digest_mismatch';

  return {
    collectionId: left.collectionId,
    recordId: left.recordId,
    kind,
    leftDigest: left.digest,
    rightDigest: right.digest,
    leftIncarnation: left.recordIncarnation,
    rightIncarnation: right.recordIncarnation,
    leftStateKind: left.stateKind,
    rightStateKind: right.stateKind,
  };
}

/**
 * Bounded, cancellable hierarchical Merkle tree comparison (`CONS-025`).
 *
 * Matching branches are skipped without descending into leaves.
 * Worst-case comparison visits all nodes when every branch differs.
 */
export function compareMerkleTrees(
  left: MerkleTree,
  right: MerkleTree,
  options: MerkleComparisonOptions = {},
): MerkleComparisonResult {
  const maxVisitedNodes = options.maxVisitedNodes ?? DEFAULT_MERKLE_BOUNDS.maxVisitedNodes;
  const maxDivergentRecords = options.maxDivergentRecords ?? 1_000;

  const compat = areMerkleManifestsCompatible(left.manifest, right.manifest);
  if (!compat.compatible) {
    return {
      status: 'incompatible',
      reason: compat.reason,
      visitedNodes: 0,
      excludedBranches: 0,
      mismatchedBranches: [],
      matchedBranches: [],
      comparedRecords: 0,
      differences: [],
      truncated: false,
    };
  }

  if (options.signal?.aborted) {
    return {
      status: 'cancelled',
      reason: 'Comparison cancelled before traversal.',
      visitedNodes: 0,
      excludedBranches: 0,
      mismatchedBranches: [],
      matchedBranches: [],
      comparedRecords: 0,
      differences: [],
      truncated: true,
    };
  }

  if (left.root.digest === right.root.digest) {
    return {
      status: 'equivalent',
      reason: null,
      visitedNodes: 1,
      excludedBranches: Object.keys(left.root.children).length,
      mismatchedBranches: [],
      matchedBranches: ['root'],
      comparedRecords: 0,
      differences: [],
      truncated: false,
    };
  }

  const stack: {
    readonly path: string;
    readonly leftNode: MerkleNode | undefined;
    readonly rightNode: MerkleNode | undefined;
  }[] = [{ path: '', leftNode: left.root, rightNode: right.root }];

  let visitedNodes = 0;
  let excludedBranches = 0;
  let comparedRecords = 0;
  let truncated = false;
  const mismatchedBranches: string[] = [];
  const matchedBranches: string[] = [];
  const differences: MerkleRecordDifference[] = [];

  while (stack.length > 0) {
    if (options.signal?.aborted) {
      return {
        status: 'cancelled',
        reason: 'Comparison aborted via AbortSignal.',
        visitedNodes,
        excludedBranches,
        mismatchedBranches,
        matchedBranches,
        comparedRecords,
        differences,
        truncated: true,
      };
    }

    const frame = stack.pop();
    if (!frame) continue;

    visitedNodes += 1;
    if (visitedNodes > maxVisitedNodes) {
      return {
        status: 'budget_exceeded',
        reason: `Exceeded maxVisitedNodes (${maxVisitedNodes}).`,
        visitedNodes,
        excludedBranches,
        mismatchedBranches,
        matchedBranches,
        comparedRecords,
        differences,
        truncated: true,
      };
    }

    const { leftNode, rightNode } = frame;
    const label = frame.path || 'root';

    if (leftNode && rightNode && leftNode.digest === rightNode.digest) {
      excludedBranches += 1;
      matchedBranches.push(label);
      continue;
    }

    mismatchedBranches.push(label);

    const isLeafLevel =
      (leftNode?.isLeaf ?? false) ||
      (rightNode?.isLeaf ?? false) ||
      (leftNode !== undefined && Object.keys(leftNode.children).length === 0) ||
      (rightNode !== undefined && Object.keys(rightNode.children).length === 0);

    if (
      isLeafLevel &&
      (!leftNode || leftNode.isLeaf || Object.keys(leftNode.children).length === 0) &&
      (!rightNode || rightNode.isLeaf || Object.keys(rightNode.children).length === 0)
    ) {
      const leftEntries = leftNode?.entries ?? [];
      const rightEntries = rightNode?.entries ?? [];
      let i = 0;
      let j = 0;
      while (i < leftEntries.length || j < rightEntries.length) {
        const l = leftEntries[i];
        const r = rightEntries[j];
        if (l && (!r || l.key < r.key)) {
          comparedRecords += 1;
          const diff = classifyLeafDiff(l, undefined);
          if (diff) {
            if (differences.length < maxDivergentRecords) differences.push(diff);
            else truncated = true;
          }
          i += 1;
        } else if (r && (!l || r.key < l.key)) {
          comparedRecords += 1;
          const diff = classifyLeafDiff(undefined, r);
          if (diff) {
            if (differences.length < maxDivergentRecords) differences.push(diff);
            else truncated = true;
          }
          j += 1;
        } else if (l && r) {
          comparedRecords += 1;
          const diff = classifyLeafDiff(l, r);
          if (diff) {
            if (differences.length < maxDivergentRecords) differences.push(diff);
            else truncated = true;
          }
          i += 1;
          j += 1;
        }
      }
      continue;
    }

    const bucketSet = new Set<string>([
      ...Object.keys(leftNode?.children ?? {}),
      ...Object.keys(rightNode?.children ?? {}),
    ]);
    const sortedBuckets = Array.from(bucketSet).sort(compareUtf16);

    // Push in reverse so stack visits ascending bucket order.
    for (let idx = sortedBuckets.length - 1; idx >= 0; idx--) {
      const bucket = sortedBuckets[idx];
      if (!bucket) continue;
      const childPath = frame.path ? `${frame.path}/${bucket}` : bucket;
      stack.push({
        path: childPath,
        leftNode: leftNode?.children[bucket],
        rightNode: rightNode?.children[bucket],
      });
    }
  }

  return {
    status: differences.length === 0 ? 'equivalent' : 'divergent',
    reason: null,
    visitedNodes,
    excludedBranches,
    mismatchedBranches,
    matchedBranches,
    comparedRecords,
    differences,
    truncated,
  };
}
