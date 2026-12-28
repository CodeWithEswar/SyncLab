/**
 * Welford's online algorithm for numerically stable streaming mean & variance (`O(1)` per sample).
 */
export class WelfordAccumulator {
  private count = 0;
  private mean = 0;
  private m2 = 0;
  private min = Infinity;
  private max = -Infinity;

  public push(value: number): void {
    if (!Number.isFinite(value)) return;
    this.count += 1;
    const delta = value - this.mean;
    this.mean += delta / this.count;
    const delta2 = value - this.mean;
    this.m2 += delta * delta2;
    if (value < this.min) this.min = value;
    if (value > this.max) this.max = value;
  }

  public snapshot(): {
    readonly count: number;
    readonly mean: number | null;
    readonly variance: number | null;
    readonly min: number | null;
    readonly max: number | null;
  } {
    if (this.count === 0) {
      return { count: 0, mean: null, variance: null, min: null, max: null };
    }
    return {
      count: this.count,
      mean: this.mean,
      variance: this.count > 1 ? this.m2 / (this.count - 1) : 0,
      min: this.min,
      max: this.max,
    };
  }
}

export interface FixedHistogramSnapshot {
  readonly boundaries: readonly number[];
  readonly counts: readonly number[]; // length === boundaries.length + 1 (last is +Inf overflow)
  readonly totalCount: number;
  readonly sum: number;
}

export const DEFAULT_LATENCY_BUCKETS_MS: readonly number[] = [
  1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
];

/**
 * Fixed-bucket latency histogram supporting binary-search insertion (`O(log B)`) and
 * exact merging across devices/windows (`OBS-015` — never average percentiles!).
 */
export class FixedHistogram {
  private readonly counts: number[];
  private totalCount = 0;
  private sum = 0;

  constructor(private readonly boundaries: readonly number[] = DEFAULT_LATENCY_BUCKETS_MS) {
    for (let i = 1; i < boundaries.length; i += 1) {
      const prev = boundaries[i - 1] ?? 0;
      const curr = boundaries[i] ?? 0;
      if (curr <= prev) {
        throw new Error('Histogram bucket boundaries must be strictly ascending.');
      }
    }
    this.counts = new Array<number>(boundaries.length + 1).fill(0);
  }

  public observe(value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    let lo = 0;
    let hi = this.boundaries.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const b = this.boundaries[mid] ?? Infinity;
      if (value <= b) hi = mid;
      else lo = mid + 1;
    }
    this.counts[lo] = (this.counts[lo] ?? 0) + 1;
    this.totalCount += 1;
    this.sum += value;
  }

  public snapshot(): FixedHistogramSnapshot {
    return {
      boundaries: [...this.boundaries],
      counts: [...this.counts],
      totalCount: this.totalCount,
      sum: this.sum,
    };
  }
}

/**
 * Merges compatible fixed-bucket histograms preserving exact observation totals (`OBS-015`).
 */
export function mergeHistograms(
  a: FixedHistogramSnapshot,
  b: FixedHistogramSnapshot,
): FixedHistogramSnapshot {
  if (
    a.boundaries.length !== b.boundaries.length ||
    a.boundaries.some((v, i) => v !== b.boundaries[i])
  ) {
    throw new Error('Cannot merge histograms with incompatible bucket boundaries.');
  }
  return {
    boundaries: [...a.boundaries],
    counts: a.counts.map((c, i) => c + (b.counts[i] ?? 0)),
    totalCount: a.totalCount + b.totalCount,
    sum: a.sum + b.sum,
  };
}

/**
 * Estimates quantile (e.g. `0.5`, `0.95`, `0.99`) strictly from bucket upper bounds.
 * Returns `null` when no observations exist (`OBS-002`).
 */
export function estimateHistogramPercentile(
  snap: FixedHistogramSnapshot,
  quantile: number,
): number | null {
  if (snap.totalCount === 0) return null;
  const q = Math.max(0, Math.min(1, quantile));
  const rank = Math.ceil(q * snap.totalCount);
  let cumulative = 0;
  for (let i = 0; i < snap.counts.length; i += 1) {
    cumulative += snap.counts[i] ?? 0;
    if (cumulative >= rank) {
      return snap.boundaries[i] ?? snap.boundaries[snap.boundaries.length - 1] ?? null;
    }
  }
  return snap.boundaries[snap.boundaries.length - 1] ?? null;
}

const W3C_TRACEPARENT_PATTERN = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

export interface ParsedTraceParent {
  readonly version: string;
  readonly traceId: string;
  readonly parentSpanId: string;
  readonly traceFlags: string;
  readonly sampled: boolean;
}

/**
 * Strictly validates W3C `traceparent` header format (`OBS-008`: correlation only, never auth!).
 */
export function parseW3CTraceParent(header: string | undefined): ParsedTraceParent | null {
  if (!header || typeof header !== 'string') return null;
  const m = W3C_TRACEPARENT_PATTERN.exec(header.trim().toLowerCase());
  if (!m) return null;
  const version = m[1] ?? '';
  const traceId = m[2] ?? '';
  const parentSpanId = m[3] ?? '';
  const traceFlags = m[4] ?? '';
  if (version === 'ff' || traceId === '0'.repeat(32) || parentSpanId === '0'.repeat(16)) {
    return null;
  }
  return {
    version,
    traceId,
    parentSpanId,
    traceFlags,
    sampled: (Number.parseInt(traceFlags, 16) & 1) === 1,
  };
}
