import { HASH_DOMAINS, hashDomainSeparated } from '../hashing/domain-separation.js';

/**
 * Computes a deterministic composite key string independent of locale.
 */
export function buildMerkleCompositeKey(collectionId: string, recordId: string): string {
  return `${collectionId}\u0000${recordId}`;
}

/**
 * Computes the deterministic partition bucket path using fixed key-hash prefixes (`CONS-024`).
 *
 * Unlike positional splits, inserting or deleting a record only mutates its own
 * path from leaf to root — neighboring buckets never shift.
 */
export async function computePartitionPath(
  collectionId: string,
  recordId: string,
  branchingFactor: number,
  maxDepth: number,
): Promise<readonly string[]> {
  if (!Number.isInteger(branchingFactor) || branchingFactor < 2 || branchingFactor > 16) {
    throw new Error(`Invalid Merkle branchingFactor (${branchingFactor}); expected 2..16.`);
  }
  if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 4) {
    throw new Error(`Invalid Merkle maxDepth (${maxDepth}); expected 1..4.`);
  }

  const keyHash = await hashDomainSeparated(
    HASH_DOMAINS.merkleKey,
    buildMerkleCompositeKey(collectionId, recordId),
  );
  const segments: string[] = [];
  for (let d = 0; d < maxDepth; d++) {
    const byteHex = keyHash.slice(d * 2, d * 2 + 2);
    const val = Number.parseInt(byteHex, 16) % branchingFactor;
    segments.push(val.toString(16));
  }
  return segments;
}

export function formatRangeLabel(path: string, branchingFactor: number): string {
  if (path === '') return `root (0..${(branchingFactor - 1).toString(16)})`;
  return `bucket/${path}`;
}
