import { describe, expect, it } from 'vitest';
import { BUILTIN_BENCHMARK_DEFINITIONS } from '@synclab/core';
import { runBenchmarkSuite } from '../features/benchmarks/suite-runners';

describe('Benchmark suite browser runners', () => {
  it('executes standard-sqlite-1k against LocalMutationEngine with verified counts', async () => {
    const def = BUILTIN_BENCHMARK_DEFINITIONS.find((d) => d.id === 'standard-sqlite-1k');
    expect(def).toBeDefined();
    if (!def) return;
    const res = await runBenchmarkSuite(def);
    expect(res.correctnessPassed).toBe(true);
    expect(res.operationsProcessed).toBe(1_000);
    expect(res.runnerLabel).toBe('Browser store');
    expect(res.durationMs).toBeGreaterThan(0);
  });

  it('executes sync-concurrency-1k with open-loop conservation and real queue claims', async () => {
    const def = BUILTIN_BENCHMARK_DEFINITIONS.find((d) => d.id === 'sync-concurrency-1k');
    expect(def).toBeDefined();
    if (!def) return;
    const res = await runBenchmarkSuite(def);
    expect(res.correctnessPassed).toBe(true);
    expect(res.operationsProcessed).toBe(1_000);
    expect(res.devicesSimulated).toBe(3);
    expect(res.runnerLabel).toBe('Browser sim');
  });

  it('executes crdt-convergence-10k with PN-Counter commutativity and SHA-256 Merkle verification', async () => {
    const def = BUILTIN_BENCHMARK_DEFINITIONS.find((d) => d.id === 'crdt-convergence-10k');
    expect(def).toBeDefined();
    if (!def) return;
    const res = await runBenchmarkSuite(def);
    expect(res.correctnessPassed).toBe(true);
    expect(res.operationsProcessed).toBe(10_000);
    expect(res.devicesSimulated).toBe(5);
    expect(res.runnerLabel).toBe('Browser CRDT');
  });
});
