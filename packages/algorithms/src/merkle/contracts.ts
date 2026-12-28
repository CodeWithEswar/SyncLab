import type { ComparisonMode } from '../hashing/canonical-state.js';
import type { HASH_FORMAT_VERSION } from '../hashing/domain-separation.js';
import type { RecordFingerprint } from '../hashing/record-fingerprint.js';

export const MERKLE_TREE_FORMAT_VERSION = 1 as const;

export interface MerkleBoundsConfig {
  readonly branchingFactor: number;
  readonly maxDepth: number;
  readonly maxRecords: number;
  readonly maxNodes: number;
  readonly maxVisitedNodes: number;
}

export const DEFAULT_MERKLE_BOUNDS: MerkleBoundsConfig = {
  branchingFactor: 16,
  maxDepth: 2,
  maxRecords: 50_000,
  maxNodes: 20_000,
  maxVisitedNodes: 20_000,
};

export interface MerkleLeafEntry {
  readonly key: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly recordIncarnation: string;
  readonly stateKind: RecordFingerprint['stateKind'];
  readonly digest: string;
}

export interface MerkleNode {
  readonly path: string;
  readonly depth: number;
  readonly isLeaf: boolean;
  readonly digest: string;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly rangeLabel: string;
  readonly children: Readonly<Record<string, MerkleNode>>;
  readonly entries: readonly MerkleLeafEntry[];
}

export interface MerkleManifest {
  readonly treeFormatVersion: typeof MERKLE_TREE_FORMAT_VERSION;
  readonly hashFormatVersion: typeof HASH_FORMAT_VERSION;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly comparisonMode: ComparisonMode;
  readonly comparisonBoundary: string | null;
  readonly branchingFactor: number;
  readonly maxDepth: number;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly nodeCount: number;
  readonly rootDigest: string;
}

export interface MerkleTree {
  readonly manifest: MerkleManifest;
  readonly root: MerkleNode;
}

export interface MerkleComparisonOptions {
  readonly maxVisitedNodes?: number;
  readonly maxDivergentRecords?: number;
  readonly signal?: AbortSignal;
}

export type MerkleDifferenceKind =
  | 'missing_left'
  | 'missing_right'
  | 'digest_mismatch'
  | 'tombstone_mismatch'
  | 'incarnation_mismatch';

export interface MerkleRecordDifference {
  readonly collectionId: string;
  readonly recordId: string;
  readonly kind: MerkleDifferenceKind;
  readonly leftDigest: string | null;
  readonly rightDigest: string | null;
  readonly leftIncarnation: string | null;
  readonly rightIncarnation: string | null;
  readonly leftStateKind: RecordFingerprint['stateKind'] | null;
  readonly rightStateKind: RecordFingerprint['stateKind'] | null;
}

export interface MerkleComparisonResult {
  readonly status: 'equivalent' | 'divergent' | 'incompatible' | 'cancelled' | 'budget_exceeded';
  readonly reason: string | null;
  readonly visitedNodes: number;
  readonly excludedBranches: number;
  readonly mismatchedBranches: readonly string[];
  readonly matchedBranches: readonly string[];
  readonly comparedRecords: number;
  readonly differences: readonly MerkleRecordDifference[];
  readonly truncated: boolean;
}
