import { FORBIDDEN_DIFF_KEYS, parseJsonPointer } from '../diff/field-path.js';
import {
  DEFAULT_DIFF_OPTIONS,
  isPlainObject,
  type FieldDifference,
  type StructuralDiffOptions,
} from '../diff/structural-diff.js';
import { computeThreeWayDiff } from '../diff/three-way-diff.js';

export interface ThreeWayMergeResult {
  readonly baseAvailable: boolean;
  readonly proposedPayload: Readonly<Record<string, unknown>> | null;
  readonly appliedLocalPaths: readonly string[];
  readonly appliedRemotePaths: readonly string[];
  readonly identicalChangePaths: readonly string[];
  readonly unresolvedPaths: readonly string[];
  readonly structuralConflicts: readonly string[];
  readonly requiresValidation: true;
  readonly fullyMerged: boolean;
}

function cloneJsonDeep(value: unknown, depth = 0, maxDepth = 16): unknown {
  if (depth > maxDepth) {
    throw new Error(`Clone exceeded maxDepth (${maxDepth}).`);
  }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => cloneJsonDeep(item, depth + 1, maxDepth));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_DIFF_KEYS.has(k)) {
      throw new Error(`Forbidden prototype key "${k}" rejected during merge.`);
    }
    out[k] = cloneJsonDeep(v, depth + 1, maxDepth);
  }
  return out;
}

function applyFieldDiff(
  target: Record<string, unknown>,
  diff: FieldDifference,
  maxDepth: number,
): Record<string, unknown> {
  const segments = parseJsonPointer(diff.path);
  if (segments.length === 0) return target;

  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (!seg || FORBIDDEN_DIFF_KEYS.has(seg)) {
      throw new Error('Invalid or forbidden path segment during merge.');
    }
    const existing = cursor[seg];
    if (!isPlainObject(existing)) {
      cursor[seg] = {};
    }
    cursor = cursor[seg] as Record<string, unknown>;
  }

  const leaf = segments[segments.length - 1];
  if (!leaf || FORBIDDEN_DIFF_KEYS.has(leaf)) {
    throw new Error('Invalid or forbidden leaf segment during merge.');
  }

  if (diff.changeKind === 'removed') {
    const filtered = Object.fromEntries(Object.entries(cursor).filter(([k]) => k !== leaf));
    if (segments.length === 1) {
      return filtered;
    }
    const parent = segments.slice(0, -2).reduce<Record<string, unknown>>((acc, seg) => {
      const next = acc[seg];
      return isPlainObject(next) ? next : acc;
    }, target);
    const parentKey = segments[segments.length - 2];
    if (parentKey && !FORBIDDEN_DIFF_KEYS.has(parentKey)) {
      parent[parentKey] = filtered;
    }
    return target;
  }
  cursor[leaf] = cloneJsonDeep(diff.afterValue, 0, maxDepth);
  return target;
}

/**
 * Pure structural three-way merge using Phase 17 `computeThreeWayDiff` (`RES-019`–`RES-021`).
 * Never mutates inputs, NEVER fabricates a missing base, and NEVER substitutes shallow spread.
 * Always marks `requiresValidation: true` — schema and domain checks remain authoritative.
 */
export function mergeThreeWay(
  base: Readonly<Record<string, unknown>> | null,
  local: Readonly<Record<string, unknown>>,
  remote: Readonly<Record<string, unknown>>,
  options: StructuralDiffOptions = {},
): ThreeWayMergeResult {
  if (base === null) {
    return {
      baseAvailable: false,
      proposedPayload: null,
      appliedLocalPaths: [],
      appliedRemotePaths: [],
      identicalChangePaths: [],
      unresolvedPaths: [],
      structuralConflicts: [],
      requiresValidation: true,
      fullyMerged: false,
    };
  }

  const maxDepth = options.maxDepth ?? DEFAULT_DIFF_OPTIONS.maxDepth;
  const diff = computeThreeWayDiff(base, local, remote, options);
  let working = cloneJsonDeep(base, 0, maxDepth) as Record<string, unknown>;

  const unresolvedSet = new Set(diff.conflictingPaths);
  const structuralSet = new Set(
    diff.overlaps
      .filter((o) => o.kind === 'structural_overlap')
      .flatMap((o) => [o.localPath, o.remotePath]),
  );

  const appliedLocalPaths: string[] = [];
  const appliedRemotePaths: string[] = [];

  for (const ld of diff.localDiffs) {
    if (unresolvedSet.has(ld.path)) continue;
    working = applyFieldDiff(working, ld, maxDepth);
    appliedLocalPaths.push(ld.path);
  }

  for (const rd of diff.remoteDiffs) {
    if (unresolvedSet.has(rd.path)) continue;
    if (diff.equivalentOverlapPaths.includes(rd.path)) continue;
    working = applyFieldDiff(working, rd, maxDepth);
    appliedRemotePaths.push(rd.path);
  }

  const unresolvedPaths = Array.from(unresolvedSet).sort();
  return {
    baseAvailable: true,
    proposedPayload: working,
    appliedLocalPaths: appliedLocalPaths.sort(),
    appliedRemotePaths: appliedRemotePaths.sort(),
    identicalChangePaths: [...diff.equivalentOverlapPaths],
    unresolvedPaths,
    structuralConflicts: Array.from(structuralSet).sort(),
    requiresValidation: true,
    fullyMerged: unresolvedPaths.length === 0,
  };
}
