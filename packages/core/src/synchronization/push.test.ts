import { describe, expect, it, vi } from 'vitest';
import {
  LocalMutationEngine,
  MemoryMutationStore,
  MemoryQueueStore,
  MemoryReconciliationStore,
  PersistentQueueEngine,
  PushSyncEngine,
  HttpSyncTransport,
  validatePushResponseForBatch,
  type PushTransportAdapter,
} from '../index.js';
import type { PushRequestV1 } from '@synclab/protocol';

const SCOPE = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: false,
} as const;
const COL_ID = '00000000-0000-4000-8000-0000000000d1';
const REC_ID = '00000000-0000-4000-8000-0000000000e1';
const OP_1 = '00000000-0000-4000-8000-0000000000f1';
const OP_2 = '00000000-0000-4000-8000-0000000000f2';
const EDITOR = { role: 'editor' as const, authState: 'cached' as const };

async function setupSeededSandbox() {
  const mutStore = new MemoryMutationStore(SCOPE, [
    {
      id: COL_ID,
      name: 'Inventory',
      slug: 'inventory',
      schemaDefinition: {},
      schemaVersion: 1,
      conflictStrategy: 'manual',
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt: '2026-12-28T00:00:00.000Z',
      archivedAt: null,
    },
  ]);
  const mutEngine = new LocalMutationEngine(mutStore);
  await mutEngine.execute(
    SCOPE,
    {
      type: 'create',
      operationId: OP_1,
      collectionId: COL_ID,
      recordId: REC_ID,
      payload: { qty: 100 },
      schemaVersion: 1,
    },
    { policy: EDITOR },
  );
  const queueStore = new MemoryQueueStore(SCOPE, mutStore.listOutbox());
  const queueEngine = new PersistentQueueEngine(queueStore);
  const recStore = new MemoryReconciliationStore(queueStore, mutStore);
  return { mutStore, mutEngine, queueStore, queueEngine, recStore };
}

describe('Bounded HTTP responses', () => {
  it('cancels oversized chunked responses and preserves split UTF-8 characters', async () => {
    const { readBoundedResponse } = await import('./http-transport.js');
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(5));
      },
      cancel,
    });
    expect(await readBoundedResponse(new Response(body), 4)).toBeNull();
    expect(cancel).toHaveBeenCalledOnce();
    const split = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array([0xc3]));
        c.enqueue(new Uint8Array([0xa9]));
        c.close();
      },
    });
    expect(await readBoundedResponse(new Response(split), 2)).toBe('\u00e9');
  });
});
describe('PushSyncEngine & HttpSyncTransport (Phase 11)', () => {
  it('reconciles applied acknowledgements and preserves newer local edits created while in flight', async () => {
    const { mutStore, mutEngine, queueStore, queueEngine, recStore } = await setupSeededSandbox();

    const transport: PushTransportAdapter = {
      push: async (req: PushRequestV1) => {
        // User makes local revision 2 WHILE revision 1 is in flight!
        await mutEngine.execute(
          SCOPE,
          {
            type: 'update',
            operationId: OP_2,
            collectionId: COL_ID,
            recordId: REC_ID,
            expectedLocalRevision: 1,
            payload: { qty: 80 },
            schemaVersion: 1,
          },
          { policy: EDITOR },
        );
        return {
          ok: true,
          httpStatus: 200,
          requestId: req.requestId,
          batchId: req.batchId,
          encodedRequestBytes: 128,
          durationMs: 4.2,
          response: {
            messageType: 'sync.push.response',
            protocolVersion: 1,
            requestId: req.requestId,
            batchId: req.batchId,
            results: [
              {
                operationId: OP_1 as PushRequestV1['operations'][number]['operationId'],
                status: 'applied',
                resultRevision: '1',
                receiptId: '00000000-0000-4000-8000-000000000901',
                changeLogSequence: '1',
              },
            ],
          },
        };
      },
    };

    const pushEngine = new PushSyncEngine({
      queueEngine,
      reconciliationStore: recStore,
      transport,
    });
    const summary = await pushEngine.executePush({ ownerId: 'w1', maxBatches: 1 });

    expect(summary.lifecycle).toBe('completed');
    expect(summary.appliedCount).toBe(1);
    expect(summary.newerLocalEditsPreservedCount).toBe(1);
    expect(queueStore.getOperation(OP_1)?.status).toBe('acknowledged');
    // Newer local revision 2 payload is strictly untouched!
    expect(mutStore.getRecord(REC_ID)?.localRevision).toBe(2);
    expect(mutStore.getRecord(REC_ID)?.payload['qty']).toBe(80);
  });

  it('marks lost response / timeout as outcome_unknown preserving operationId', async () => {
    const { queueStore, queueEngine, recStore } = await setupSeededSandbox();

    const transport: PushTransportAdapter = {
      push: async (req) => ({
        ok: false,
        httpStatus: null,
        requestId: req.requestId,
        batchId: req.batchId,
        encodedRequestBytes: 128,
        durationMs: 15000,
        error: {
          kind: 'timeout',
          category: 'outcome_unknown',
          code: 'REQUEST_TIMEOUT',
          message: 'Timed out after commit.',
        },
      }),
    };

    const pushEngine = new PushSyncEngine({
      queueEngine,
      reconciliationStore: recStore,
      transport,
    });
    const summary = await pushEngine.executePush({ ownerId: 'w1', maxBatches: 1 });

    expect(summary.lifecycle).toBe('failed');
    expect(summary.unknownCount).toBe(1);
    expect(queueStore.getOperation(OP_1)?.status).toBe('outcome_unknown');
    expect(queueStore.getOperation(OP_1)?.operationId).toBe(OP_1);
  });

  it('rejects mismatched batchId/unexpected opId in ack validation', async () => {
    const { queueStore } = await setupSeededSandbox();
    const op = queueStore.getOperation(OP_1);
    if (!op) throw new Error('expected op');
    const req: PushRequestV1 = {
      messageType: 'sync.push.request',
      protocolVersion: 1,
      requestId: 'req-12345678' as PushRequestV1['requestId'],
      batchId: '00000000-0000-4000-8000-000000000100' as PushRequestV1['batchId'],
      workspaceId: SCOPE.workspaceId as PushRequestV1['workspaceId'],
      projectId: SCOPE.projectId as PushRequestV1['projectId'],
      deviceId: SCOPE.deviceId as PushRequestV1['deviceId'],
      operations: [JSON.parse(op.canonicalEnvelope)],
    };
    const res = validatePushResponseForBatch(
      req,
      {
        messageType: 'sync.push.response',
        protocolVersion: 1,
        requestId: req.requestId,
        batchId: '00000000-0000-4000-8000-000000000999', // wrong batchId
        results: [{ operationId: OP_1, status: 'applied', resultRevision: '1' }],
      },
      new Map([[OP_1, op.fingerprint]]),
    );
    expect(res.valid).toBe(false);
  });

  it('enforces HTTPS in production and never leaks bearer tokens in HttpSyncTransport errors', async () => {
    expect(
      () =>
        new HttpSyncTransport({
          baseUrl: 'http://api.synclab.example',
          getAccessToken: async () => 'secret-token-xyz',
          requireHttps: true,
        }),
    ).toThrow(/HTTPS/);

    const transport = new HttpSyncTransport({
      baseUrl: 'http://localhost:4000',
      getAccessToken: async () => 'super-secret-token-value',
      requireHttps: true,
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('socket hang up')),
    });
    const { queueStore } = await setupSeededSandbox();
    const op = queueStore.getOperation(OP_1);
    if (!op) throw new Error('expected op');
    const result = await transport.push({
      messageType: 'sync.push.request',
      protocolVersion: 1,
      requestId: 'req-http-err-1' as PushRequestV1['requestId'],
      batchId: '00000000-0000-4000-8000-000000000100' as PushRequestV1['batchId'],
      workspaceId: SCOPE.workspaceId as PushRequestV1['workspaceId'],
      projectId: SCOPE.projectId as PushRequestV1['projectId'],
      deviceId: SCOPE.deviceId as PushRequestV1['deviceId'],
      operations: [JSON.parse(op.canonicalEnvelope)],
    });
    expect(result.ok).toBe(false);
    expect(result.error?.category).toBe('outcome_unknown');
    expect(JSON.stringify(result)).not.toContain('super-secret-token-value');
  });

  it('preserves validated receipt evidence if worker lost ownership (fencing token mismatch)', async () => {
    const { queueStore, queueEngine, recStore } = await setupSeededSandbox();
    const claim = queueEngine.claimNextBatch({ ownerId: 'worker-old', ttlMs: 1000 });
    expect(claim.status).toBe('claimed');
    if (claim.status !== 'claimed') return;

    // Simulate another owner taking over (token 2)
    queueStore.runAtomic((tx) => {
      tx.updateOperationDelivery(OP_1, {
        status: 'in_flight',
        claimOwner: 'worker-new',
        leaseId: 'lease-new',
        leaseExpiresAt: '2026-12-30T00:00:00.000Z',
        fencingToken: 99,
        dispatchAttemptCount: 2,
        nextEligibleAt: null,
        lastErrorCode: null,
        lastErrorCategory: null,
        lastTransitionAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
      });
    });

    const [outcome] = recStore.recordReceiptAndReconcile([
      {
        operationId: OP_1,
        expectedFingerprint: claim.operations[0]?.fingerprint ?? '',
        leaseOwnerId: 'worker-old',
        fencingToken: claim.lease.fencingToken,
        recordedAt: '2026-12-28T00:01:00.000Z',
        ack: {
          operationId: OP_1 as PushRequestV1['operations'][number]['operationId'],
          status: 'applied',
          resultRevision: '1',
          receiptId: '00000000-0000-4000-8000-000000000888',
        },
      },
    ]);

    expect(outcome?.applied).toBe(false);
    expect(outcome?.staleWorkerPreservedEvidence).toBe(true);
    // Queue ownership untouched!
    expect(queueStore.getOperation(OP_1)?.claimOwner).toBe('worker-new');
    // Receipt evidence preserved!
    expect(recStore.listReceipts()[0]?.receiptId).toBe('00000000-0000-4000-8000-000000000888');
  });
});
