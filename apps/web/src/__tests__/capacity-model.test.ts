import { describe, expect, it } from 'vitest';
import {
  buildBacklogSeries,
  validateAndComputeCapacity,
} from '../features/benchmarks/capacity-model';

describe('Capacity model validation & series builders', () => {
  it('computes exact Phase 30 saturated example (800 / 4 / 150 / 30)', () => {
    const { result, hasErrors } = validateAndComputeCapacity({
      incoming: '800',
      workers: '4',
      perWorker: '150',
      duration: '30',
    });
    expect(hasErrors).toBe(false);
    expect(result.totalCapacityPerSec).toBe(600);
    expect(result.achievedThroughputPerSec).toBe(600);
    expect(result.queueGrowthPerSec).toBe(200);
    expect(result.accumulatedBacklog).toBe(6_000);
    expect(result.drainTimeSec).toBe(10.0);
    expect(result.utilizationPct).toBe(100);
    expect(result.minWorkersToMatch).toBe(6);
    expect(result.state).toBe('exceeded');

    const series = buildBacklogSeries(result);
    expect(series[0]?.backlog).toBe(0);
    expect(Math.max(...series.map((p) => p.backlog))).toBe(6_000);
    expect(series.at(-1)?.backlog).toBe(0);
  });

  it('handles zero capacity safely without fabricating recovery endpoints', () => {
    const { result } = validateAndComputeCapacity({
      incoming: '100',
      workers: '0',
      perWorker: '150',
      duration: '20',
    });
    expect(result.state).toBe('unavailable');
    expect(result.drainTimeSec).toBeNull();
    expect(result.utilizationPct).toBeNull();
    expect(result.minWorkersToMatch).toBe(1);

    const series = buildBacklogSeries(result);
    expect(series.at(-1)?.backlog).toBe(2_000);
  });

  it('rejects negative, empty, non-integer worker, and non-finite inputs', () => {
    const { errors, hasErrors } = validateAndComputeCapacity({
      incoming: '-5',
      workers: '2.5',
      perWorker: '',
      duration: 'Infinity',
    });
    expect(hasErrors).toBe(true);
    expect(errors.incoming).toBeDefined();
    expect(errors.workers).toBeDefined();
    expect(errors.perWorker).toBeDefined();
    expect(errors.duration).toBeDefined();
  });

  it('reports zero backlog and spare capacity when underutilized', () => {
    const { result } = validateAndComputeCapacity({
      incoming: '200',
      workers: '4',
      perWorker: '150',
      duration: '30',
    });
    expect(result.state).toBe('spare');
    expect(result.accumulatedBacklog).toBe(0);
    expect(result.spareCapacityPerSec).toBe(400);
    expect(result.drainTimeSec).toBe(0);
    expect(buildBacklogSeries(result).every((p) => p.backlog === 0)).toBe(true);
  });
});
