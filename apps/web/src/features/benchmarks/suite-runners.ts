import {
  PN_COUNTER_V1,
  buildMerkleTree,
  compareMerkleTrees,
  computeRecordFingerprint,
  createSeededRng,
  estimateHistogramPercentile,
} from '@synclab/algorithms';
import {
  LocalMutationEngine,
  MemoryMutationStore,
  MemoryQueueStore,
  PersistentQueueEngine,
  generateSeededWorkload,
  simulateBoundedOpenLoop,
  type BenchmarkDefinitionV1,
  type MutationContext,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';

export interface SuiteExecutionResult {
  readonly runId: string;
  readonly suiteId: string;
  readonly suiteRevision: number;
  readonly mode: BenchmarkDefinitionV1['mode'];
  readonly runnerLabel: string;
  readonly provenanceNote: string;
  readonly operationsProcessed: number;
  readonly devicesSimulated: number;
  readonly seed: number;
  readonly durationMs: number;
  readonly opsPerSec: number | null;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
  readonly correctnessPassed: boolean;
  readonly verificationSummary: string;
  readonly metrics: readonly { readonly label: string; readonly value: string }[];
  readonly executedAt: string;
}

const SUITE_COL_ID = '00000000-0000-4000-8000-0000000000b1';
const BENCH_WS = '00000000-0000-4000-8000-0000000000f1';
const BENCH_PROJ = '00000000-0000-4000-8000-0000000000f2';

function makeContext(deviceSuffix: string): MutationContext {
  return {
    accountId: '00000000-0000-4000-8000-0000000000f0',
    workspaceId: BENCH_WS,
    projectId: BENCH_PROJ,
    deviceId: `00000000-0000-4000-8000-${deviceSuffix.padStart(12, '0')}`,
    isGuest: true,
  };
}

function makeBenchCollection() {
  return [
    {
      id: SUITE_COL_ID,
      name: 'BenchItems',
      slug: 'bench_items',
      schemaDefinition: {
        required: ['label', 'seq'],
        properties: {
          label: { type: 'string', minLength: 1, maxLength: 64 },
          seq: { type: 'integer', minimum: 0 },
        },
      },
      schemaVersion: 1,
      conflictStrategy: 'manual' as const,
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z',
      archivedAt: null,
    },
  ];
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export async function runStandardMutationSuite(
  def: BenchmarkDefinitionV1,
): Promise<SuiteExecutionResult> {
  const ctx = makeContext('101');
  const store = new MemoryMutationStore(ctx, makeBenchCollection());
  const engine = new LocalMutationEngine(store);
  const policy = { role: 'owner' as const, authState: 'guest-local' as const };
  const ops = def.workload.operationCount;
  const distinctTarget = Math.min(ops, def.workload.keySpaceSize);

  const t0 = now();
  let created = 0;
  let updated = 0;
  const createdIds: string[] = [];

  for (let i = 0; i < ops; i += 1) {
    if (i < distinctTarget) {
      const recId = generateOperationId();
      const opId = generateOperationId();
      const res = await engine.execute(
        ctx,
        {
          type: 'create',
          operationId: opId,
          recordId: recId,
          collectionId: SUITE_COL_ID,
          payload: { label: `item-${i}`, seq: i },
          schemaVersion: 1,
        },
        { policy },
      );
      if (res.status !== 'committed') {
        throw new Error(`Create op ${i} failed: ${res.status}`);
      }
      createdIds.push(recId);
      created += 1;
    } else {
      const targetId = createdIds[i % createdIds.length];
      if (!targetId) continue;
      const existing = store.getRecord(targetId);
      const res = await engine.execute(
        ctx,
        {
          type: 'update',
          operationId: generateOperationId(),
          recordId: targetId,
          collectionId: SUITE_COL_ID,
          expectedLocalRevision: existing?.localRevision ?? 1,
          payload: { label: `item-${i % createdIds.length}`, seq: i },
          schemaVersion: 1,
        },
        { policy },
      );
      if (res.status !== 'committed') {
        throw new Error(`Update op ${i} failed: ${res.status}`);
      }
      updated += 1;
    }
  }
  const durationMs = Math.max(0.01, now() - t0);
  const finalRecords = store.listRecords(SUITE_COL_ID).length;
  const totalProcessed = created + updated;
  const throughput = Math.round((totalProcessed / durationMs) * 1000);
  const passed = finalRecords === distinctTarget && totalProcessed === ops;

  return {
    runId: `suite-${def.id}-${Date.now()}`,
    suiteId: def.id,
    suiteRevision: def.revision,
    mode: def.mode,
    runnerLabel: 'Browser store',
    provenanceNote:
      'Executed real LocalMutationEngine + MemoryMutationStore atomic transactions in this browser — not durable disk SQLite/OPFS or PostgreSQL.',
    operationsProcessed: totalProcessed,
    devicesSimulated: def.workload.deviceCount,
    seed: def.workload.seed,
    durationMs,
    opsPerSec: throughput,
    p50Ms: null,
    p95Ms: null,
    correctnessPassed: passed,
    verificationSummary: passed
      ? `Committed ${created.toLocaleString()} creates + ${updated.toLocaleString()} updates across ${finalRecords.toLocaleString()} distinct records.`
      : `Record count mismatch (expected ${distinctTarget}, got ${finalRecords}).`,
    metrics: [
      { label: 'Creates', value: created.toLocaleString() },
      { label: 'Updates', value: updated.toLocaleString() },
      { label: 'Distinct records', value: finalRecords.toLocaleString() },
      { label: 'Throughput', value: `${throughput.toLocaleString()} ops/s` },
    ],
    executedAt: new Date().toISOString(),
  };
}

export async function runSyncConcurrencySuite(
  def: BenchmarkDefinitionV1,
): Promise<SuiteExecutionResult> {
  const t0 = now();
  const workload = generateSeededWorkload(def.workload);
  const openLoop = simulateBoundedOpenLoop({
    seed: def.workload.seed,
    totalArrivals: def.workload.operationCount,
    arrivalRateOpsPerSec: def.workload.targetArrivalRateOpsPerSec ?? 200,
    serviceTimeMs: 12,
    concurrency: def.execution.concurrency,
    maxQueueDepth: 200,
  });

  // Drive real LocalMutationEngine -> MemoryQueueStore -> PersistentQueueEngine claim per device
  const deviceCount = Math.max(1, def.workload.deviceCount);
  const queueOpsPerDevice = Math.min(20, Math.floor(workload.length / deviceCount));
  const policy = { role: 'owner' as const, authState: 'guest-local' as const };
  let totalEnqueued = 0;
  let totalClaimed = 0;

  for (let d = 0; d < deviceCount; d += 1) {
    const ctx = makeContext(String(201 + d));
    const mutStore = new MemoryMutationStore(ctx, makeBenchCollection());
    const mutEngine = new LocalMutationEngine(mutStore);
    const qStore = new MemoryQueueStore(ctx);
    const qEngine = new PersistentQueueEngine(qStore);

    for (let i = 0; i < queueOpsPerDevice; i += 1) {
      const opId = generateOperationId();
      const res = await mutEngine.execute(
        ctx,
        {
          type: 'create',
          operationId: opId,
          recordId: generateOperationId(),
          collectionId: SUITE_COL_ID,
          payload: { label: `d${d}-item-${i}`, seq: i },
          schemaVersion: 1,
        },
        { policy },
      );
      if (res.status === 'committed') {
        const entry = mutStore.getOutboxEntry(opId);
        if (entry) {
          qStore.seedFromOutboxEntry(entry);
          totalEnqueued += 1;
        }
      }
    }

    const claim = qEngine.claimNextBatch({
      ownerId: `worker-${d}`,
      ttlMs: 15_000,
      maxOperations: queueOpsPerDevice,
    });
    if (claim.status === 'claimed') {
      totalClaimed += claim.operations.length;
    }
  }

  const durationMs = Math.max(0.01, now() - t0);
  const p50Ms = estimateHistogramPercentile(openLoop.endToEndHistogram, 0.5);
  const p95Ms = estimateHistogramPercentile(openLoop.endToEndHistogram, 0.95);
  const conserved = openLoop.admittedCount + openLoop.droppedCount === openLoop.scheduledCount;
  const queuesOk = totalClaimed === totalEnqueued;
  const passed = conserved && queuesOk;

  return {
    runId: `suite-${def.id}-${Date.now()}`,
    suiteId: def.id,
    suiteRevision: def.revision,
    mode: def.mode,
    runnerLabel: 'Browser sim',
    provenanceNote:
      'Executed generateSeededWorkload + simulateBoundedOpenLoop + PersistentQueueEngine across isolated in-memory replicas — not live network HTTP.',
    operationsProcessed: openLoop.scheduledCount,
    devicesSimulated: deviceCount,
    seed: def.workload.seed,
    durationMs,
    opsPerSec: Math.round((openLoop.admittedCount / durationMs) * 1000),
    p50Ms,
    p95Ms,
    correctnessPassed: passed,
    verificationSummary: passed
      ? `Conserved ${openLoop.admittedCount} admitted + ${openLoop.droppedCount} dropped; ${totalClaimed}/${totalEnqueued} queue ops claimed across ${deviceCount} replicas.`
      : `Conservation or queue claim mismatch (${openLoop.admittedCount}+${openLoop.droppedCount} vs ${openLoop.scheduledCount}).`,
    metrics: [
      { label: 'Admitted', value: openLoop.admittedCount.toLocaleString() },
      { label: 'Dropped', value: openLoop.droppedCount.toLocaleString() },
      { label: 'Max queue depth', value: openLoop.maxQueueDepth.toLocaleString() },
      { label: 'Queue claimed', value: `${totalClaimed}/${totalEnqueued}` },
    ],
    executedAt: new Date().toISOString(),
  };
}

export async function runCrdtConvergenceSuite(
  def: BenchmarkDefinitionV1,
): Promise<SuiteExecutionResult> {
  const rng = createSeededRng(def.workload.seed);
  const deviceCount = Math.max(2, def.workload.deviceCount);
  const replicas = Array.from({ length: deviceCount }, () => PN_COUNTER_V1.initial());
  const ops = def.workload.operationCount;

  const t0 = now();
  for (let i = 0; i < ops; i += 1) {
    const d = i % deviceCount;
    const current = replicas[d];
    if (!current) continue;
    const delta = BigInt(Math.floor(rng() * 10) + 1);
    const kind = rng() < 0.7 ? 'increment' : 'decrement';
    replicas[d] = PN_COUNTER_V1.apply(
      current,
      { kind, amount: delta },
      { replicaId: `R${d}`, eventId: `ev-${i}` },
    );
  }

  let forward = replicas[0] ?? PN_COUNTER_V1.initial();
  for (let d = 1; d < deviceCount; d += 1) {
    const r = replicas[d];
    if (r) forward = PN_COUNTER_V1.merge(forward, r);
  }
  let reverse = replicas[deviceCount - 1] ?? PN_COUNTER_V1.initial();
  for (let d = deviceCount - 2; d >= 0; d -= 1) {
    const r = replicas[d];
    if (r) reverse = PN_COUNTER_V1.merge(reverse, r);
  }
  const crdtConverged = PN_COUNTER_V1.equals(forward, reverse);

  const sampleCount = 32;
  const buildSampleTree = async (state: typeof forward) => {
    const fps = [];
    for (let i = 0; i < sampleCount; i += 1) {
      fps.push(
        await computeRecordFingerprint('crdt-internal-state', {
          workspaceId: BENCH_WS,
          projectId: BENCH_PROJ,
          collectionId: 'counters',
          recordId: `ctr-${i}`,
          recordIncarnation: 'inc-1',
          schemaVersion: 1,
          stateKind: 'crdt',
          revision: '1',
          deletedAt: null,
          crdtType: 'pn-counter',
          crdtVersion: 1,
          payload: { positive: state.positive.counts, negative: state.negative.counts },
        }),
      );
    }
    return buildMerkleTree({
      workspaceId: BENCH_WS,
      projectId: BENCH_PROJ,
      comparisonMode: 'crdt-internal-state',
      comparisonBoundary: 'suite-final',
      records: fps,
    });
  };

  const [treeA, treeB] = await Promise.all([buildSampleTree(forward), buildSampleTree(reverse)]);
  const cmp = compareMerkleTrees(treeA, treeB);
  const durationMs = Math.max(0.01, now() - t0);
  const passed = crdtConverged && cmp.status === 'equivalent';

  return {
    runId: `suite-${def.id}-${Date.now()}`,
    suiteId: def.id,
    suiteRevision: def.revision,
    mode: def.mode,
    runnerLabel: 'Browser CRDT',
    provenanceNote:
      'Executed real PN_COUNTER_V1 merges + Web Crypto SHA-256 Merkle tree verification across isolated browser replicas.',
    operationsProcessed: ops,
    devicesSimulated: deviceCount,
    seed: def.workload.seed,
    durationMs,
    opsPerSec: Math.round((ops / durationMs) * 1000),
    p50Ms: null,
    p95Ms: null,
    correctnessPassed: passed,
    verificationSummary: passed
      ? `Converged ${ops.toLocaleString()} ops across ${deviceCount} replicas (net=${PN_COUNTER_V1.value(forward).toString()}, Merkle root=${treeA.manifest.rootDigest.slice(0, 8)}).`
      : 'CRDT commutativity or Merkle equivalence check failed.',
    metrics: [
      { label: 'Ops merged', value: ops.toLocaleString() },
      { label: 'Replicas', value: String(deviceCount) },
      { label: 'Net value', value: PN_COUNTER_V1.value(forward).toString() },
      { label: 'Merkle status', value: cmp.status },
    ],
    executedAt: new Date().toISOString(),
  };
}

export async function runBenchmarkSuite(def: BenchmarkDefinitionV1): Promise<SuiteExecutionResult> {
  if (def.mode === 'local_sqlite') return runStandardMutationSuite(def);
  if (def.mode === 'multi_device_concurrency') return runSyncConcurrencySuite(def);
  if (def.mode === 'deterministic_simulation') return runCrdtConvergenceSuite(def);
  throw new Error(`Use Algorithm Arena for "${def.id}" (${def.mode}).`);
}
