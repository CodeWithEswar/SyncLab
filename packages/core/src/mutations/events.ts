import type { MutationEvent } from './types.js';

export type MutationEventListener = (event: MutationEvent) => void;

const DEFAULT_MAX_LISTENERS = 100;

/**
 * Bounded post-commit reactive event bus (MUT-012, MUT-022, MUT-023).
 * Listener exceptions never roll back or misrepresent a committed database mutation.
 */
export class MutationEventBus {
  private readonly listeners = new Set<MutationEventListener>();

  public subscribe(listener: MutationEventListener): () => void {
    if (this.listeners.size >= DEFAULT_MAX_LISTENERS) {
      throw new Error(`Maximum mutation event listeners (${DEFAULT_MAX_LISTENERS}) exceeded.`);
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(event: MutationEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors from committed mutation outcomes.
      }
    }
  }

  public clear(): void {
    this.listeners.clear();
  }

  public getListenerCount(): number {
    return this.listeners.size;
  }
}
