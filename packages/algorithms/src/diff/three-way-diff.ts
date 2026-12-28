import { pathsOverlap } from './field-path.js';
import {
  computeStructuralDiff,
  deepStructuralEqual,
  type FieldDifference,
  type StructuralDiffOptions,
} from './structural-diff.js';

export interface PathOverlapDetail {
  readonly localPath: string;
  readonly remotePath: string;
  readonly kind: 'identical_path' | 'structural_overlap';
  readonly equivalentValues: boolean;
}

export interface ThreeWayDiffResult {
  readonly baseAvailable: boolean;
  readonly localDiffs: readonly FieldDifference[];
  readonly remoteDiffs: readonly FieldDifference[];
  readonly overlaps: readonly PathOverlapDetail[];
  readonly conflictingPaths: readonly string[];
  readonly equivalentOverlapPaths: readonly string[];
  readonly nonOverlappingLocalPaths: readonly string[];
  readonly nonOverlappingRemotePaths: readonly string[];
  readonly hasStructuralOverlap: boolean;
}

/**
 * Pure three-way structural difference analysis (`CON-009`, `CON-010`, `CON-018`).
 * Never mutates inputs and NEVER performs automatic merging.
 */
export function computeThreeWayDiff(
  base: Readonly<Record<string, unknown>> | null,
  local: Readonly<Record<string, unknown>>,
  remote: Readonly<Record<string, unknown>>,
  options: StructuralDiffOptions = {},
): ThreeWayDiffResult {
  if (base === null) {
    return {
      baseAvailable: false,
      localDiffs: [],
      remoteDiffs: [],
      overlaps: [],
      conflictingPaths: [],
      equivalentOverlapPaths: [],
      nonOverlappingLocalPaths: [],
      nonOverlappingRemotePaths: [],
      hasStructuralOverlap: false,
    };
  }

  const localDiffs = computeStructuralDiff(base, local, { ...options, includeUnchanged: false });
  const remoteDiffs = computeStructuralDiff(base, remote, { ...options, includeUnchanged: false });

  const overlaps: PathOverlapDetail[] = [];
  const conflictingSet = new Set<string>();
  const equivalentSet = new Set<string>();
  const overlappingLocal = new Set<string>();
  const overlappingRemote = new Set<string>();

  for (const ld of localDiffs) {
    for (const rd of remoteDiffs) {
      if (!pathsOverlap(ld.path, rd.path)) continue;
      overlappingLocal.add(ld.path);
      overlappingRemote.add(rd.path);

      const identicalPath = ld.path === rd.path;
      const equivalentValues =
        identicalPath &&
        ld.changeKind === rd.changeKind &&
        deepStructuralEqual(ld.afterValue, rd.afterValue, options.maxDepth);

      overlaps.push({
        localPath: ld.path,
        remotePath: rd.path,
        kind: identicalPath ? 'identical_path' : 'structural_overlap',
        equivalentValues,
      });

      if (equivalentValues) {
        equivalentSet.add(ld.path);
      } else {
        conflictingSet.add(ld.path);
        conflictingSet.add(rd.path);
      }
    }
  }

  const nonOverlappingLocalPaths = localDiffs
    .map((d) => d.path)
    .filter((p) => !overlappingLocal.has(p));
  const nonOverlappingRemotePaths = remoteDiffs
    .map((d) => d.path)
    .filter((p) => !overlappingRemote.has(p));

  return {
    baseAvailable: true,
    localDiffs,
    remoteDiffs,
    overlaps,
    conflictingPaths: Array.from(conflictingSet).sort(),
    equivalentOverlapPaths: Array.from(equivalentSet).sort(),
    nonOverlappingLocalPaths,
    nonOverlappingRemotePaths,
    hasStructuralOverlap: overlaps.some((o) => o.kind === 'structural_overlap'),
  };
}
