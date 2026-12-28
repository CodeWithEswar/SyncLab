import { FORBIDDEN_DIFF_KEYS } from '../diff/field-path.js';

export const HASH_FORMAT_VERSION = 1 as const;
export const STATE_FORMAT_VERSION = 1 as const;

export const HASH_DOMAINS = {
  recordState: 'synclab.record-state.v1',
  collectionState: 'synclab.collection-state.v1',
  projectState: 'synclab.project-state.v1',
  merkleKey: 'synclab.merkle-key.v1',
  merkleEmpty: 'synclab.merkle-empty.v1',
  merkleLeaf: 'synclab.merkle-leaf.v1',
  merkleNode: 'synclab.merkle-node.v1',
} as const;

export interface CanonicalHashingBounds {
  readonly maxDepth: number;
  readonly maxObjectKeys: number;
  readonly maxArrayLength: number;
  readonly maxSerializedBytes: number;
}

export const DEFAULT_HASHING_BOUNDS: CanonicalHashingBounds = {
  maxDepth: 24,
  maxObjectKeys: 1_000,
  maxArrayLength: 5_000,
  maxSerializedBytes: 262_144,
};

/**
 * Deterministic UTF-8 canonical serializer compatible with RFC 8785 key ordering.
 * Preserves `bigint` as exact tagged string objects when needed and rejects
 * forbidden prototype keys, non-finite numbers, circular graphs, and functions.
 */
export function canonicalizeStateValue(
  value: unknown,
  bounds: CanonicalHashingBounds = DEFAULT_HASHING_BOUNDS,
): string {
  const seen = new WeakSet<object>();

  const encode = (node: unknown, depth: number): string => {
    if (depth > bounds.maxDepth) {
      throw new Error(`Canonical state exceeds max depth (${bounds.maxDepth}).`);
    }
    if (node === null) return 'null';

    const t = typeof node;
    if (t === 'boolean') return node ? 'true' : 'false';
    if (t === 'number') {
      const n = node as number;
      if (!Number.isFinite(n)) {
        throw new Error('Non-finite numbers are prohibited in canonical state.');
      }
      return Object.is(n, -0) ? '0' : JSON.stringify(n);
    }
    if (t === 'bigint') {
      return JSON.stringify({ $bigint: (node as bigint).toString() });
    }
    if (t === 'string') return JSON.stringify(node);
    if (t !== 'object') {
      throw new Error(`Unsupported value type "${t}" in canonical state.`);
    }

    const obj = node as object;
    if (seen.has(obj)) {
      throw new Error('Circular reference detected in canonical state.');
    }
    seen.add(obj);

    try {
      if (Array.isArray(obj)) {
        if (obj.length > bounds.maxArrayLength) {
          throw new Error(`Array exceeds max length (${bounds.maxArrayLength}).`);
        }
        return `[${obj.map((item) => encode(item, depth + 1)).join(',')}]`;
      }

      const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      if (keys.length > bounds.maxObjectKeys) {
        throw new Error(`Object exceeds max keys (${bounds.maxObjectKeys}).`);
      }

      const record = obj as Record<string, unknown>;
      const parts: string[] = [];
      for (const key of keys) {
        if (FORBIDDEN_DIFF_KEYS.has(key)) {
          throw new Error(`Forbidden prototype key "${key}" rejected in canonical state.`);
        }
        const prop = record[key];
        if (prop === undefined) continue;
        parts.push(`${JSON.stringify(key)}:${encode(prop, depth + 1)}`);
      }
      return `{${parts.join(',')}}`;
    } finally {
      seen.delete(obj);
    }
  };

  const out = encode(value, 0);
  const bytes = new TextEncoder().encode(out).byteLength;
  if (bytes > bounds.maxSerializedBytes) {
    throw new Error(
      `Canonical state exceeds byte limit (${bytes} > ${bounds.maxSerializedBytes}).`,
    );
  }
  return out;
}

/**
 * Cross-runtime lowercase hex SHA-256 over UTF-8 text using Web Crypto.
 * Produces identical output in Node.js 22+/24 and modern browsers (`CONS-015`).
 *
 * NOTE: A state hash is NOT a digital signature or authorization proof.
 */
export async function sha256HexUtf8(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export async function hashDomainSeparated(
  domain: string,
  canonicalPayload: string,
): Promise<string> {
  return sha256HexUtf8(`${domain}\u0000${canonicalPayload}`);
}
