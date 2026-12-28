import { PriorityQueue } from '../queues/priority-queue.js';

export interface ScheduledVirtualEvent {
  readonly eventId: string;
  readonly executeAtMs: number;
  readonly priority: number;
  readonly sequence: number;
  readonly label: string;
  readonly callback: () => void;
}

export interface VirtualClockSchedulerOptions {
  readonly initialTimeMs?: number;
  readonly maxPendingEvents?: number;
  readonly maxExecutedPerAdvance?: number;
}

/**
 * Deterministic virtual clock & binary min-heap event scheduler (`NET-015`, `NET-017`).
 * Reuses SyncLab's existing `PriorityQueue`. Time NEVER moves backwards.
 *
 * Complexity:
 * - `schedule()`: O(log n)
 * - `advanceTo()` / `advanceNext()`: O(k log n) for k executed events
 * - `getPendingCount()`: O(1) tracked active count
 */
export class VirtualClockScheduler {
  private currentTimeMs: number;
  private nextSequence = 1;
  private activeCount = 0;
  private readonly maxPendingEvents: number;
  private readonly maxExecutedPerAdvance: number;
  private readonly cancelled = new Set<string>();
  private readonly queue = new PriorityQueue<ScheduledVirtualEvent>((a, b) => {
    if (a.executeAtMs !== b.executeAtMs) return a.executeAtMs - b.executeAtMs;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.sequence - b.sequence;
  });

  constructor(options: VirtualClockSchedulerOptions = {}) {
    this.currentTimeMs = Math.max(0, options.initialTimeMs ?? 0);
    this.maxPendingEvents = options.maxPendingEvents ?? 1_000;
    this.maxExecutedPerAdvance = options.maxExecutedPerAdvance ?? 5_000;
  }

  public nowMs(): number {
    return this.currentTimeMs;
  }

  public getPendingCount(): number {
    return this.activeCount;
  }

  public schedule(input: {
    readonly eventId: string;
    readonly delayMs: number;
    readonly priority?: number;
    readonly label: string;
    readonly callback: () => void;
  }): number {
    if (!Number.isFinite(input.delayMs) || input.delayMs < 0) {
      throw new Error(`Invalid scheduled delayMs (${input.delayMs}); must be >= 0.`);
    }
    if (this.activeCount >= this.maxPendingEvents) {
      throw new Error(`VirtualClockScheduler queue full (max ${this.maxPendingEvents}).`);
    }
    const executeAtMs = this.currentTimeMs + Math.round(input.delayMs);
    this.queue.insert({
      eventId: input.eventId,
      executeAtMs,
      priority: input.priority ?? 10,
      sequence: this.nextSequence++,
      label: input.label,
      callback: input.callback,
    });
    this.activeCount += 1;
    return executeAtMs;
  }

  public cancel(eventId: string): boolean {
    if (this.cancelled.has(eventId)) return false;
    this.cancelled.add(eventId);
    this.activeCount = Math.max(0, this.activeCount - 1);
    return true;
  }

  public advanceNext(): boolean {
    while (!this.queue.isEmpty()) {
      const next = this.queue.extract();
      if (!next) break;
      if (this.cancelled.has(next.eventId)) {
        this.cancelled.delete(next.eventId);
        continue;
      }
      this.activeCount = Math.max(0, this.activeCount - 1);
      if (next.executeAtMs > this.currentTimeMs) {
        this.currentTimeMs = next.executeAtMs;
      }
      next.callback();
      return true;
    }
    return false;
  }

  public advanceTo(targetTimeMs: number): number {
    if (!Number.isFinite(targetTimeMs) || targetTimeMs < this.currentTimeMs) {
      throw new Error(
        `Virtual clock cannot move backwards (${targetTimeMs} < ${this.currentTimeMs}).`,
      );
    }
    let executed = 0;
    while (!this.queue.isEmpty()) {
      const peek = this.queue.peek();
      if (!peek || peek.executeAtMs > targetTimeMs) break;
      if (executed >= this.maxExecutedPerAdvance) {
        throw new Error(
          `VirtualClockScheduler exceeded maxExecutedPerAdvance (${this.maxExecutedPerAdvance}); possible zero-delay loop.`,
        );
      }
      if (this.advanceNext()) executed += 1;
    }
    this.currentTimeMs = targetTimeMs;
    return executed;
  }

  public clear(): void {
    this.queue.clear();
    this.cancelled.clear();
    this.activeCount = 0;
  }
}
