import { LocalStorageError, type DatabaseLifecycleState } from '@synclab/storage-contracts';

const ALLOWED_TRANSITIONS: Readonly<
  Record<DatabaseLifecycleState, readonly DatabaseLifecycleState[]>
> = {
  uninitialized: ['opening', 'failed'],
  opening: ['migrating', 'ready', 'recovering', 'failed', 'closing'],
  migrating: ['ready', 'recovering', 'failed'],
  ready: ['closing', 'recovering', 'failed'],
  closing: ['closed', 'failed'],
  closed: ['opening'],
  recovering: ['ready', 'failed', 'closing'],
  failed: ['recovering', 'closing', 'closed'],
};

/**
 * Explicit lifecycle state machine preventing double-open, queries on closed handles,
 * and closing while a transaction is active (OFF-013).
 */
export class DatabaseLifecycleMachine {
  private state: DatabaseLifecycleState = 'uninitialized';
  private activeTransactions = 0;

  public getState(): DatabaseLifecycleState {
    return this.state;
  }

  public getActiveTransactions(): number {
    return this.activeTransactions;
  }

  public transition(next: DatabaseLifecycleState): void {
    if (this.state === next) return;
    if (next === 'closing' && this.activeTransactions > 0) {
      throw new LocalStorageError(
        'DATABASE_BUSY',
        'Cannot close database while a transaction is active.',
      );
    }
    const allowed = ALLOWED_TRANSITIONS[this.state];
    if (!allowed.includes(next)) {
      throw new LocalStorageError(
        'DATABASE_NOT_READY',
        `Invalid database lifecycle transition: ${this.state} -> ${next}.`,
      );
    }
    this.state = next;
  }

  public assertReady(): void {
    if (this.state !== 'ready') {
      throw new LocalStorageError(
        'DATABASE_NOT_READY',
        `Database is not ready (current state: ${this.state}).`,
      );
    }
  }

  public enterTransaction(): void {
    this.assertReady();
    this.activeTransactions += 1;
  }

  public exitTransaction(): void {
    if (this.activeTransactions > 0) this.activeTransactions -= 1;
  }
}
