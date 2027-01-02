import { z } from 'zod';
import {
  OUTBOX_STATUSES,
  buildSimulationNamespace,
  computeStateChecksum,
  type SimulationScopeKey,
  type ManagedDeviceRecord,
} from '@synclab/core';
import {
  loadLocalSimulation,
  saveLocalSimulation,
} from '../../lib/simulation/localSimulationStore';
import type { createLab, createLedger } from './lab';

type Lab = ReturnType<typeof createLab>;
interface Data {
  ledger: ReturnType<typeof createLedger>;
  labs: Map<string, Lab>;
  devices: readonly ManagedDeviceRecord[];
}
const str = z.string(),
  num = z.number().int().nonnegative(),
  date = str.datetime(),
  uuid = str.uuid(),
  seq = str.regex(/^\d{1,16}$/);
const status = z.enum(OUTBOX_STATUSES);
const operation = z.object({
  operationId: uuid,
  collectionId: uuid,
  recordId: uuid,
  operationType: z.literal('create'),
  protocolVersion: z.literal(1),
  canonicalEnvelope: str.max(65536),
  fingerprint: str.min(1),
  localSequence: num,
  predecessorOperationId: z.null(),
  resultLocalRevision: z.literal(1),
  createdAt: date,
  status,
  priority: z.number().int(),
  claimOwner: str.nullable(),
  leaseId: str.nullable(),
  leaseExpiresAt: date.nullable(),
  fencingToken: num,
  dispatchAttemptCount: num,
  nextEligibleAt: date.nullable(),
  lastErrorCode: str.nullable(),
  lastErrorCategory: z
    .enum([
      'validation',
      'authorization',
      'transport',
      'conflict',
      'storage',
      'unknown',
      'operator',
    ])
    .nullable(),
  lastTransitionAt: date,
  updatedAt: date,
});
const evidence = z.object({
  operationId: uuid,
  fingerprint: str,
  receiptId: str.nullable(),
  outcome: z.enum([
    'applied',
    'duplicate',
    'conflict',
    'rejected',
    'retryable',
    'dependency_blocked',
    'unknown',
  ]),
  resultRevision: str.nullable(),
  changeLogSequence: str.nullable(),
  recordedAt: date,
  appliedToQueue: z.boolean(),
});
const record = z.object({
  id: uuid,
  collectionId: uuid,
  payload: z.object({ product: str.max(60), qty: num }),
  localRevision: z.literal(1),
  serverRevision: num,
  schemaVersion: z.literal(1),
  createdAt: date,
  updatedAt: date,
  deletedAt: z.null(),
  lastOperationId: uuid,
});
const receipt = z.object({
  record,
  receiptId: uuid,
  operationId: uuid,
  fingerprint: str,
  resultRevision: seq,
  changeLogSequence: seq,
  committedAt: date,
  recordId: uuid,
  opType: z.literal('create'),
});
const state = z.object({
  namespace: str,
  log: receipt.array(),
  devices: z.array(
    z.object({
      id: uuid,
      incarnation: uuid,
      replica: str,
      generation: num.positive(),
      cursor: seq,
      lastSync: z.union([date, z.literal('')]),
      records: record.array(),
      receipts: evidence.array(),
      queue: z.object({
        operations: operation.array().max(10000),
        fencingCounter: num,
        inbox: z.never().array(),
        leases: z.array(
          z.object({
            leaseId: str,
            ownerId: str,
            fencingToken: num,
            operationIds: uuid.array(),
            acquiredAt: date,
            expiresAt: date,
            releasedAt: date.nullable(),
            status: z.enum(['active', 'released', 'expired', 'recovered']),
          }),
        ),
        events: z.array(
          z.object({
            id: str,
            operationId: str,
            fromStatus: status.nullable(),
            toStatus: status,
            actor: str,
            fencingToken: num.nullable(),
            reason: str.nullable(),
            createdAt: date,
          }),
        ),
      }),
    }),
  ),
});
export function simulationStore(scope: SimulationScopeKey) {
  const namespace = buildSimulationNamespace(scope);
  const available = typeof indexedDB !== 'undefined';
  let revision = 0;
  let saving = Promise.resolve();
  const store = {
    available,
    error: '',
    async restore(data: Data) {
      if (!available) return;
      const loaded = await loadLocalSimulation<unknown>(namespace);
      if (!loaded) return;
      const cp = loaded.checkpoint;
      if (
        !cp ||
        cp.stateSchemaVersion !== 1 ||
        (await computeStateChecksum(cp.statePayload)) !== cp.checksum
      )
        throw new Error('Unreadable device checkpoint. Local state was preserved.');
      const parsed = state.parse(cp.statePayload);
      if (parsed.namespace !== namespace) throw new Error('Checkpoint scope mismatch.');
      revision = loaded.session.revision;
      for (const entry of parsed.log) {
        if (Number(entry.changeLogSequence) !== data.ledger.changeSeq + 1)
          throw new Error('Invalid simulation cursor.');
        data.ledger.changeSeq++;
        data.ledger.changeLog.push(entry);
        data.ledger.receipts.set(entry.operationId, entry);
        data.ledger.revisions.set(entry.recordId, Number(entry.resultRevision));
      }
      for (const saved of parsed.devices) {
        const lab = data.labs.get(saved.id);
        const device = data.devices.find((d) => d.identity.deviceId === saved.id);
        if (
          !lab ||
          !device ||
          saved.incarnation !== device.identity.incarnationId ||
          saved.replica !== device.identity.replicaId ||
          Number(saved.cursor) > data.ledger.changeSeq
        )
          throw new Error('Saved device identity changed. Local simulation preserved.');
        lab.mutStore.runAtomic((tx) => {
          for (const local of saved.records) {
            if (local.collectionId !== lab.collectionId || tx.getRecord(local.id))
              throw new Error('Invalid lab collection or record.');
            tx.upsertRecord(local);
            tx.insertVersion({
              id: local.id + ':v1',
              recordId: local.id,
              localRevision: 1,
              payloadSnapshot: local.payload,
              schemaVersion: 1,
              changeType: 'insert',
              createdAt: local.createdAt,
            });
          }
          for (const op of [...saved.queue.operations].sort(
            (a, b) => a.localSequence - b.localSequence,
          )) {
            if (
              op.collectionId !== lab.collectionId ||
              op.localSequence !== tx.nextLocalSequence() ||
              tx.getOutboxEntry(op.operationId) ||
              tx.getRecord(op.recordId)?.lastOperationId !== op.operationId
            )
              throw new Error('Invalid simulation operation.');
            tx.insertOutbox({ ...op, status: 'pending' });
          }
        });
        lab.qStore.restoreSnapshot(saved.queue);
        lab.recStore.restoreReceipts(saved.receipts);
        lab.pullCursor = saved.cursor;
        lab.lastSync = saved.lastSync;
        lab.generation = saved.generation;
      }
    },
    save(data: Data) {
      if (!available) return Promise.resolve();
      const write = async () => {
        const payload = state.parse({
          namespace,
          log: data.ledger.changeLog,
          devices: data.devices.map((d) => {
            const lab = data.labs.get(d.identity.deviceId);
            return {
              id: d.identity.deviceId,
              incarnation: d.identity.incarnationId,
              replica: d.identity.replicaId,
              generation: d.executionGeneration,
              cursor: lab?.pullCursor,
              lastSync: lab?.lastSync,
              records: lab?.mutStore.listRecords(lab.collectionId),
              receipts: lab?.recStore.listReceipts(),
              queue: lab?.qStore.exportSnapshot(),
            };
          }),
        });
        const result = await saveLocalSimulation({
          scope,
          existingSessionId: namespace,
          expectedRevision: revision,
          replaceCheckpoint: true,
          name: 'Virtual device inventory',
          description: null,
          scenarioId: null,
          engineVersion: '1.0.0',
          stateSchemaVersion: 1,
          status: 'paused',
          simulationClockIso: new Date().toISOString(),
          checksum: await computeStateChecksum(payload),
          statePayload: payload,
          actorId: scope.accountId,
        });
        revision = result.session.revision;
        store.error = '';
      };
      const task = saving.then(write);
      saving = task.catch(() => {
        store.error =
          'Checkpoint failed. Changes are only in this tab. Check browser storage or another open session.';
      });
      return task;
    },
  };
  return store;
}
