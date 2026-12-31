import { describe, expect, it } from 'vitest';
import { LocalMutationEngine } from '../mutations/engine.js';
import { MemoryMutationStore } from '../mutations/memory-store.js';
import type { MutationContext } from '../mutations/types.js';
import { PersistentQueueEngine } from '../queues/engine.js';
import { MemoryQueueStore } from '../queues/memory-queue-store.js';
import {
  buildQueueSimulationExport,
  parseQueueSimulationImport,
  serializeQueueSimulationState,
  validateQueueSimulationCheckpoint,
} from './queue-checkpoint.js';
import { SIMULATION_STUDIO_REGISTRY, getSimulationStudio } from './registry.js';

const CTX: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: true,
};

describe('@synclab/core centralized simulation persistence', () => {
  it('registers studios with unique IDs and queue-studio integrated capabilities', () => {
    const ids = new Set(SIMULATION_STUDIO_REGISTRY.map((s) => s.studioId));
    expect(ids.size).toBe(SIMULATION_STUDIO_REGISTRY.length);
    const queue = getSimulationStudio('queue-studio');
    expect(queue?.integrationStatus).toBe('integrated');
    expect(queue?.supportedModes).toEqual(['temporary', 'local', 'cloud']);
    expect(queue?.checkpointCapable).toBe(true);
  });

  it('serializes, verifies SHA-256 checksum, detects tampering, and restores full queue state', async () => {
    const mutStore = new MemoryMutationStore(CTX, [
      {
        id: '00000000-0000-4000-8000-0000000000d1',
        name: 'Inventory',
        slug: 'inventory',
        schemaDefinition: {
          required: ['item', 'qty'],
          properties: {
            item: { type: 'string', minLength: 1, maxLength: 60 },
            qty: { type: 'integer', minimum: 0 },
          },
        },
        schemaVersion: 1,
        conflictStrategy: 'manual',
        createdAt: '2026-12-28T12:00:00.000Z',
        updatedAt: '2026-12-28T12:00:00.000Z',
        archivedAt: null,
      },
    ]);
    const mutEngine = new LocalMutationEngine(mutStore);
    const qStore = new MemoryQueueStore(CTX);
    const clockIso = '2026-12-28T12:00:15.000Z';
    const qEngine = new PersistentQueueEngine(qStore, { clock: () => new Date(clockIso) });

    const opId = '00000000-0000-4000-8000-000000000f10';
    const recId = '00000000-0000-4000-8000-000000000e10';
    const res = await mutEngine.execute(
      CTX,
      {
        type: 'create',
        operationId: opId,
        collectionId: '00000000-0000-4000-8000-0000000000d1',
        recordId: recId,
        payload: { item: 'Sensor', qty: 4 },
        schemaVersion: 1,
      },
      { policy: { role: 'editor', authState: 'guest-local' } },
    );
    expect(res.status).toBe('committed');
    const outbox = mutStore.getOutboxEntry(opId);
    if (!outbox) throw new Error('Expected outbox entry');
    qStore.seedFromOutboxEntry(outbox, 10);
    qEngine.claimNextBatch({ ownerId: 'sim-w1', ttlMs: 10_000, maxOperations: 5 });

    const cp = await serializeQueueSimulationState({
      qStore,
      clockIso,
      scenarioId: 'basic-lifecycle',
      scenarioStepIdx: 2,
      lastRecordId: recId,
      lastRecordRev: 1,
      seqCounter: 2,
    });

    // Reject tampered payload via SHA-256 checksum
    const tampered = await validateQueueSimulationCheckpoint({
      stateSchemaVersion: cp.stateSchemaVersion,
      checksum: cp.checksum,
      statePayload: { ...cp.payload, fencingCounter: 999 },
    });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.code).toBe('CHECKSUM_MISMATCH');

    // Valid export -> import strips foreign context and restores losslessly
    const exported = await buildQueueSimulationExport({
      name: 'My Lease Test',
      description: 'Checks fencing restore',
      checkpoint: cp,
    });
    const imported = await parseQueueSimulationImport(
      JSON.stringify({ ...exported, workspaceId: 'evil-foreign-ws' }),
    );
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.envelope).not.toHaveProperty('workspaceId');

    const restoredStore = new MemoryQueueStore(CTX);
    restoredStore.restoreSnapshot(imported.envelope.statePayload);
    expect(restoredStore.listOperations()).toHaveLength(1);
    expect(restoredStore.listOperations()[0]?.operationId).toBe(opId);
    expect(restoredStore.listLeases()).toHaveLength(1);
    expect(restoredStore.listLeases()[0]?.fencingToken).toBe(1);
    expect(restoredStore.listEvents(10)).toHaveLength(1);
  });
});
