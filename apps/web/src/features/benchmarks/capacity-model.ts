import { simulateWorkloadCapacity, type CapacitySimulationResult } from '@synclab/core';

export interface CapacityPreset {
  readonly id: 'light' | 'balanced' | 'high_throughput' | 'saturated' | 'custom';
  readonly label: string;
  readonly incomingOpsPerSec: number;
  readonly workers: number;
  readonly workerCapacityPerSec: number;
  readonly durationSec: number;
}

export const CAPACITY_PRESETS: readonly CapacityPreset[] = [
  {
    id: 'light',
    label: 'Light workload',
    incomingOpsPerSec: 200,
    workers: 4,
    workerCapacityPerSec: 150,
    durationSec: 30,
  },
  {
    id: 'balanced',
    label: 'Balanced workload',
    incomingOpsPerSec: 600,
    workers: 4,
    workerCapacityPerSec: 150,
    durationSec: 30,
  },
  {
    id: 'high_throughput',
    label: 'High throughput',
    incomingOpsPerSec: 1200,
    workers: 8,
    workerCapacityPerSec: 200,
    durationSec: 60,
  },
  {
    id: 'saturated',
    label: 'Queue saturation',
    incomingOpsPerSec: 800,
    workers: 4,
    workerCapacityPerSec: 150,
    durationSec: 30,
  },
];

export interface CapacityValidationErrors {
  readonly incoming?: string;
  readonly workers?: string;
  readonly perWorker?: string;
  readonly duration?: string;
}

export interface ExtendedCapacityResult extends CapacitySimulationResult {
  readonly incomingOpsPerSec: number;
  readonly workers: number;
  readonly workerCapacityPerSec: number;
  readonly durationSec: number;
  readonly queueGrowthPerSec: number;
  readonly spareCapacityPerSec: number;
  readonly utilizationPct: number | null;
  readonly demandToCapacityRatio: number | null;
  readonly minWorkersToMatch: number | null;
  readonly totalIncomingOps: number;
  readonly totalWindowSec: number | null;
  readonly state: 'spare' | 'full' | 'exceeded' | 'unavailable';
}

export interface ThroughputPoint {
  readonly label: string;
  readonly incoming: number;
  readonly capacity: number;
  readonly throughput: number;
}

export interface BacklogPoint {
  readonly elapsedSec: number;
  readonly label: string;
  readonly backlog: number;
  readonly phase: 'workload' | 'drain';
}

function parseBoundedNumber(
  raw: string,
  min: number,
  max: number,
  requireInt: boolean,
  name: string,
): { readonly value: number; readonly error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: 0, error: `${name} is required.` };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { value: 0, error: `${name} must be a finite number.` };
  if (parsed < min) return { value: min, error: `${name} must be >= ${min}.` };
  if (parsed > max) return { value: max, error: `${name} must be <= ${max.toLocaleString()}.` };
  if (requireInt && !Number.isInteger(parsed)) {
    return { value: Math.floor(parsed), error: `${name} must be a whole integer.` };
  }
  return { value: parsed };
}

export function validateAndComputeCapacity(raw: {
  readonly incoming: string;
  readonly workers: string;
  readonly perWorker: string;
  readonly duration: string;
}): {
  readonly result: ExtendedCapacityResult;
  readonly errors: CapacityValidationErrors;
  readonly hasErrors: boolean;
} {
  const inc = parseBoundedNumber(raw.incoming, 0, 100_000, false, 'Incoming ops/s');
  const wrk = parseBoundedNumber(raw.workers, 0, 1_000, true, 'Workers');
  const cap = parseBoundedNumber(raw.perWorker, 0, 100_000, false, 'Capacity per worker');
  const dur = parseBoundedNumber(raw.duration, 0, 3_600, false, 'Duration');

  const errors: CapacityValidationErrors = {
    ...(inc.error ? { incoming: inc.error } : {}),
    ...(wrk.error ? { workers: wrk.error } : {}),
    ...(cap.error ? { perWorker: cap.error } : {}),
    ...(dur.error ? { duration: dur.error } : {}),
  };

  const base = simulateWorkloadCapacity({
    incomingOpsPerSec: inc.value,
    workers: wrk.value,
    workerCapacityPerSec: cap.value,
    durationSec: dur.value,
  });

  const queueGrowthPerSec = Math.max(0, inc.value - base.totalCapacityPerSec);
  const spareCapacityPerSec = Math.max(0, base.totalCapacityPerSec - inc.value);
  const utilizationPct =
    base.totalCapacityPerSec > 0
      ? Math.min(100, (base.achievedThroughputPerSec / base.totalCapacityPerSec) * 100)
      : null;
  const demandToCapacityRatio =
    base.totalCapacityPerSec > 0 ? inc.value / base.totalCapacityPerSec : null;
  const minWorkersToMatch =
    cap.value > 0 ? Math.ceil(inc.value / cap.value) : inc.value === 0 ? 0 : null;
  const totalIncomingOps = Math.round(inc.value * dur.value);
  const totalWindowSec = base.drainTimeSec === null ? null : dur.value + base.drainTimeSec;

  const state: ExtendedCapacityResult['state'] =
    base.totalCapacityPerSec === 0 && inc.value > 0
      ? 'unavailable'
      : base.capacityExceeded
        ? 'exceeded'
        : inc.value > 0 && spareCapacityPerSec === 0
          ? 'full'
          : 'spare';

  return {
    result: {
      ...base,
      incomingOpsPerSec: inc.value,
      workers: wrk.value,
      workerCapacityPerSec: cap.value,
      durationSec: dur.value,
      queueGrowthPerSec,
      spareCapacityPerSec,
      utilizationPct,
      demandToCapacityRatio,
      minWorkersToMatch,
      totalIncomingOps,
      totalWindowSec,
      state,
    },
    errors,
    hasErrors: Object.keys(errors).length > 0,
  };
}

/**
 * Constant-rate comparison series (never invents fake jitter for a deterministic model).
 */
export function buildThroughputSeries(res: ExtendedCapacityResult): readonly ThroughputPoint[] {
  return [
    {
      label: 'Demand',
      incoming: res.incomingOpsPerSec,
      capacity: res.totalCapacityPerSec,
      throughput: res.achievedThroughputPerSec,
    },
    {
      label: 'Capacity',
      incoming: res.incomingOpsPerSec,
      capacity: res.totalCapacityPerSec,
      throughput: res.achievedThroughputPerSec,
    },
  ];
}

/**
 * Deterministic piecewise-linear backlog trajectory across workload growth and drain.
 */
export function buildBacklogSeries(res: ExtendedCapacityResult): readonly BacklogPoint[] {
  const dur = Math.max(0, res.durationSec);
  if (dur === 0) {
    return [{ elapsedSec: 0, label: '0s', backlog: 0, phase: 'workload' }];
  }

  const points: BacklogPoint[] = [];
  const workloadSteps = 6;
  for (let i = 0; i <= workloadSteps; i += 1) {
    const t = (dur * i) / workloadSteps;
    points.push({
      elapsedSec: Math.round(t * 10) / 10,
      label: `${Math.round(t)}s`,
      backlog: Math.round(res.queueGrowthPerSec * t),
      phase: 'workload',
    });
  }

  if (res.accumulatedBacklog > 0 && res.drainTimeSec !== null && res.drainTimeSec > 0) {
    const drainSteps = 4;
    for (let i = 1; i <= drainSteps; i += 1) {
      const dt = (res.drainTimeSec * i) / drainSteps;
      const t = dur + dt;
      const remaining = Math.max(0, Math.round(res.accumulatedBacklog * (1 - i / drainSteps)));
      points.push({
        elapsedSec: Math.round(t * 10) / 10,
        label: `${Math.round(t)}s`,
        backlog: remaining,
        phase: 'drain',
      });
    }
  } else if (res.accumulatedBacklog > 0 && res.drainTimeSec === null) {
    // Do not fabricate a recovery endpoint when capacity is zero.
    const t = dur * 1.25;
    points.push({
      elapsedSec: Math.round(t * 10) / 10,
      label: `${Math.round(t)}s+`,
      backlog: res.accumulatedBacklog,
      phase: 'drain',
    });
  }

  return points;
}
