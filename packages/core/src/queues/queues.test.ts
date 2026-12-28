import { describe, expect, it } from 'vitest';
import type { MutationContext, OutboxEntry } from '../mutations/types.js';
import {
  MemoryQueueStore,
  PersistentQueueEngine,
  buildDeterministicBatch,
  canTransitionInbox,
  canTransitionOutbox,
  computeContiguousAppliedCursors,
  evaluateQueueCapacity,
  parseChangeSequence,
} from '../index.js';

const CTX: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: false,
};

function makeOutbox(index: number, overrides: Partial<OutboxEntry> = {}): OutboxEntry {
  const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  return {
    operationId: id,
    collectionId: '00000000-0000-4000-8000-0000000000d1',
    recordId: `00000000-0000-4000-8000-000000000e${String(index).padStart(2, '0')}`,
    operationType: 'create',
    protocolVersion: 1,
    canonicalEnvelope: JSON.stringify({ op: id, payload: { name: `item-${index}` } }),
    fingerprint: 'a'.repeat(64),
    localSequence: index,
    predecessorOperationId: null,
    status: 'pending',
    resultLocalRevision: 1,
    createdAt: '2026-12-28T00:00:00.000Z',
    ...overrides,
  };
}

function makeChangeEnvelope(seq: string, payload: Record<string, unknown> = { qty: 1 }) {
  return {
    workspaceId: CTX.workspaceId,
    projectId: CTX.projectId,
    streamId: 'stream-main',
    change: {
      sequence: seq,
      collectionId: '00000000-0000-4000-8000-0000000000d1',
      recordId: '00000000-0000-4000-8000-000000000f01',
      operationId: '00000000-0000-4000-8000-000000000f02',
      changeType: 'create' as const,
      recordRevision: seq,
      schemaVersion: 1,
      payload,
      committedAt: '2026-12-28T00:00:00.000Z',
    },
  };
}

describe('Queue state machines', () => {
  it('enforces valid outbox and inbox transitions strictly', () => {
    expect(canTransitionOutbox('pending', 'claimed')).toBe(true);
    expect(canTransitionOutbox('pending', 'acknowledged')).toBe(false);
    expect(canTransitionOutbox('acknowledged', 'pending')).toBe(false);
    expect(canTransitionOutbox('dead_letter', 'pending')).toBe(true);
    expect(canTransitionInbox('received', 'validated')).toBe(true);
    expect(canTransitionInbox('applied', 'received')).toBe(false);
  });
});

describe('Deterministic batch builder & capacity', () => {
  it('respects predecessor dependencies and UTF-8 byte limits', () => {
    const store = new MemoryQueueStore(CTX);
    const op1 = store.seedFromOutboxEntry(makeOutbox(1), 10);
    const op2 = store.seedFromOutboxEntry(
      makeOutbox(2, { predecessorOperationId: op1.operationId }),
      1, // higher priority than op1, must still follow op1!
    );
    const op3 = store.seedFromOutboxEntry(
      makeOutbox(3, { canonicalEnvelope: JSON.stringify({ text: '🚀'.repeat(60) }) }),
      5,
    );

    const batch = buildDeterministicBatch([op2, op3, op1], {
      maxOperations: 10,
      maxBytes: 220,
    });
    expect(batch.operations.map((o) => o.operationId)).toEqual([op1.operationId, op2.operationId]);
    expect(
      batch.skipped.some(
        (s) => s.operationId === op3.operationId && s.reason === 'batch_limit_bytes',
      ),
    ).toBe(true);
  });

  it('rejects new writes cleanly at critical capacity without dropping pending ops', () => {
    const ok = evaluateQueueCapacity(7, 100, 10, {
      maxPendingOperations: 10,
      maxPendingBytes: 1000,
      warnRatio: 0.8,
    });
    expect(ok.level).toBe('ok');
    expect(ok.canAccept).toBe(true);

    const warn = evaluateQueueCapacity(8, 100, 10, {
      maxPendingOperations: 10,
      maxPendingBytes: 1000,
      warnRatio: 0.8,
    });
    expect(warn.level).toBe('warning');
    expect(warn.canAccept).toBe(true);

    const full = evaluateQueueCapacity(10, 100, 10, {
      maxPendingOperations: 10,
      maxPendingBytes: 1000,
      warnRatio: 0.8,
    });
    expect(full.level).toBe('critical');
    expect(full.canAccept).toBe(false);
  });
});

describe('PersistentQueueEngine', () => {
  it('enforces fencing tokens, authoritative evidence, and stale claim recovery', () => {
    let now = new Date('2026-12-28T10:00:00.000Z');
    const store = new MemoryQueueStore(CTX, [makeOutbox(1), makeOutbox(2)]);
    const engine = new PersistentQueueEngine(store, { clock: () => now });

    const claim = engine.claimNextBatch({ ownerId: 'worker-a', ttlMs: 5000, maxOperations: 2 });
    expect(claim.status).toBe('claimed');
    if (claim.status !== 'claimed') return;

    const [first, second] = claim.operations;
    if (!first || !second) return;

    // Wrong owner / stale fencing token rejected
    const staleAttempt = engine.transitionOperation({
      operationId: first.operationId,
      toStatus: 'in_flight',
      actor: 'worker-b',
      leaseOwnerId: 'worker-b',
      fencingToken: claim.lease.fencingToken,
    });
    expect(staleAttempt.ok).toBe(false);

    const wrongToken = engine.transitionOperation({
      operationId: first.operationId,
      toStatus: 'in_flight',
      actor: 'worker-a',
      leaseOwnerId: 'worker-a',
      fencingToken: claim.lease.fencingToken - 1,
    });
    expect(wrongToken.ok).toBe(false);

    // Move only first op to in_flight; keep second op claimed
    const inFlight = engine.transitionOperation({
      operationId: first.operationId,
      toStatus: 'in_flight',
      actor: 'worker-a',
      leaseOwnerId: 'worker-a',
      fencingToken: claim.lease.fencingToken,
    });
    expect(inFlight.ok).toBe(true);

    // Cannot acknowledge without authoritative receipt evidence (QUE-014)
    const fakeAck = engine.transitionOperation({
      operationId: first.operationId,
      toStatus: 'acknowledged',
      actor: 'worker-a',
      leaseOwnerId: 'worker-a',
      fencingToken: claim.lease.fencingToken,
    });
    expect(fakeAck.ok).toBe(false);
    if (!fakeAck.ok) expect(fakeAck.error.code).toBe('AUTHORITATIVE_EVIDENCE_REQUIRED');

    // Expire lease: claimed -> pending, in_flight -> outcome_unknown
    now = new Date('2026-12-28T10:00:10.000Z');
    const recovered = engine.recoverStaleClaims();
    expect(recovered.recoveredToPending).toEqual([second.operationId]);
    expect(recovered.markedOutcomeUnknown).toEqual([first.operationId]);
    expect(store.getOperation(first.operationId)?.status).toBe('outcome_unknown');
    expect(store.getOperation(second.operationId)?.status).toBe('pending');
  });

  it('preserves immutable operationId when reprocessing dead letters', () => {
    const store = new MemoryQueueStore(CTX, [makeOutbox(1)]);
    const engine = new PersistentQueueEngine(store);
    const op = store.listOperations()[0];
    if (!op) throw new Error('expected op');

    expect(
      engine.transitionOperation({
        operationId: op.operationId,
        toStatus: 'dead_letter',
        actor: 'system',
        errorCode: 'MAX_ATTEMPTS',
        errorCategory: 'transport',
      }).ok,
    ).toBe(true);

    const reprocessed = engine.reprocessDeadLetter(op.operationId, 'operator');
    expect(reprocessed.ok).toBe(true);
    const after = store.getOperation(op.operationId);
    expect(after?.status).toBe('pending');
    expect(after?.operationId).toBe(op.operationId);
    expect(after?.fingerprint).toBe(op.fingerprint);
  });

  it('deduplicates inbox entries, quarantines incompatible duplicates, and compares BigInt sequences', async () => {
    expect(parseChangeSequence('9007199254740993')).toBe(9007199254740993n);
    const store = new MemoryQueueStore(CTX);
    const engine = new PersistentQueueEngine(store);

    const env1 = makeChangeEnvelope('1', { qty: 10 });
    const first = await engine.ingestInboxChange(env1);
    expect(first.status).toBe('received');

    // Exact duplicate -> deduplicated
    const dup = await engine.ingestInboxChange(env1);
    expect(dup.status).toBe('deduplicated');

    // Same stream/sequence with different payload -> quarantined
    const badDup = await engine.ingestInboxChange(makeChangeEnvelope('1', { qty: 999 }));
    expect(badDup.status).toBe('quarantined');

    // Valid contiguous cursors stop before gaps
    const env2 = makeChangeEnvelope('2', { qty: 20 });
    const env4 = makeChangeEnvelope('4', { qty: 40 });
    const r2 = await engine.ingestInboxChange(env2);
    const r4 = await engine.ingestInboxChange(env4);
    expect(r2.status).toBe('received');
    expect(r4.status).toBe('received');

    if (r2.status === 'received' && r4.status === 'received') {
      engine.transitionInboxEntry(r2.entry.id, 'validated');
      engine.transitionInboxEntry(r2.entry.id, 'ready');
      engine.transitionInboxEntry(r2.entry.id, 'applied');

      engine.transitionInboxEntry(r4.entry.id, 'validated');
      engine.transitionInboxEntry(r4.entry.id, 'ready');
      engine.transitionInboxEntry(r4.entry.id, 'applied');
    }

    const cursors = computeContiguousAppliedCursors(store.listInboxEntries());
    // Entry 1 is quarantined, so contiguous applied cursor does not skip past it!
    expect(cursors['stream-main']).toBeUndefined();
    expect(engine.checkConsistency().issues.some((i) => i.code === 'INBOX_QUARANTINED')).toBe(true);
  });
});
