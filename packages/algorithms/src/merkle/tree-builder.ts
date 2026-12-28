import type { ComparisonMode } from '../hashing/canonical-state.js';
import {
  HASH_DOMAINS,
  HASH_FORMAT_VERSION,
  canonicalizeStateValue,
  hashDomainSeparated,
} from '../hashing/domain-separation.js';
import type { RecordFingerprint } from '../hashing/record-fingerprint.js';
import {
  DEFAULT_MERKLE_BOUNDS,
  MERKLE_TREE_FORMAT_VERSION,
  type MerkleBoundsConfig,
  type MerkleLeafEntry,
  type MerkleNode,
  type MerkleTree,
} from './contracts.js';
import {
  buildMerkleCompositeKey,
  computePartitionPath,
  formatRangeLabel,
} from './range-partition.js';

function compareUtf16(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function computeEmptyRootDigest(
  workspaceId: string,
  projectId: string,
  comparisonMode: ComparisonMode,
): Promise<string> {
  return hashDomainSeparated(
    HASH_DOMAINS.merkleEmpty,
    canonicalizeStateValue({
      comparisonMode,
      projectId,
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
      workspaceId,
    }),
  );
}

async function computeLeafDigest(
  path: string,
  entries: readonly MerkleLeafEntry[],
): Promise<string> {
  return hashDomainSeparated(
    HASH_DOMAINS.merkleLeaf,
    canonicalizeStateValue({
      entries: entries.map((e) => ({
        c: e.collectionId,
        h: e.digest,
        i: e.recordIncarnation,
        k: e.stateKind,
        r: e.recordId,
      })),
      path,
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
    }),
  );
}

async function computeInternalDigest(
  path: string,
  depth: number,
  children: Readonly<Record<string, MerkleNode>>,
): Promise<string> {
  const orderedKeys = Object.keys(children).sort(compareUtf16);
  return hashDomainSeparated(
    HASH_DOMAINS.merkleNode,
    canonicalizeStateValue({
      children: orderedKeys.map((bucket) => ({
        b: bucket,
        h: children[bucket]?.digest ?? '',
        n: children[bucket]?.recordCount ?? 0,
      })),
      depth,
      path,
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
    }),
  );
}

/**
 * Correctness-first full-build deterministic Merkle radix tree (`CONS-024`).
 * Uses fixed key-hash prefix buckets so record insertions never shift sibling ranges.
 *
 * Complexity:
 * - Build: O(N * D) bucket assignment + O(N log(N/B^D)) leaf sort + O(M) node hashes.
 * - Worst-case memory: O(N + M) where M <= min(N * D, sum_{d=0..D} B^d).
 */
export async function buildMerkleTree(input: {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly records: readonly RecordFingerprint[];
  readonly bounds?: Partial<MerkleBoundsConfig>;
}): Promise<MerkleTree> {
  const bounds: MerkleBoundsConfig = { ...DEFAULT_MERKLE_BOUNDS, ...input.bounds };

  if (input.records.length > bounds.maxRecords) {
    throw new Error(
      `Merkle input exceeds maxRecords (${input.records.length} > ${bounds.maxRecords}).`,
    );
  }

  const seenKeys = new Set<string>();
  const leafBuckets = new Map<string, MerkleLeafEntry[]>();

  let tombstoneCount = 0;

  for (const rec of input.records) {
    if (rec.comparisonMode !== input.comparisonMode) {
      throw new Error(
        `Incompatible record comparisonMode "${rec.comparisonMode}" for Merkle tree (${input.comparisonMode}).`,
      );
    }
    const compositeKey = buildMerkleCompositeKey(rec.collectionId, rec.recordId);
    if (seenKeys.has(compositeKey)) {
      throw new Error(
        `Duplicate record identity "${rec.collectionId}:${rec.recordId}" rejected by Merkle tree builder.`,
      );
    }
    seenKeys.add(compositeKey);
    if (rec.stateKind === 'tombstone') tombstoneCount += 1;

    const pathSegments = await computePartitionPath(
      rec.collectionId,
      rec.recordId,
      bounds.branchingFactor,
      bounds.maxDepth,
    );
    const leafPath = pathSegments.join('/');
    const existing = leafBuckets.get(leafPath);
    const entry: MerkleLeafEntry = {
      key: compositeKey,
      collectionId: rec.collectionId,
      recordId: rec.recordId,
      recordIncarnation: rec.recordIncarnation,
      stateKind: rec.stateKind,
      digest: rec.digest,
    };
    if (existing) existing.push(entry);
    else leafBuckets.set(leafPath, [entry]);
  }

  if (input.records.length === 0) {
    const emptyDigest = await computeEmptyRootDigest(
      input.workspaceId,
      input.projectId,
      input.comparisonMode,
    );
    const root: MerkleNode = {
      path: '',
      depth: 0,
      isLeaf: false,
      digest: emptyDigest,
      recordCount: 0,
      tombstoneCount: 0,
      rangeLabel: formatRangeLabel('', bounds.branchingFactor),
      children: {},
      entries: [],
    };
    return {
      manifest: {
        treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
        hashFormatVersion: HASH_FORMAT_VERSION,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        comparisonMode: input.comparisonMode,
        comparisonBoundary: input.comparisonBoundary,
        branchingFactor: bounds.branchingFactor,
        maxDepth: bounds.maxDepth,
        recordCount: 0,
        tombstoneCount: 0,
        nodeCount: 1,
        rootDigest: emptyDigest,
      },
      root,
    };
  }

  // Group materialized nodes bottom-up by path string.
  const nodesByPath = new Map<string, MerkleNode>();
  let nodeCount = 0;

  const ensureNodeBudget = () => {
    nodeCount += 1;
    if (nodeCount > bounds.maxNodes) {
      throw new Error(`Merkle tree exceeded maxNodes (${bounds.maxNodes}).`);
    }
  };

  // Build leaf nodes
  const leafPaths = Array.from(leafBuckets.keys()).sort(compareUtf16);
  for (const path of leafPaths) {
    const entries = leafBuckets.get(path) ?? [];
    entries.sort((a, b) => compareUtf16(a.key, b.key));
    const digest = await computeLeafDigest(path, entries);
    const leafTombstones = entries.reduce(
      (sum, item) => sum + (item.stateKind === 'tombstone' ? 1 : 0),
      0,
    );
    ensureNodeBudget();
    nodesByPath.set(path, {
      path,
      depth: bounds.maxDepth,
      isLeaf: true,
      digest,
      recordCount: entries.length,
      tombstoneCount: leafTombstones,
      rangeLabel: formatRangeLabel(path, bounds.branchingFactor),
      children: {},
      entries,
    });
  }

  // Roll up internal levels from maxDepth - 1 down to 0
  for (let depth = bounds.maxDepth - 1; depth >= 0; depth--) {
    const parentChildren = new Map<string, Record<string, MerkleNode>>();

    for (const [nodePath, node] of nodesByPath.entries()) {
      if (node.depth !== depth + 1) continue;
      const slashIdx = nodePath.lastIndexOf('/');
      const parentPath = slashIdx === -1 ? '' : nodePath.slice(0, slashIdx);
      const bucket = slashIdx === -1 ? nodePath : nodePath.slice(slashIdx + 1);
      const map = parentChildren.get(parentPath) ?? {};
      map[bucket] = node;
      parentChildren.set(parentPath, map);
    }

    const sortedParents = Array.from(parentChildren.keys()).sort(compareUtf16);
    for (const parentPath of sortedParents) {
      const children = parentChildren.get(parentPath) ?? {};
      const sortedChildKeys = Object.keys(children).sort(compareUtf16);
      const canonicalChildren: Record<string, MerkleNode> = {};
      let recCount = 0;
      let tombCount = 0;
      for (const k of sortedChildKeys) {
        const child = children[k];
        if (!child) continue;
        canonicalChildren[k] = child;
        recCount += child.recordCount;
        tombCount += child.tombstoneCount;
      }
      const digest = await computeInternalDigest(parentPath, depth, canonicalChildren);
      ensureNodeBudget();
      nodesByPath.set(parentPath, {
        path: parentPath,
        depth,
        isLeaf: false,
        digest,
        recordCount: recCount,
        tombstoneCount: tombCount,
        rangeLabel: formatRangeLabel(parentPath, bounds.branchingFactor),
        children: canonicalChildren,
        entries: [],
      });
    }
  }

  const root = nodesByPath.get('');
  if (!root) {
    throw new Error('Failed to materialize Merkle root node.');
  }

  return {
    manifest: {
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
      hashFormatVersion: HASH_FORMAT_VERSION,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      comparisonMode: input.comparisonMode,
      comparisonBoundary: input.comparisonBoundary,
      branchingFactor: bounds.branchingFactor,
      maxDepth: bounds.maxDepth,
      recordCount: input.records.length,
      tombstoneCount,
      nodeCount,
      rootDigest: root.digest,
    },
    root,
  };
}
