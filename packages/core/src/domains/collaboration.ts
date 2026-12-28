import {
  G_COUNTER_V1,
  PN_COUNTER_V1,
  computeThreeWayDiff,
  mergeThreeWay,
  sha256HexUtf8,
} from '@synclab/algorithms';

export interface TaskRecord extends Record<string, unknown> {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly status: 'todo' | 'in_progress' | 'review' | 'done';
  readonly priority: 'low' | 'medium' | 'high' | 'critical';
  readonly assignee: string | null;
  readonly completed: boolean;
}

/**
 * Disjoint field-level task merge reusing `@synclab/algorithms`'s `mergeThreeWay`.
 */
export function mergeConcurrentTaskEdits(base: TaskRecord, local: TaskRecord, remote: TaskRecord) {
  return mergeThreeWay(base, local, remote);
}

export interface NoteRecord extends Record<string, unknown> {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
}

/**
 * Conservative note conflict check reusing `computeThreeWayDiff`.
 * Explicitly flags overlapping text edits without claiming collaborative sequence CRDT support.
 */
export function detectNoteBodyConflict(
  base: NoteRecord,
  local: NoteRecord,
  remote: NoteRecord,
): {
  readonly hasBodyConflict: boolean;
  readonly overlappingPaths: readonly string[];
  readonly note: string;
} {
  const diff = computeThreeWayDiff(base, local, remote);
  const overlappingPaths = diff.overlaps
    .filter((o) => o.kind === 'identical_path' || o.kind === 'structural_overlap')
    .map((o) => o.localPath);
  return {
    hasBodyConflict: overlappingPaths.includes('/body'),
    overlappingPaths,
    note: 'Uses conservative field-level conflict handling (not a collaborative text CRDT).',
  };
}

export interface SyntheticContactRecord {
  readonly id: string;
  readonly displayName: string;
  readonly email: string; // reserved synthetic domain (e.g. @example.invalid)
  readonly phone: string;
  readonly organization: string;
}

export interface DuplicateCandidateGroup {
  readonly matchHash: string;
  readonly matchField: 'email' | 'normalized_name_org';
  readonly contactIds: readonly string[];
  readonly autoMerged: false;
}

/**
 * Hash-based duplicate candidate detector for synthetic contacts (`DATA-021`).
 * Never automatically merges distinct contact identities based solely on matching names.
 */
export async function detectContactDuplicateCandidates(
  contacts: readonly SyntheticContactRecord[],
): Promise<readonly DuplicateCandidateGroup[]> {
  const byEmail = new Map<string, string[]>();
  const byNameOrg = new Map<string, string[]>();

  for (const c of contacts) {
    const emailKey = c.email.trim().toLowerCase();
    byEmail.set(emailKey, [...(byEmail.get(emailKey) ?? []), c.id]);
    const nameOrgKey = `${c.displayName.trim().toLowerCase()}|${c.organization.trim().toLowerCase()}`;
    byNameOrg.set(nameOrgKey, [...(byNameOrg.get(nameOrgKey) ?? []), c.id]);
  }

  const groups: DuplicateCandidateGroup[] = [];
  for (const [k, ids] of byEmail) {
    if (ids.length > 1) {
      groups.push({
        matchHash: (await sha256HexUtf8(k)).slice(0, 16),
        matchField: 'email',
        contactIds: ids,
        autoMerged: false,
      });
    }
  }
  for (const [k, ids] of byNameOrg) {
    if (ids.length > 1) {
      groups.push({
        matchHash: (await sha256HexUtf8(k)).slice(0, 16),
        matchField: 'normalized_name_org',
        contactIds: ids,
        autoMerged: false,
      });
    }
  }
  return groups;
}

/**
 * Reuses Phase 19's authoritative CRDT counters (`G_COUNTER_V1`, `PN_COUNTER_V1`).
 * Never implements a competing counter engine.
 */
export const DISTRIBUTED_COUNTER_ENGINES = {
  gCounter: G_COUNTER_V1,
  pnCounter: PN_COUNTER_V1,
} as const;
