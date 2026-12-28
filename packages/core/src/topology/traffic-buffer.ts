import type { TopologyTrafficEvent } from './contracts.js';
import { TOPOLOGY_LIMITS } from './contracts.js';

/**
 * Bounded visualization event buffer enforcing backpressure (`TOP-017`, `TOP-018`).
 * Dropping visual events NEVER drops authoritative synchronization operations or receipts.
 */
export class BoundedTrafficEventBuffer {
  private readonly maxSize: number;
  private readonly items: TopologyTrafficEvent[] = [];
  private readonly seenIds = new Set<string>();
  private droppedCount = 0;
  private paused = false;

  constructor(maxSize: number = TOPOLOGY_LIMITS.maxTrafficBufferSize) {
    if (!Number.isInteger(maxSize) || maxSize < 1 || maxSize > 2_000) {
      throw new Error(`Invalid traffic buffer maxSize (${maxSize}).`);
    }
    this.maxSize = maxSize;
  }

  public push(event: TopologyTrafficEvent): boolean {
    if (this.paused) {
      this.droppedCount += 1;
      return false;
    }
    if (this.seenIds.has(event.eventId)) {
      return false;
    }
    this.seenIds.add(event.eventId);
    this.items.unshift(event);

    while (this.items.length > this.maxSize) {
      const removed = this.items.pop();
      if (removed) {
        this.seenIds.delete(removed.eventId);
        this.droppedCount += 1;
      }
    }
    return true;
  }

  public list(): readonly TopologyTrafficEvent[] {
    return this.items;
  }

  public getDroppedCount(): number {
    return this.droppedCount;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    this.paused = false;
  }

  public clear(): void {
    this.items.length = 0;
    this.seenIds.clear();
  }
}
