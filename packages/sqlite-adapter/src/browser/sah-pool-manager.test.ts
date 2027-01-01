import { describe, expect, it, vi } from 'vitest';
import { LocalStorageError } from '@synclab/storage-contracts';
import {
  SAH_POOL_INITIAL_CAPACITY,
  SAH_POOL_MAX_CAPACITY,
  SahPoolManager,
  classifyPoolHealth,
  computeTargetPoolCapacity,
  isSahPoolFullError,
  type SahPoolUtilLike,
} from './sah-pool-manager.js';

function createFakePool(initialCapacity: number, initialFiles: number) {
  let capacity = initialCapacity;
  let files = initialFiles;
  const reserveCalls: number[] = [];

  const util: SahPoolUtilLike = {
    OpfsSAHPoolDb: class FakeDb {
      public readonly filename: string;
      constructor(filename: string) {
        this.filename = filename;
      }
    },
    getCapacity: () => capacity,
    getFileCount: () => files,
    getFileNames: () => Array.from({ length: files }, (_, i) => `/db-${i}.sqlite3`),
    async reserveMinimumCapacity(minCapacity: number) {
      reserveCalls.push(minCapacity);
      await Promise.resolve();
      if (minCapacity > capacity) {
        capacity = minCapacity;
      }
      return capacity;
    },
  };

  return {
    util,
    reserveCalls,
    getCapacity: () => capacity,
    setFiles: (count: number) => {
      files = count;
    },
  };
}

describe('SahPoolManager (Autonomous Storage Management)', () => {
  it('detects SAH pool exhaustion and journal allocation errors without false positives', () => {
    expect(
      isSahPoolFullError(
        new Error(
          'opfs-sahpool-synclab: Error: SAH pool is full. Cannot create file /synclab-acct-818d4084f20c71c-journal',
        ),
      ),
    ).toBe(true);
    expect(
      isSahPoolFullError(
        new Error('SQLITE_CANTOPEN: unable to open database file', {
          cause: new Error('SAH pool is full'),
        }),
      ),
    ).toBe(true);
    expect(isSahPoolFullError(new Error('Network timeout'))).toBe(false);
    expect(isSahPoolFullError(new Error('UNIQUE constraint failed'))).toBe(false);
  });

  it('classifies pool utilization thresholds accurately', () => {
    expect(classifyPoolHealth(6, 32, 8).healthState).toBe('ok');
    expect(classifyPoolHealth(24, 32, 8).healthState).toBe('high');
    expect(classifyPoolHealth(30, 32, 8).healthState).toBe('critical');
    expect(classifyPoolHealth(126, 128, 8).healthState).toBe('exhausted');
  });

  it('computes bounded growth targets and caps at SAH_POOL_MAX_CAPACITY', () => {
    expect(computeTargetPoolCapacity(6, 6, 8)).toBe(SAH_POOL_INITIAL_CAPACITY);
    expect(computeTargetPoolCapacity(32, 8, 8)).toBeNull();
    expect(computeTargetPoolCapacity(32, 26, 8)).toBe(48);
    expect(computeTargetPoolCapacity(SAH_POOL_MAX_CAPACITY, SAH_POOL_MAX_CAPACITY, 8)).toBeNull();
  });

  it('reproduces and fixes the legacy 6-slot full pool while preserving existing files', async () => {
    const manager = new SahPoolManager();
    const fake = createFakePool(6, 6);
    const install = vi.fn(async () => fake.util);

    const [u1, u2] = await Promise.all([
      manager.getOrInstall(install),
      manager.getOrInstall(install),
    ]);
    expect(u1).toBe(u2);
    expect(install).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledWith({
      name: 'opfs-sahpool-synclab',
      initialCapacity: SAH_POOL_INITIAL_CAPACITY,
      clearOnInit: false,
    });

    const diag = await manager.ensureHeadroom(u1, 8);
    expect(fake.reserveCalls).toEqual([SAH_POOL_INITIAL_CAPACITY]);
    expect(diag.poolCapacity).toBe(SAH_POOL_INITIAL_CAPACITY);
    expect(diag.occupiedFileSlots).toBe(6);
    expect(diag.availableFileSlots).toBe(SAH_POOL_INITIAL_CAPACITY - 6);
    expect(diag.lastExpandedAt).not.toBeNull();
    expect(diag.healthState).toBe('ok');
  });

  it('serializes concurrent capacity checks without redundant over-allocation', async () => {
    const manager = new SahPoolManager();
    const fake = createFakePool(32, 26);

    const [d1, d2] = await Promise.all([
      manager.ensureHeadroom(fake.util, 8),
      manager.ensureHeadroom(fake.util, 8),
    ]);
    expect(fake.reserveCalls).toEqual([48]);
    expect(d1.poolCapacity).toBe(48);
    expect(d2.poolCapacity).toBe(48);
  });

  it('auto-recovers once on safe/idempotent journal allocation failure and records recoveryAttempts', async () => {
    const manager = new SahPoolManager();
    const fake = createFakePool(32, 10);
    let attempts = 0;

    const value = await manager.runWithPoolRecovery(
      fake.util,
      { minFreeSlots: 4, safeToRetry: true },
      () => {
        attempts += 1;
        if (attempts === 1) {
          fake.setFiles(30);
          throw new Error('opfs-sahpool-synclab: SAH pool is full. Cannot create -journal');
        }
        return 'metadata-updated';
      },
    );

    expect(value).toBe('metadata-updated');
    expect(attempts).toBe(2);
    expect(fake.getCapacity()).toBe(48);
    expect(manager.getDiagnostics(fake.util)?.recoveryAttempts).toBe(1);
  });

  it('never replays non-idempotent operations automatically', async () => {
    const manager = new SahPoolManager();
    const fake = createFakePool(32, 10);
    let attempts = 0;

    await expect(
      manager.runWithPoolRecovery(fake.util, { minFreeSlots: 4, safeToRetry: false }, () => {
        attempts += 1;
        throw new Error('SAH pool is full');
      }),
    ).rejects.toThrow('SAH pool is full');
    expect(attempts).toBe(1);
  });

  it('throws typed SAH_POOL_EXHAUSTED when already at bounded maximum capacity', async () => {
    const manager = new SahPoolManager();
    const fake = createFakePool(SAH_POOL_MAX_CAPACITY, SAH_POOL_MAX_CAPACITY - 1);

    await expect(manager.ensureHeadroom(fake.util, 8)).rejects.toSatisfy((err: unknown) => {
      return err instanceof LocalStorageError && err.code === 'SAH_POOL_EXHAUSTED';
    });
  });
});
