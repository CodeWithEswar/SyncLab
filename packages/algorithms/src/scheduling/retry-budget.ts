/**
 * Pure Token-Bucket Retry Budget preventing retry storms under large reconnects (`RET-014`).
 */
export class TokenBucketBudget {
  private tokens: number;
  private lastRefillMs: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    initialNowMs: number,
  ) {
    if (!Number.isFinite(capacity) || capacity < 1) {
      throw new Error('TokenBucketBudget capacity must be >= 1.');
    }
    if (!Number.isFinite(refillPerSecond) || refillPerSecond <= 0) {
      throw new Error('TokenBucketBudget refillPerSecond must be > 0.');
    }
    this.tokens = capacity;
    this.lastRefillMs = initialNowMs;
  }

  private refill(nowMs: number): void {
    // Handle backward clock jumps safely without subtracting tokens.
    const elapsedMs = Math.max(0, nowMs - this.lastRefillMs);
    if (elapsedMs === 0) return;
    const added = (elapsedMs / 1000) * this.refillPerSecond;
    this.tokens = Math.min(this.capacity, this.tokens + added);
    this.lastRefillMs = nowMs;
  }

  public tryConsume(nowMs: number, cost = 1): boolean {
    this.refill(nowMs);
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }

  public getAvailable(nowMs: number): number {
    this.refill(nowMs);
    return Math.floor(this.tokens);
  }
}
