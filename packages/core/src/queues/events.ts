import type { QueueEventNotification } from './contracts.js';

export type QueueEventListener = (event: QueueEventNotification) => void;

/**
 * Post-commit reactive event bus for queue snapshots and studio views (QUE-026).
 */
export class QueueEventBus {
  private readonly listeners = new Set<QueueEventListener>();

  public subscribe(listener: QueueEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(event: QueueEventNotification): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public get subscriberCount(): number {
    return this.listeners.size;
  }
}
