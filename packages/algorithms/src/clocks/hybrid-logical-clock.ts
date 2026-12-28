import {
  DEFAULT_CLOCK_BOUNDS,
  assertValidCounter,
  type ClockBoundsPolicy,
  type HybridTimestamp,
} from './contracts.js';

export type HlcRuleApplied =
  | 'physical_advanced_reset_logical'
  | 'physical_unchanged_increment_logical'
  | 'remote_ahead_follow_remote_logical'
  | 'equal_all_max_logical_plus_one';

export interface HlcTransitionResult {
  readonly previous: HybridTimestamp;
  readonly next: HybridTimestamp;
  readonly rule: HlcRuleApplied;
  readonly physicalClockRegressed: boolean;
}

export class HlcClockAnomalyError extends Error {
  public readonly code: 'FUTURE_SKEW_EXCEEDED' | 'LOGICAL_OVERFLOW' | 'INVALID_TIMESTAMP';

  constructor(
    code: 'FUTURE_SKEW_EXCEEDED' | 'LOGICAL_OVERFLOW' | 'INVALID_TIMESTAMP',
    message: string,
  ) {
    super(message);
    this.name = 'HlcClockAnomalyError';
    this.code = code;
  }
}

function assertValidHlc(ts: HybridTimestamp, label: string, bounds: ClockBoundsPolicy): void {
  assertValidCounter(ts.physical, `${label}.physical`, bounds);
  if (ts.logical < 0n || ts.logical > bounds.maxHlcLogical) {
    throw new HlcClockAnomalyError(
      ts.logical > bounds.maxHlcLogical ? 'LOGICAL_OVERFLOW' : 'INVALID_TIMESTAMP',
      `${label}.logical (${ts.logical.toString()}) out of bounds [0, ${bounds.maxHlcLogical.toString()}].`,
    );
  }
}

/**
 * Pure Hybrid Logical Clock local transition (`CLK-019`).
 * Complexity: O(1) timestamp operations.
 */
export function tickHlc(
  previous: HybridTimestamp,
  physicalNowMs: bigint,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): HlcTransitionResult {
  assertValidHlc(previous, 'hlc_previous', bounds);
  assertValidCounter(physicalNowMs, 'hlc_physical_now', bounds);

  const physicalClockRegressed = physicalNowMs < previous.physical;
  const physicalNext = physicalNowMs >= previous.physical ? physicalNowMs : previous.physical;

  if (physicalNext === previous.physical) {
    const logicalNext = previous.logical + 1n;
    if (logicalNext > bounds.maxHlcLogical) {
      throw new HlcClockAnomalyError(
        'LOGICAL_OVERFLOW',
        `HLC logical component overflowed past ${bounds.maxHlcLogical.toString()}.`,
      );
    }
    return {
      previous,
      next: { physical: physicalNext, logical: logicalNext },
      rule: 'physical_unchanged_increment_logical',
      physicalClockRegressed,
    };
  }

  return {
    previous,
    next: { physical: physicalNext, logical: 0n },
    rule: 'physical_advanced_reset_logical',
    physicalClockRegressed: false,
  };
}

/**
 * Pure Hybrid Logical Clock receive transition enforcing future-skew limits (`CLK-019`, `CLK-020`).
 * Never silently mutates an accepted remote timestamp.
 */
export function observeHlc(
  previous: HybridTimestamp,
  remote: HybridTimestamp,
  physicalNowMs: bigint,
  bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS,
): HlcTransitionResult {
  assertValidHlc(previous, 'hlc_previous', bounds);
  assertValidHlc(remote, 'hlc_remote', bounds);
  assertValidCounter(physicalNowMs, 'hlc_physical_now', bounds);

  if (remote.physical - physicalNowMs > bounds.maxFutureSkewMs) {
    throw new HlcClockAnomalyError(
      'FUTURE_SKEW_EXCEEDED',
      `Remote HLC physical timestamp exceeds maximum allowed future skew (${bounds.maxFutureSkewMs.toString()}ms).`,
    );
  }

  const physicalClockRegressed = physicalNowMs < previous.physical;
  let physicalNext = physicalNowMs;
  if (previous.physical > physicalNext) physicalNext = previous.physical;
  if (remote.physical > physicalNext) physicalNext = remote.physical;

  let logicalNext: bigint;
  let rule: HlcRuleApplied;

  if (physicalNext === previous.physical && physicalNext === remote.physical) {
    const maxLog = previous.logical >= remote.logical ? previous.logical : remote.logical;
    logicalNext = maxLog + 1n;
    rule = 'equal_all_max_logical_plus_one';
  } else if (physicalNext === previous.physical) {
    logicalNext = previous.logical + 1n;
    rule = 'physical_unchanged_increment_logical';
  } else if (physicalNext === remote.physical) {
    logicalNext = remote.logical + 1n;
    rule = 'remote_ahead_follow_remote_logical';
  } else {
    logicalNext = 0n;
    rule = 'physical_advanced_reset_logical';
  }

  if (logicalNext > bounds.maxHlcLogical) {
    throw new HlcClockAnomalyError(
      'LOGICAL_OVERFLOW',
      `HLC logical component overflowed past ${bounds.maxHlcLogical.toString()}.`,
    );
  }

  return {
    previous,
    next: { physical: physicalNext, logical: logicalNext },
    rule,
    physicalClockRegressed,
  };
}

/**
 * Compares two HLC timestamps (`physical`, then `logical`).
 * Does NOT independently detect concurrency — use Vector Clocks for concurrency (`CLK-004`).
 */
export function compareHlcTimestamps(a: HybridTimestamp, b: HybridTimestamp): -1 | 0 | 1 {
  if (a.physical < b.physical) return -1;
  if (a.physical > b.physical) return 1;
  if (a.logical < b.logical) return -1;
  if (a.logical > b.logical) return 1;
  return 0;
}
