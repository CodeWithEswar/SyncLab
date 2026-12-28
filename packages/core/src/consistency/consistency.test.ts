import { describe, expect, it } from 'vitest';
import {
  HASH_FORMAT_VERSION,
  MERKLE_TREE_FORMAT_VERSION,
  STATE_FORMAT_VERSION,
  buildMerkleTree,
  classifyRecordStateKind,
  computeRecordFingerprint,
  type ComparisonMode,
} from '@synclab/algorithms';
import {
  ConsistencyEngine,
  buildReconciliationPlan,
  evaluateQuiescence,
  type QuiescenceEvidence,
  type ReplicaSnapshotInput,
} from '../index.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';

async function buildReplica(
  replicaId: string,
  items: readonly { id: string; payload: unknown; deletedAt?: string | null }[],
  opts: {
    checkpoint?: string;
    schemaVersion?: number;
    mode?: ComparisonMode;
    generation?: number;
    quiescence?: QuiescenceEvidence;
  } = {},
): Promise<ReplicaSnapshotInput> {
  const mode = opts.mode ?? 'authoritative-replica-state';
  const checkpoint = opts.checkpoint ?? '10';
  const fps = await Promise.all(
    items.map((item) =>
      computeRecordFingerprint(mode, {
        workspaceId: WS,
        projectId: PROJ,
        collectionId: 'inventory',
        recordId: item.id,
        recordIncarnation: 'inc-1',
        schemaVersion: opts.schemaVersion ?? 1,
        stateKind: classifyRecordStateKind({
          exists: true,
          deletedAt: item.deletedAt ?? null,
          payload: item.payload,
        }),
        revision: '1',
        deletedAt: item.deletedAt ?? null,
        payload: item.payload,
      }),
    ),
  );

  const tree = await buildMerkleTree({
    workspaceId: WS,
    projectId: PROJ,
    comparisonMode: mode,
    comparisonBoundary: checkpoint,
    records: fps,
  });

  return {
    manifest: {
      manifestId: `m-${replicaId}`,
      workspaceId: WS,
      projectId: PROJ,
      replicaId,
      comparisonMode: mode,
      schemaVersion: opts.schemaVersion ?? 1,
      stateFormatVersion: STATE_FORMAT_VERSION,
      hashFormatVersion: HASH_FORMAT_VERSION,
      treeFormatVersion: MERKLE_TREE_FORMAT_VERSION,
      capturedCheckpoint: checkpoint,
      capturedGeneration: opts.generation ?? 1,
      recordCount: tree.manifest.recordCount,
      tombstoneCount: tree.manifest.tombstoneCount,
      rootFingerprint: tree.manifest.rootDigest,
      capturedAt: '2026-12-28T00:00:00.000Z',
      merkleManifest: tree.manifest,
    },
    tree,
    checkpointSequenceNumeric: BigInt(checkpoint),
    ...(opts.quiescence ? { quiescenceEvidence: opts.quiescence } : {}),
  };
}

const QUIESCENT: QuiescenceEvidence = {
  pendingOutgoingCount: 0,
  inFlightCount: 0,
  outcomeUnknownCount: 0,
  retryWaitingCount: 0,
  dependencyBlockedCount: 0,
  unresolvedConflictCount: 0,
  stagedInboxCount: 0,
  activeLocalMutation: false,
  networkAvailable: true,
  authenticated: true,
};

describe('Phase 20: ConsistencyEngine, quiescence, invariants & reconciliation planner', () => {
  const engine = new ConsistencyEngine();

  it('reports equivalent state when roots match, quiescent, and invariants pass', async () => {
    const data = [{ id: 'i-1', payload: { quantity: 100 } }];
    const local = await buildReplica('r-local', data, { quiescence: QUIESCENT });
    const server = await buildReplica('r-server', data, { quiescence: QUIESCENT });

    const res = engine.verifyPair({
      verificationId: 'v-eq',
      local,
      authoritative: server,
      invariantContext: {
        expectedWorkspaceId: WS,
        expectedProjectId: PROJ,
        knownCollectionIds: new Set(['inventory']),
        records: [
          {
            recordId: 'i-1',
            workspaceId: WS,
            projectId: PROJ,
            collectionId: 'inventory',
            revision: 1n,
            deletedAt: null,
            payload: { quantity: 100 },
          },
        ],
        checkpointSequence: 10n,
        durableAppliedSequence: 10n,
        collectionDomainHints: { inventory: 'inventory' },
      },
    });
    expect(res.status).toBe('equivalent');
    expect(res.guarantees.replicatedStateEquivalent).toBe(true);
    expect(res.guarantees.syncCompleteAtBoundary).toBe(true);
    expect(res.guarantees.domainInvariantsSatisfied).toBe(true);
  });

  it('distinguishes expected replication lag and pending offline work from corruption', async () => {
    const server = await buildReplica(
      'server',
      [
        { id: 'i-1', payload: { quantity: 10 } },
        { id: 'i-2', payload: { quantity: 20 } },
      ],
      { checkpoint: '20', quiescence: QUIESCENT },
    );
    const laggy = await buildReplica('laggy', [{ id: 'i-1', payload: { quantity: 10 } }], {
      checkpoint: '15',
      quiescence: QUIESCENT,
    });

    const lagRes = engine.verifyPair({
      verificationId: 'v-lag',
      local: laggy,
      authoritative: server,
    });
    expect(lagRes.status).toBe('expected_lag');
    expect(lagRes.findings[0]?.classification).toBe('expected_replication_lag');

    const plan = buildReconciliationPlan({
      planId: 'p-1',
      workspaceId: WS,
      projectId: PROJ,
      verificationId: lagRes.verificationId,
      findings: lagRes.findings,
    });
    expect(plan.requiresManualReview).toBe(false);
    expect(plan.actions[0]?.kind).toBe('resume_incremental_pull');

    const offline = await buildReplica('offline', [{ id: 'i-1', payload: { quantity: 99 } }], {
      checkpoint: '20',
      quiescence: { ...QUIESCENT, pendingOutgoingCount: 1, networkAvailable: false },
    });
    const pendRes = engine.verifyPair({
      verificationId: 'v-pend',
      local: offline,
      authoritative: server,
    });
    expect(pendRes.status).toBe('pending_local_changes');
    expect(pendRes.quiescence.status).toBe('waiting_for_network');
  });

  it('flags domain invariant violations even when both replicas have identical hashes (CONS-033)', async () => {
    const badData = [{ id: 'i-1', payload: { quantity: -5 } }];
    const local = await buildReplica('l', badData, { quiescence: QUIESCENT });
    const server = await buildReplica('s', badData, { quiescence: QUIESCENT });
    const res = engine.verifyPair({
      verificationId: 'v-inv',
      local,
      authoritative: server,
      invariantContext: {
        expectedWorkspaceId: WS,
        expectedProjectId: PROJ,
        knownCollectionIds: new Set(['inventory']),
        records: [
          {
            recordId: 'i-1',
            workspaceId: WS,
            projectId: PROJ,
            collectionId: 'inventory',
            revision: 1n,
            deletedAt: null,
            payload: { quantity: -5 },
          },
        ],
        checkpointSequence: 10n,
        durableAppliedSequence: 10n,
        collectionDomainHints: { inventory: 'inventory' },
      },
    });
    expect(res.status).toBe('integrity_violation');
    expect(res.guarantees.replicatedStateEquivalent).toBe(true);
    expect(res.guarantees.domainInvariantsSatisfied).toBe(false);
  });

  it('rejects incompatible schemas, marks stale generations, and classifies quiescence honestly', async () => {
    const local = await buildReplica('l', [], {
      schemaVersion: 1,
      generation: 1,
      quiescence: QUIESCENT,
    });
    const server = await buildReplica('s', [], {
      schemaVersion: 2,
      generation: 2,
      quiescence: QUIESCENT,
    });
    expect(
      engine.verifyPair({ verificationId: 'v-inc', local, authoritative: server }).status,
    ).toBe('incompatible');

    const same = await buildReplica('s2', [], {
      schemaVersion: 1,
      generation: 1,
      quiescence: QUIESCENT,
    });
    expect(
      engine.verifyPair({
        verificationId: 'v-stale',
        local,
        authoritative: same,
        activeGeneration: 5,
      }).status,
    ).toBe('stale');

    expect(evaluateQuiescence(undefined).status).toBe('unknown');
    expect(evaluateQuiescence({ ...QUIESCENT, unresolvedConflictCount: 2 }).status).toBe(
      'waiting_for_conflict_resolution',
    );
  });
});
