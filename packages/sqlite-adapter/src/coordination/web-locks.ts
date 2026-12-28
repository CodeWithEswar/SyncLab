import { LocalStorageError } from '@synclab/storage-contracts';

/**
 * Coordinates single-writer ownership across browser tabs via the Web Locks API (OFF-014).
 * Never uses `localStorage` or `BroadcastChannel` as a lock.
 */
export async function acquireDatabaseExclusiveLock<T>(
  databaseId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const nav =
    typeof globalThis !== 'undefined' && 'navigator' in globalThis
      ? globalThis.navigator
      : undefined;
  const locks = nav && 'locks' in nav ? nav.locks : undefined;

  if (!locks || typeof locks.request !== 'function') {
    // Graceful single-tab execution when Web Locks API is unavailable.
    return fn();
  }

  const lockName = `synclab-db-write:${databaseId}`;
  return locks.request(lockName, { mode: 'exclusive', ifAvailable: true }, async (lock) => {
    if (!lock) {
      throw new LocalStorageError(
        'DATABASE_LOCK_UNAVAILABLE',
        'This database is currently open for writing in another tab.',
      );
    }
    return fn();
  });
}
