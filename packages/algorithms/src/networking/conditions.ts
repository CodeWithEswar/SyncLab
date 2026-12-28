import { TokenBucketBudget } from '../scheduling/retry-budget.js';

/**
 * Computes UTF-8 serialized application payload byte size.
 * NOTE: Measures application JSON bytes only — does NOT fabricate TCP/TLS/HTTP overhead.
 */
export function measureApplicationPayloadBytes(payload: unknown): number {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload ?? null);
  return new TextEncoder().encode(serialized).byteLength;
}

/**
 * Application-level bandwidth simulator reusing `TokenBucketBudget` (`NET-017`, `NET-030`).
 */
export class BandwidthThrottleBucket {
  private readonly bucket: TokenBucketBudget;
  private readonly bytesPerSecond: number;

  constructor(
    public readonly bandwidthKbps: number,
    initialNowMs: number,
    burstSeconds = 0.5,
  ) {
    if (!Number.isFinite(bandwidthKbps) || bandwidthKbps < 8 || bandwidthKbps > 1_000_000) {
      throw new Error(`Invalid bandwidthKbps (${bandwidthKbps}); expected 8..1,000,000.`);
    }
    // 1 kbps = 1000 bits/s = 125 bytes/s
    this.bytesPerSecond = (bandwidthKbps * 1_000) / 8;
    const capacity = Math.max(256, Math.round(this.bytesPerSecond * Math.max(0.1, burstSeconds)));
    this.bucket = new TokenBucketBudget(capacity, this.bytesPerSecond, initialNowMs);
  }

  public tryAdmit(
    bytes: number,
    nowMs: number,
  ): { readonly admitted: boolean; readonly waitMs: number } {
    const safeBytes = Math.max(1, Math.round(bytes));
    if (this.bucket.tryConsume(nowMs, safeBytes)) {
      return { admitted: true, waitMs: 0 };
    }
    const available = this.bucket.getAvailable(nowMs);
    const deficit = Math.max(1, safeBytes - available);
    const waitMs = Math.ceil((deficit / this.bytesPerSecond) * 1_000);
    return { admitted: false, waitMs };
  }
}

/**
 * Bounded reorder buffer releasing items deterministically without modifying causal metadata (`NET-011`).
 */
export class BoundedReorderBuffer<T> {
  private readonly buffer: {
    readonly item: T;
    readonly releaseAtMs: number;
    readonly orderKey: number;
  }[] = [];

  constructor(
    private readonly maxSize = 64,
    private readonly maxWindowMs = 5_000,
  ) {
    if (!Number.isInteger(maxSize) || maxSize < 1 || maxSize > 500) {
      throw new Error(`Invalid reorder buffer maxSize (${maxSize}).`);
    }
  }

  public get size(): number {
    return this.buffer.length;
  }

  public enqueue(item: T, nowMs: number, delayWithinWindowMs: number, orderKey: number): void {
    if (this.buffer.length >= this.maxSize) {
      throw new Error(`Reorder buffer capacity exceeded (max ${this.maxSize}).`);
    }
    const boundedDelay = Math.max(0, Math.min(this.maxWindowMs, Math.round(delayWithinWindowMs)));
    this.buffer.push({ item, releaseAtMs: nowMs + boundedDelay, orderKey });
  }

  public flushReady(nowMs: number): readonly T[] {
    const ready: { readonly item: T; readonly releaseAtMs: number; readonly orderKey: number }[] =
      [];
    const remaining: {
      readonly item: T;
      readonly releaseAtMs: number;
      readonly orderKey: number;
    }[] = [];

    for (const entry of this.buffer) {
      if (entry.releaseAtMs <= nowMs) ready.push(entry);
      else remaining.push(entry);
    }

    this.buffer.length = 0;
    this.buffer.push(...remaining);

    ready.sort((a, b) =>
      a.releaseAtMs !== b.releaseAtMs ? a.releaseAtMs - b.releaseAtMs : a.orderKey - b.orderKey,
    );
    return ready.map((r) => r.item);
  }

  public clear(): void {
    this.buffer.length = 0;
  }
}
