import { LocalStorageError } from '@synclab/storage-contracts';

export const SAH_POOL_VFS_NAME = 'opfs-sahpool-synclab';
/** Initial capacity for fresh persisted pools (previously 6, which exhausted after ~2–3 DBs + journals). */
export const SAH_POOL_INITIAL_CAPACITY = 32;
/** Minimum free file slots reserved before opening a DB or running a journaled write/migration. */
export const SAH_POOL_MIN_FREE_SLOTS = 8;
/** Bounded expansion increment when free slots drop below threshold. */
export const SAH_POOL_GROWTH_STEP = 16;
/** Hard upper bound on synchronous access handles to avoid exhausting browser descriptor limits. */
export const SAH_POOL_MAX_CAPACITY = 128;
export const SAH_POOL_HIGH_UTILIZATION_PCT = 75;
export const SAH_POOL_CRITICAL_UTILIZATION_PCT = 90;

export type SahPoolHealthState = 'ok' | 'high' | 'critical' | 'exhausted';

export interface SahPoolUtilLike {
  readonly OpfsSAHPoolDb: new (filename: string) => unknown;
  getCapacity(): number;
  getFileCount(): number;
  getFileNames?(): string[];
  reserveMinimumCapacity(minCapacity: number): Promise<number>;
  addCapacity?(numEntries: number): Promise<number>;
}

export interface SahPoolDiagnostics {
  readonly vfsName: string;
  readonly poolCapacity: number;
  readonly occupiedFileSlots: number;
  readonly availableFileSlots: number;
  readonly utilizationPct: number;
  readonly safetyReserve: number;
  readonly maxCapacity: number;
  readonly healthState: SahPoolHealthState;
  readonly recoveryAttempts: number;
  readonly lastExpandedAt: string | null;
}

export function classifyPoolHealth(
  occupied: number,
  capacity: number,
  minFreeSlots = SAH_POOL_MIN_FREE_SLOTS,
): { readonly utilizationPct: number; readonly healthState: SahPoolHealthState } {
  const safeCap = Math.max(0, capacity);
  const safeOcc = Math.max(0, occupied);
  const available = Math.max(0, safeCap - safeOcc);
  const utilizationPct = safeCap > 0 ? Math.min(100, Math.round((safeOcc / safeCap) * 100)) : 100;

  if (safeCap === 0 || (available < minFreeSlots && safeCap >= SAH_POOL_MAX_CAPACITY)) {
    return { utilizationPct, healthState: 'exhausted' };
  }
  if (utilizationPct >= SAH_POOL_CRITICAL_UTILIZATION_PCT || available < minFreeSlots) {
    return { utilizationPct, healthState: 'critical' };
  }
  if (utilizationPct >= SAH_POOL_HIGH_UTILIZATION_PCT) {
    return { utilizationPct, healthState: 'high' };
  }
  return { utilizationPct, healthState: 'ok' };
}

/**
 * Detects OPFS SAH Pool exhaustion errors (`SAH pool is full`, `SQLITE_CANTOPEN`
 * on `-journal` files) without misclassifying unrelated errors.
 */
export function isSahPoolFullError(err: unknown): boolean {
  const parts: string[] = [];
  let cursor: unknown = err;
  for (let depth = 0; depth < 4 && cursor !== undefined && cursor !== null; depth += 1) {
    if (cursor instanceof Error) {
      parts.push(cursor.message);
      cursor = (cursor as { cause?: unknown }).cause;
    } else {
      parts.push(String(cursor));
      break;
    }
  }
  const combined = parts.join(' | ').toLowerCase();
  return (
    combined.includes('sah pool is full') ||
    (combined.includes('cannot create file') && combined.includes('-journal')) ||
    (combined.includes('opfs-sahpool') && combined.includes('full'))
  );
}

/**
 * Computes a bounded target pool capacity ensuring at least `minFreeSlots`
 * remain free (and never below `SAH_POOL_INITIAL_CAPACITY`), capped at
 * `SAH_POOL_MAX_CAPACITY`. Returns `null` when current capacity already suffices
 * or when the pool is already at the hard maximum.
 */
export function computeTargetPoolCapacity(
  currentCapacity: number,
  occupiedFiles: number,
  minFreeSlots: number,
  options?: {
    readonly initialCapacity?: number;
    readonly growthStep?: number;
    readonly maxCapacity?: number;
  },
): number | null {
  const initialCapacity = options?.initialCapacity ?? SAH_POOL_INITIAL_CAPACITY;
  const growthStep = options?.growthStep ?? SAH_POOL_GROWTH_STEP;
  const maxCapacity = options?.maxCapacity ?? SAH_POOL_MAX_CAPACITY;

  const neededForHeadroom = occupiedFiles + minFreeSlots;
  const minimumRequired = Math.max(initialCapacity, neededForHeadroom);
  if (currentCapacity >= minimumRequired) return null;
  if (currentCapacity >= maxCapacity) return null;

  const stepped = Math.max(minimumRequired, currentCapacity + growthStep);
  const target =
    currentCapacity < initialCapacity && neededForHeadroom <= initialCapacity
      ? initialCapacity
      : stepped;
  return Math.min(maxCapacity, target);
}

/**
 * Centralized, autonomous, serialized manager for the browser `opfs-sahpool` VFS.
 *
 * Guarantees:
 * - Always installs with `clearOnInit: false` — never clears existing local databases.
 * - Shares a single in-flight installation promise (Strict Mode & concurrent opens safe).
 * - Serializes capacity expansion to avoid concurrent over-allocation races.
 * - Bounds total SAH handles to `SAH_POOL_MAX_CAPACITY` (never unlimited).
 * - Performs bounded single-shot automatic recovery strictly for safe/idempotent ops.
 * - Never deletes database files or active rollback journals manually.
 */
export class SahPoolManager {
  private poolUtil: SahPoolUtilLike | null = null;
  private installPromise: Promise<SahPoolUtilLike> | null = null;
  private resizeChain: Promise<void> = Promise.resolve();
  private recoveryAttempts = 0;
  private lastExpandedAt: string | null = null;
  private readonly vfsName: string;
  private readonly initialCapacity: number;
  private readonly growthStep: number;
  private readonly maxCapacity: number;

  constructor(options?: {
    readonly vfsName?: string;
    readonly initialCapacity?: number;
    readonly growthStep?: number;
    readonly maxCapacity?: number;
  }) {
    this.vfsName = options?.vfsName ?? SAH_POOL_VFS_NAME;
    this.initialCapacity = options?.initialCapacity ?? SAH_POOL_INITIAL_CAPACITY;
    this.growthStep = options?.growthStep ?? SAH_POOL_GROWTH_STEP;
    this.maxCapacity = options?.maxCapacity ?? SAH_POOL_MAX_CAPACITY;
  }

  public async getOrInstall(
    install: (opts: {
      readonly name: string;
      readonly initialCapacity: number;
      readonly clearOnInit: false;
    }) => Promise<SahPoolUtilLike>,
  ): Promise<SahPoolUtilLike> {
    if (this.poolUtil) return this.poolUtil;
    if (!this.installPromise) {
      this.installPromise = install({
        name: this.vfsName,
        initialCapacity: this.initialCapacity,
        clearOnInit: false,
      })
        .then((util) => {
          this.poolUtil = util;
          return util;
        })
        .catch((err) => {
          this.installPromise = null;
          throw err;
        });
    }
    return this.installPromise;
  }

  public async ensureHeadroom(
    util: SahPoolUtilLike,
    minFreeSlots = SAH_POOL_MIN_FREE_SLOTS,
  ): Promise<SahPoolDiagnostics> {
    let result: SahPoolDiagnostics | null = null;

    const task = this.resizeChain.then(async () => {
      const currentCapacity = Number(util.getCapacity());
      const occupied = Number(util.getFileCount());
      const target = computeTargetPoolCapacity(currentCapacity, occupied, minFreeSlots, {
        initialCapacity: this.initialCapacity,
        growthStep: this.growthStep,
        maxCapacity: this.maxCapacity,
      });

      if (target !== null) {
        await util.reserveMinimumCapacity(target);
        this.lastExpandedAt = new Date().toISOString();
      }

      const finalCapacity = Number(util.getCapacity());
      const finalOccupied = Number(util.getFileCount());
      const finalAvailable = Math.max(0, finalCapacity - finalOccupied);

      if (finalAvailable < minFreeSlots) {
        throw new LocalStorageError(
          'SAH_POOL_EXHAUSTED',
          `Local database storage has reached its file allocation capacity (${finalOccupied}/${finalCapacity} slots used, max ${this.maxCapacity}). Existing local data has been preserved.`,
        );
      }

      const { utilizationPct, healthState } = classifyPoolHealth(
        finalOccupied,
        finalCapacity,
        minFreeSlots,
      );

      result = {
        vfsName: this.vfsName,
        poolCapacity: finalCapacity,
        occupiedFileSlots: finalOccupied,
        availableFileSlots: finalAvailable,
        utilizationPct,
        safetyReserve: minFreeSlots,
        maxCapacity: this.maxCapacity,
        healthState,
        recoveryAttempts: this.recoveryAttempts,
        lastExpandedAt: this.lastExpandedAt,
      };
    });

    this.resizeChain = task.catch(() => undefined);
    await task;
    if (!result) {
      throw new LocalStorageError(
        'SAH_POOL_EXHAUSTED',
        'Unable to verify local database file pool capacity.',
      );
    }
    return result;
  }

  /**
   * Executes a database operation with proactive headroom checks and bounded
   * single-shot automatic recovery strictly when `safeToRetry` is `true` and
   * the failure is confirmed SAH Pool exhaustion.
   */
  public async runWithPoolRecovery<T>(
    util: SahPoolUtilLike,
    options: {
      readonly minFreeSlots?: number;
      readonly safeToRetry: boolean;
    },
    operation: () => Promise<T> | T,
  ): Promise<T> {
    const minFreeSlots = options.minFreeSlots ?? SAH_POOL_MIN_FREE_SLOTS;
    await this.ensureHeadroom(util, minFreeSlots);
    try {
      return await operation();
    } catch (err) {
      if (!options.safeToRetry || !isSahPoolFullError(err)) {
        throw err;
      }
      this.recoveryAttempts += 1;
      await this.ensureHeadroom(util, minFreeSlots + 2);
      return await operation();
    }
  }

  public getDiagnostics(util?: SahPoolUtilLike | null): SahPoolDiagnostics | null {
    const active = util ?? this.poolUtil;
    if (!active) return null;
    const poolCapacity = Number(active.getCapacity());
    const occupiedFileSlots = Number(active.getFileCount());
    const availableFileSlots = Math.max(0, poolCapacity - occupiedFileSlots);
    const { utilizationPct, healthState } = classifyPoolHealth(
      occupiedFileSlots,
      poolCapacity,
      SAH_POOL_MIN_FREE_SLOTS,
    );
    return {
      vfsName: this.vfsName,
      poolCapacity,
      occupiedFileSlots,
      availableFileSlots,
      utilizationPct,
      safetyReserve: SAH_POOL_MIN_FREE_SLOTS,
      maxCapacity: this.maxCapacity,
      healthState,
      recoveryAttempts: this.recoveryAttempts,
      lastExpandedAt: this.lastExpandedAt,
    };
  }
}

export const sharedSahPoolManager = new SahPoolManager();
