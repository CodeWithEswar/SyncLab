import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildMerkleTree,
  canonicalizeStateValue,
  classifyRecordStateKind,
  compareCausalContexts,
  compareMerkleTrees,
  computeCollectionFingerprint,
  computeProjectFingerprint,
  computeRecordFingerprint,
  createVectorClock,
  groupEquivalentManifests,
  reconcileRecordSets,
  type RecordFingerprint,
} from '../index.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';

async function makeFp(
  recordId: string,
  payload: unknown,
  overrides: Partial<{
    collectionId: string;
    deletedAt: string | null;
    recordIncarnation: string;
    exists: boolean;
  }> = {},
): Promise<RecordFingerprint> {
  const deletedAt = overrides.deletedAt ?? null;
  const stateKind = classifyRecordStateKind({
    exists: overrides.exists ?? true,
    deletedAt,
    payload,
  });
  return computeRecordFingerprint('authoritative-replica-state', {
    workspaceId: WS,
    projectId: PROJ,
    collectionId: overrides.collectionId ?? 'tasks',
    recordId,
    recordIncarnation: overrides.recordIncarnation ?? 'inc-1',
    schemaVersion: 1,
    stateKind,
    revision: '1',
    deletedAt,
    payload,
  });
}

describe('Phase 20: canonical hashing, Merkle trees & consistency algorithms', () => {
  it('distinguishes missing, empty, null, tombstone, and active records (CONS-016)', async () => {
    const missing = await makeFp('r1', null, { exists: false });
    const nulled = await makeFp('r1', null);
    const empty = await makeFp('r1', {});
    const tomb = await makeFp('r1', null, { deletedAt: '2026-12-28T00:00:00Z' });
    const active = await makeFp('r1', { ok: true });

    const digests = new Set([
      missing.digest,
      nulled.digest,
      empty.digest,
      tomb.digest,
      active.digest,
    ]);
    expect(digests.size).toBe(5);
  });

  it('rejects prototype keys and non-finite numbers during canonicalization', () => {
    const evil = JSON.parse('{"__proto__":{"polluted":true}}') as unknown;
    expect(() => canonicalizeStateValue(evil)).toThrow(/Forbidden prototype key/);
    expect(() => canonicalizeStateValue({ x: Number.NaN })).toThrow(/Non-finite/);
    expect(() => canonicalizeStateValue({ x: Number.POSITIVE_INFINITY })).toThrow(/Non-finite/);
  });

  it('produces order-independent collection and project fingerprints (PBT)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 12 }),
        async (ids) => {
          const fps = await Promise.all(ids.map((id, i) => makeFp(id, { n: i })));
          const reversed = [...fps].reverse();
          const c1 = await computeCollectionFingerprint({
            workspaceId: WS,
            projectId: PROJ,
            collectionId: 'tasks',
            schemaVersion: 1,
            comparisonMode: 'authoritative-replica-state',
            records: fps,
          });
          const c2 = await computeCollectionFingerprint({
            workspaceId: WS,
            projectId: PROJ,
            collectionId: 'tasks',
            schemaVersion: 1,
            comparisonMode: 'authoritative-replica-state',
            records: reversed,
          });
          expect(c1.digest).toBe(c2.digest);

          const p1 = await computeProjectFingerprint({
            workspaceId: WS,
            projectId: PROJ,
            comparisonMode: 'authoritative-replica-state',
            comparisonBoundary: '10',
            collections: [c1],
          });
          const p2 = await computeProjectFingerprint({
            workspaceId: WS,
            projectId: PROJ,
            comparisonMode: 'authoritative-replica-state',
            comparisonBoundary: '10',
            collections: [c2],
          });
          expect(p1.digest).toBe(p2.digest);
        },
      ),
      { seed: 20261228, numRuns: 25 },
    );
  });

  it('builds deterministic Merkle trees, skips matching branches, and detects exact divergent leaves', async () => {
    const base = await Promise.all(
      Array.from({ length: 40 }, (_, i) => makeFp(`rec-${String(i).padStart(3, '0')}`, { v: i })),
    );
    const modified = [...base];
    modified[7] = await makeFp('rec-007', { v: 999 });
    modified.push(await makeFp('rec-999', { v: 1 }));

    const tA = await buildMerkleTree({
      workspaceId: WS,
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '50',
      records: base,
    });
    const tA2 = await buildMerkleTree({
      workspaceId: WS,
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '50',
      records: [...base].reverse(),
    });
    expect(tA.manifest.rootDigest).toBe(tA2.manifest.rootDigest);

    const tB = await buildMerkleTree({
      workspaceId: WS,
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '51',
      records: modified,
    });

    const cmp = compareMerkleTrees(tA, tB);
    expect(cmp.status).toBe('divergent');
    expect(cmp.excludedBranches).toBeGreaterThan(0);
    expect(cmp.differences.map((d) => `${d.recordId}:${d.kind}`).sort()).toEqual([
      'rec-007:digest_mismatch',
      'rec-999:missing_left',
    ]);
  });

  it('rejects duplicate IDs, incompatible tenants, cancellation, and budget exhaustion', async () => {
    const r = await makeFp('dup-1', { v: 1 });
    await expect(
      buildMerkleTree({
        workspaceId: WS,
        projectId: PROJ,
        comparisonMode: 'authoritative-replica-state',
        comparisonBoundary: '1',
        records: [r, r],
      }),
    ).rejects.toThrow(/Duplicate record identity/);

    const t1 = await buildMerkleTree({
      workspaceId: WS,
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '1',
      records: [r],
    });
    const tOtherTenant = await buildMerkleTree({
      workspaceId: '00000000-0000-4000-8000-000000000099',
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '1',
      records: [r],
    });
    expect(compareMerkleTrees(t1, tOtherTenant).status).toBe('incompatible');

    const ctrl = new AbortController();
    ctrl.abort();
    expect(compareMerkleTrees(t1, tOtherTenant, { signal: ctrl.signal }).status).toBe(
      'incompatible',
    );
    const t2 = await buildMerkleTree({
      workspaceId: WS,
      projectId: PROJ,
      comparisonMode: 'authoritative-replica-state',
      comparisonBoundary: '1',
      records: [await makeFp('dup-1', { v: 2 })],
    });
    expect(compareMerkleTrees(t1, t2, { signal: ctrl.signal }).status).toBe('cancelled');
    expect(compareMerkleTrees(t1, t2, { maxVisitedNodes: 1 }).status).toBe('budget_exceeded');
  });

  it('reconciles sets without inferring deletion and compares causal vectors safely', async () => {
    const a = await makeFp('r1', { v: 1 });
    const b = await makeFp('r2', { v: 2 });
    const c = await makeFp('r3', null, { deletedAt: '2026-12-28T00:00:00Z' });
    const cActive = await makeFp('r3', { v: 3 });

    const sum = reconcileRecordSets([a, cActive], [a, b, c]);
    expect(sum.matchingCount).toBe(1);
    expect(sum.missingLeftCount).toBe(1);
    expect(sum.tombstoneMismatchCount).toBe(1);

    const unknown = compareCausalContexts({
      leftDomainId: 'dom-1',
      rightDomainId: 'dom-1',
      leftVector: null,
      rightVector: null,
    });
    expect(unknown.relation).toBe('unknown');

    const concurrent = compareCausalContexts({
      leftDomainId: 'dom-1',
      rightDomainId: 'dom-1',
      leftVector: createVectorClock({ A: 2n, B: 1n }),
      rightVector: createVectorClock({ A: 1n, B: 2n }),
    });
    expect(concurrent.relation).toBe('concurrent');

    const groups = groupEquivalentManifests([
      {
        replicaId: 'r1',
        workspaceId: WS,
        projectId: PROJ,
        comparisonMode: 'authoritative-replica-state',
        schemaVersion: 1,
        stateFormatVersion: 1,
        hashFormatVersion: 1,
        treeFormatVersion: 1,
        rootFingerprint: a.digest,
      },
      {
        replicaId: 'r2',
        workspaceId: WS,
        projectId: PROJ,
        comparisonMode: 'authoritative-replica-state',
        schemaVersion: 1,
        stateFormatVersion: 1,
        hashFormatVersion: 1,
        treeFormatVersion: 1,
        rootFingerprint: a.digest,
      },
    ]);
    expect(groups.length).toBe(1);
    expect(groups[0]?.replicaIds).toEqual(['r1', 'r2']);
  });
});
