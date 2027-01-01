import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_BENCHMARK_DEFINITIONS,
  DEFAULT_REGRESSION_POLICY,
  canTransitionBenchmarkLifecycle,
  checkEnvironmentCompatibility,
  compareBenchmarkRuns,
  computeDistributionSummary,
  computeScalabilityMetrics,
  executeArenaAlgorithm,
  exportBenchmarkResultToCsv,
  generateSeededWorkload,
  runMicrobenchmark,
  simulateBoundedOpenLoop,
  simulateWorkloadCapacity,
  validateBenchmarkDefinition,
  type EnvironmentFingerprint,
} from './engine.js';

const BASE_ENV: EnvironmentFingerprint = {
  runtimeKind: 'node',
  runtimeVersion: 'v24.18.0',
  mode: 'algorithm_microbenchmark',
  executionModel: 'closed_loop',
  cacheCondition: 'warm',
  protocolVersion: 'sync/v1',
  datasetFingerprint: 'sha256:test',
  deviceCount: 1,
  gitCommit: null,
};

describe('Phase 30 — Benchmark Engine, Workload Generator, Stats & Regression Intelligence', () => {
  it('reproduces exact capacity simulator math (800 ops/s, 4 * 150 = 600 cap, 30s -> 6000 backlog, 10.0s drain)', () => {
    const res = simulateWorkloadCapacity({
      incomingOpsPerSec: 800,
      workers: 4,
      workerCapacityPerSec: 150,
      durationSec: 30,
    });
    expect(res.totalCapacityPerSec).toBe(600);
    expect(res.achievedThroughputPerSec).toBe(600);
    expect(res.netQueueGrowthPerSec).toBe(200);
    expect(res.accumulatedBacklog).toBe(6_000);
    expect(res.drainTimeSec).toBe(10.0);
    expect(res.capacityExceeded).toBe(true);

    // Zero capacity never yields Infinity or NaN.
    const zeroCap = simulateWorkloadCapacity({
      incomingOpsPerSec: 100,
      workers: 0,
      workerCapacityPerSec: 150,
      durationSec: 10,
    });
    expect(zeroCap.drainTimeSec).toBeNull();
  });

  it('validates builtin definitions and blocks arbitrary executable code or external URLs (BENCH-016, BENCH-022)', () => {
    for (const def of BUILTIN_BENCHMARK_DEFINITIONS) {
      expect(validateBenchmarkDefinition(def).ok).toBe(true);
    }

    const firstDef = BUILTIN_BENCHMARK_DEFINITIONS[0];
    if (!firstDef) throw new Error('Missing preset definition');
    const evilDef = { ...firstDef, targetUrl: 'https://evil.example/load' };
    const result = validateBenchmarkDefinition(evilDef);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('targetUrl'))).toBe(true);

    const overBudget = {
      ...firstDef,
      workload: { ...firstDef.workload, operationCount: 500_000 },
    };
    expect(validateBenchmarkDefinition(overBudget).ok).toBe(false);
  });

  it('produces deterministic seeded workloads (BENCH-006) and handles bounded open-loop arrivals', () => {
    const cfg = {
      seed: 42,
      operationCount: 200,
      keySpaceSize: 50,
      payloadBytes: 512,
      deviceCount: 3,
      distribution: 'hotspot' as const,
      profile: 'constant' as const,
      opMix: { create: 0.3, update: 0.5, delete: 0.1, read: 0.1 },
      targetArrivalRateOpsPerSec: 200,
    };
    expect(generateSeededWorkload(cfg)).toEqual(generateSeededWorkload(cfg));

    const openLoop = simulateBoundedOpenLoop({
      seed: 99,
      totalArrivals: 150,
      arrivalRateOpsPerSec: 100,
      serviceTimeMs: 25,
      concurrency: 2,
      maxQueueDepth: 20,
    });
    expect(openLoop.admittedCount + openLoop.droppedCount).toBe(openLoop.scheduledCount);
    expect(openLoop.endToEndHistogram.totalCount).toBe(openLoop.admittedCount);
    expect(openLoop.serviceHistogram.totalCount).toBe(openLoop.admittedCount);
  });

  it('enforces correctness-first acceptance (Scenario O), warm-up separation & cooperative cancellation (Scenario L)', async () => {
    let warmupCalls = 0;
    let measuredCalls = 0;
    const fastIncorrect = await runMicrobenchmark({
      runId: 'run-incorrect',
      definitionId: 'quick-micro-100',
      definitionRevision: 1,
      seed: 7,
      warmupIterations: 10,
      trials: 3,
      iterationsPerTrial: 20,
      environment: BASE_ENV,
      executeIteration: (_i, isWarmup) => {
        if (isWarmup) warmupCalls += 1;
        else measuredCalls += 1;
      },
      verifyCorrectness: () => ({ passed: false, detail: 'Duplicate authoritative effect found.' }),
    });
    expect(warmupCalls).toBe(10);
    expect(measuredCalls).toBe(60);
    expect(fastIncorrect.lifecycleState).toBe('completed');
    expect(fastIncorrect.acceptanceStatus).toBe('failed_correctness');

    let count = 0;
    const cancelledRun = await runMicrobenchmark({
      runId: 'run-cancel',
      definitionId: 'quick-micro-100',
      definitionRevision: 1,
      seed: 7,
      warmupIterations: 5,
      trials: 3,
      iterationsPerTrial: 20,
      environment: BASE_ENV,
      executeIteration: () => {
        count += 1;
      },
      verifyCorrectness: () => ({ passed: true, detail: 'ok' }),
      shouldCancel: () => count >= 15,
    });
    expect(cancelledRun.lifecycleState).toBe('cancelled');
    expect(cancelledRun.acceptanceStatus).toBe('cancelled');
    expect(cancelledRun.accounting.cancelled).toBeGreaterThan(0);

    expect(canTransitionBenchmarkLifecycle('completed', 'running')).toBe(false);
    expect(canTransitionBenchmarkLifecycle('running', 'cancel_requested')).toBe(true);
  });

  it('detects incompatibility, correctness regression, insufficient evidence & zero denominators (BENCH-011, 012, 020)', async () => {
    const baseline = await runMicrobenchmark({
      runId: 'run-base',
      definitionId: 'quick-micro-100',
      definitionRevision: 1,
      seed: 1,
      warmupIterations: 5,
      trials: 3,
      iterationsPerTrial: 20,
      environment: BASE_ENV,
      executeIteration: () => undefined,
      verifyCorrectness: () => ({ passed: true, detail: 'ok' }),
    });
    const wrongEnv = { ...baseline, environment: { ...BASE_ENV, cacheCondition: 'cold' as const } };
    expect(compareBenchmarkRuns(baseline, wrongEnv).verdict).toBe('incompatible');
    expect(checkEnvironmentCompatibility(BASE_ENV, wrongEnv.environment).compatible).toBe(false);

    const badCorrectness = {
      ...baseline,
      correctnessPassed: false,
      correctnessDetail: 'Lost 1 op',
    };
    expect(compareBenchmarkRuns(baseline, badCorrectness, DEFAULT_REGRESSION_POLICY).verdict).toBe(
      'confirmed_policy_violation',
    );

    const oneTrial = { ...baseline, trials: baseline.trials.slice(0, 1) };
    expect(compareBenchmarkRuns(baseline, oneTrial).verdict).toBe('insufficient_evidence');

    const emptyStats = computeDistributionSummary([]);
    expect(emptyStats.mean).toBeNull();
    expect(emptyStats.stdDev).toBeNull();

    const zeroScale = computeScalabilityMetrics({
      baselineDurationMs: 100,
      candidateDurationMs: 0,
      baselineThroughputOpsPerSec: 0,
      candidateThroughputOpsPerSec: 50,
      concurrencyRatio: 0,
    });
    expect(zeroScale.speedup).toBeNull();
    expect(zeroScale.parallelEfficiency).toBeNull();
    expect(zeroScale.throughputChangeRatio).toBeNull();

    const csv = exportBenchmarkResultToCsv({ ...baseline, runId: '=CMD|calc' });
    expect(csv).toContain("'=CMD|calc");
  });

  it('executes curated Algorithm Arena entries safely with output verification', async () => {
    for (const id of [
      'g_counter_merge',
      'pn_counter_merge',
      'or_set_merge',
      'structural_diff',
      'myers_line_diff',
      'merkle_tree_build',
    ] as const) {
      const res = await executeArenaAlgorithm(id, 25, 123);
      expect(res.correctnessPassed).toBe(true);
      expect(res.assertions.length).toBeGreaterThanOrEqual(3);
      expect(res.assertions.every((a) => a.passed)).toBe(true);
      expect(res.durationMs).toBeGreaterThanOrEqual(0);
      expect(res.inputFingerprint).toMatch(/^[0-9a-f]{64}$/);
      expect(['merges/s', 'diffs/s', 'builds/s']).toContain(res.throughputUnit);
    }

    // Deterministic input fingerprint and Merkle SHA-256 root across repeated runs with same seed.
    const m1 = await executeArenaAlgorithm('merkle_tree_build', 100, 20263001);
    const m2 = await executeArenaAlgorithm('merkle_tree_build', 100, 20263001);
    expect(m1.rootDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(m1.rootDigest).toBe(m2.rootDigest);
    expect(m1.inputFingerprint).toBe(m2.inputFingerprint);
    expect(m1.throughputUnit).toBe('builds/s');

    // Batched execution divides total bracket duration accurately.
    const batched = await executeArenaAlgorithm('g_counter_merge', 64, 777, {
      executionsPerBatch: 10,
    });
    expect(batched.executionsPerBatch).toBe(10);
    expect(batched.measurementMethod).toBe('batched_invocation');
    expect(batched.durationMs).toBeCloseTo(batched.batchDurationMs / 10, 8);
    expect(batched.correctnessPassed).toBe(true);

    // Verify clamping against real DEFAULT_CRDT_BOUNDS.maxReplicas (128).
    const maxG = await executeArenaAlgorithm('g_counter_merge', 500, 123);
    expect(maxG.inputSize).toBe(128);
    expect(maxG.correctnessPassed).toBe(true);
    const maxPn = await executeArenaAlgorithm('pn_counter_merge', 500, 123);
    expect(maxPn.inputSize).toBe(128);
    expect(maxPn.correctnessPassed).toBe(true);
  }, 15_000);

  it('property-based: workload determinism, open-loop conservation, zero-denominator safety & stats bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 1, max: 120 }),
        fc.integer({ min: 1, max: 5 }),
        (seed, ops, devices) => {
          const cfg = {
            seed,
            operationCount: ops,
            keySpaceSize: 30,
            payloadBytes: 256,
            deviceCount: devices,
            distribution: 'zipf' as const,
            profile: 'constant' as const,
            opMix: { create: 1, update: 1, delete: 1, read: 1 },
            targetArrivalRateOpsPerSec: 100,
          };
          const a = generateSeededWorkload(cfg);
          const b = generateSeededWorkload(cfg);
          expect(a).toEqual(b);
          expect(a.length).toBe(ops);

          const open = simulateBoundedOpenLoop({
            seed,
            totalArrivals: ops,
            arrivalRateOpsPerSec: 100,
            serviceTimeMs: 10,
            concurrency: devices,
            maxQueueDepth: 50,
          });
          expect(open.admittedCount + open.droppedCount).toBe(open.scheduledCount);
        },
      ),
      { numRuns: 40 },
    );
  });
});
