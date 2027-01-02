import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoundedWorkerScheduler, type WorkerPortLike } from '@synclab/sqlite-adapter';
import {
  LocalStorageError,
  type IntegrityCheckResult,
  type LocalDatabaseScope,
  type LocalDiagnosticsSnapshot,
  type LocalEncryptionStatus,
  type LocalSchemaInfo,
  type PersistenceMode,
  type TableRowsPage,
} from '@synclab/storage-contracts';

export type LocalDbSessionStatus =
  'idle' | 'initializing' | 'ready' | 'unsupported' | 'locked' | 'failed';

export interface LocalDbOpenResponse {
  readonly persistenceMode: PersistenceMode;
  readonly poolUtilActive: boolean;
  readonly diagnostics: LocalDiagnosticsSnapshot;
  readonly schema: LocalSchemaInfo;
}

export interface UseLocalDatabaseOptions {
  readonly databaseId: string;
  readonly scope: LocalDatabaseScope;
  /** Automatically open when the browser supports Worker + WASM + OPFS. */
  readonly autoOpen?: boolean;
  /** Called right after opening succeeds so origin storage estimates can refresh. */
  readonly onOpened?: () => void;
}

export interface UseLocalDatabaseResult {
  readonly status: LocalDbSessionStatus;
  readonly persistenceMode: PersistenceMode | null;
  readonly diagnostics: LocalDiagnosticsSnapshot | null;
  readonly schema: LocalSchemaInfo | null;
  readonly tableCounts: Readonly<Record<string, number>> | null;
  readonly lastIntegrityCheck: IntegrityCheckResult | null;
  readonly encryption: LocalEncryptionStatus | null;
  readonly errorMessage: string | null;
  readonly errorCode: string | null;
  readonly openDatabase: (allowMemoryFallback?: boolean) => Promise<void>;
  readonly refreshDiagnostics: () => Promise<void>;
  readonly runIntegrityCheck: (mode?: 'quick' | 'full') => Promise<IntegrityCheckResult | null>;
  readonly loadTableRows: (
    tableName: string,
    limit?: number,
    offset?: number,
  ) => Promise<TableRowsPage | null>;
  readonly enableEncryption: (passphrase: string) => Promise<LocalEncryptionStatus>;
  readonly unlockEncryption: (passphrase: string) => Promise<LocalEncryptionStatus>;
  readonly lockEncryption: () => Promise<LocalEncryptionStatus>;
  readonly rotateEncryptionPassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
  ) => Promise<LocalEncryptionStatus>;
  readonly disableEncryption: (passphrase: string) => Promise<LocalEncryptionStatus>;
}

/**
 * Manages a dedicated background Web Worker owning a single `BrowserSqliteSession`
 * (`opfs-sahpool` + Web Locks) per `(accountId, workspaceId, projectId, deviceId)`.
 * Cleanly closes handles and terminates the Worker on scope changes or unmount.
 */
export function useLocalDatabase(options: UseLocalDatabaseOptions): UseLocalDatabaseResult {
  const { databaseId, scope, autoOpen = false, onOpened } = options;

  const schedulerRef = useRef<BoundedWorkerScheduler | null>(null);
  const activeDbIdRef = useRef<string | null>(null);
  const openInFlightRef = useRef<Promise<void> | null>(null);
  const openGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;

  const [status, setStatus] = useState<LocalDbSessionStatus>('idle');
  const statusRef = useRef<LocalDbSessionStatus>('idle');
  statusRef.current = status;
  const [persistenceMode, setPersistenceMode] = useState<PersistenceMode | null>(null);
  const [diagnostics, setDiagnostics] = useState<LocalDiagnosticsSnapshot | null>(null);
  const [schema, setSchema] = useState<LocalSchemaInfo | null>(null);
  const [tableCounts, setTableCounts] = useState<Readonly<Record<string, number>> | null>(null);
  const [lastIntegrityCheck, setLastIntegrityCheck] = useState<IntegrityCheckResult | null>(null);
  const [encryption, setEncryption] = useState<LocalEncryptionStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const resetScheduler = useCallback(() => {
    try {
      schedulerRef.current?.terminate('Resetting SQLite worker.');
    } catch {
      // Ignore termination errors.
    }
    schedulerRef.current = null;
    activeDbIdRef.current = null;
  }, []);

  const ensureScheduler = useCallback((): BoundedWorkerScheduler | null => {
    if (typeof Worker !== 'function') return null;
    if (schedulerRef.current) return schedulerRef.current;
    try {
      const worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), {
        type: 'module',
      });
      const scheduler = new BoundedWorkerScheduler(worker as unknown as WorkerPortLike, {
        requestTimeoutMs: 25_000,
      });
      schedulerRef.current = scheduler;
      return scheduler;
    } catch {
      return null;
    }
  }, []);

  const openDatabase = useCallback(
    async (allowMemoryFallback = false): Promise<void> => {
      if (openInFlightRef.current) {
        return openInFlightRef.current;
      }

      if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') {
        setStatus('unsupported');
        setErrorCode('STORAGE_UNSUPPORTED');
        setErrorMessage('This browser environment does not support Web Workers and WebAssembly.');
        return;
      }

      // Always recycle a dead scheduler before retrying so clicking "Retry DB" recovers cleanly.
      if (statusRef.current === 'failed' || statusRef.current === 'locked') {
        resetScheduler();
      }

      const scheduler = ensureScheduler();
      if (!scheduler) {
        setStatus('failed');
        setErrorCode('WORKER_INITIALIZATION_FAILED');
        setErrorMessage('Unable to start the background SQLite Web Worker.');
        return;
      }

      const generation = openGenerationRef.current + 1;
      openGenerationRef.current = generation;

      setStatus('initializing');
      setErrorMessage(null);
      setErrorCode(null);

      const task = (async () => {
        try {
          const res = await scheduler.send<LocalDbOpenResponse>(databaseId, 'open', {
            allowMemoryFallback,
            scope,
          });
          if (
            !mountedRef.current ||
            schedulerRef.current !== scheduler ||
            openGenerationRef.current !== generation
          ) {
            return;
          }
          activeDbIdRef.current = databaseId;
          setPersistenceMode(res.persistenceMode);
          setDiagnostics(res.diagnostics);
          setSchema(res.schema);
          setLastIntegrityCheck(res.diagnostics.lastIntegrityCheck);
          setEncryption(res.diagnostics.encryption ?? null);
          setStatus('ready');

          const counts = await scheduler.send<Record<string, number>>(
            databaseId,
            'getTableCounts',
            {},
          );
          if (
            !mountedRef.current ||
            schedulerRef.current !== scheduler ||
            openGenerationRef.current !== generation
          ) {
            return;
          }
          setTableCounts(counts);
          onOpenedRef.current?.();
        } catch (err) {
          if (
            !mountedRef.current ||
            schedulerRef.current !== scheduler ||
            openGenerationRef.current !== generation
          ) {
            return;
          }
          const code = err instanceof LocalStorageError ? err.code : 'DATABASE_OPEN_FAILED';
          const message =
            err instanceof Error ? err.message : 'Unable to open browser SQLite database.';
          if (
            code === 'WORKER_TERMINATED' ||
            code === 'WORKER_INITIALIZATION_FAILED' ||
            code === 'WASM_INITIALIZATION_FAILED' ||
            code === 'SAH_POOL_EXHAUSTED' ||
            code === 'DATABASE_OPEN_FAILED' ||
            code === 'DATABASE_LOCK_UNAVAILABLE'
          ) {
            resetScheduler();
          }
          setErrorCode(code);
          setErrorMessage(message);
          setStatus(code === 'DATABASE_LOCK_UNAVAILABLE' ? 'locked' : 'failed');
        } finally {
          if (openGenerationRef.current === generation) {
            openInFlightRef.current = null;
          }
        }
      })();

      openInFlightRef.current = task;
      return task;
    },
    [databaseId, ensureScheduler, resetScheduler, scope],
  );

  const refreshDiagnostics = useCallback(async () => {
    const scheduler = schedulerRef.current;
    if (!scheduler || activeDbIdRef.current !== databaseId) return;
    try {
      const [nextDiag, nextSchema, nextCounts] = await Promise.all([
        scheduler.send<LocalDiagnosticsSnapshot>(databaseId, 'getDiagnostics', {}),
        scheduler.send<LocalSchemaInfo>(databaseId, 'inspectSchema', {}),
        scheduler.send<Record<string, number>>(databaseId, 'getTableCounts', {}),
      ]);
      setDiagnostics(nextDiag);
      setSchema(nextSchema);
      setTableCounts(nextCounts);
      setLastIntegrityCheck(nextDiag.lastIntegrityCheck);
      setEncryption(nextDiag.encryption ?? null);
    } catch {
      // Preserve last valid diagnostics snapshot on transient refresh failure.
    }
  }, [databaseId]);

  const runIntegrityCheck = useCallback(
    async (mode: 'quick' | 'full' = 'quick'): Promise<IntegrityCheckResult | null> => {
      const scheduler = schedulerRef.current;
      if (!scheduler || activeDbIdRef.current !== databaseId) return null;
      const result = await scheduler.send<IntegrityCheckResult>(databaseId, 'verifyIntegrity', {
        mode,
      });
      setLastIntegrityCheck(result);
      return result;
    },
    [databaseId],
  );

  const loadTableRows = useCallback(
    async (tableName: string, limit = 25, offset = 0): Promise<TableRowsPage | null> => {
      const scheduler = schedulerRef.current;
      if (!scheduler || activeDbIdRef.current !== databaseId) return null;
      return scheduler.send<TableRowsPage>(databaseId, 'listTableRows', {
        tableName,
        limit,
        offset,
      });
    },
    [databaseId],
  );

  const requireReadyScheduler = useCallback((): BoundedWorkerScheduler => {
    const scheduler = schedulerRef.current;
    if (!scheduler || activeDbIdRef.current !== databaseId) {
      throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
    }
    return scheduler;
  }, [databaseId]);

  const enableEncryption = useCallback(
    async (passphrase: string): Promise<LocalEncryptionStatus> => {
      const scheduler = requireReadyScheduler();
      const next = await scheduler.send<LocalEncryptionStatus>(databaseId, 'enableEncryption', {
        passphrase,
      });
      setEncryption(next);
      await refreshDiagnostics();
      return next;
    },
    [databaseId, refreshDiagnostics, requireReadyScheduler],
  );

  const unlockEncryption = useCallback(
    async (passphrase: string): Promise<LocalEncryptionStatus> => {
      const scheduler = requireReadyScheduler();
      const next = await scheduler.send<LocalEncryptionStatus>(databaseId, 'unlockEncryption', {
        passphrase,
      });
      setEncryption(next);
      await refreshDiagnostics();
      return next;
    },
    [databaseId, refreshDiagnostics, requireReadyScheduler],
  );

  const lockEncryption = useCallback(async (): Promise<LocalEncryptionStatus> => {
    const scheduler = requireReadyScheduler();
    const next = await scheduler.send<LocalEncryptionStatus>(databaseId, 'lockEncryption', {});
    setEncryption(next);
    await refreshDiagnostics();
    return next;
  }, [databaseId, refreshDiagnostics, requireReadyScheduler]);

  const rotateEncryptionPassphrase = useCallback(
    async (currentPassphrase: string, newPassphrase: string): Promise<LocalEncryptionStatus> => {
      const scheduler = requireReadyScheduler();
      const next = await scheduler.send<LocalEncryptionStatus>(
        databaseId,
        'rotateEncryptionPassphrase',
        { currentPassphrase, newPassphrase },
      );
      setEncryption(next);
      await refreshDiagnostics();
      return next;
    },
    [databaseId, refreshDiagnostics, requireReadyScheduler],
  );

  const disableEncryption = useCallback(
    async (passphrase: string): Promise<LocalEncryptionStatus> => {
      const scheduler = requireReadyScheduler();
      const next = await scheduler.send<LocalEncryptionStatus>(databaseId, 'disableEncryption', {
        passphrase,
      });
      setEncryption(next);
      await refreshDiagnostics();
      return next;
    },
    [databaseId, refreshDiagnostics, requireReadyScheduler],
  );

  // Invalidate even an in-flight open before it can publish another replica's diagnostics.
  const requestedId = useRef(databaseId);
  useEffect(() => {
    if (requestedId.current === databaseId) return;
    requestedId.current = databaseId;
    openGenerationRef.current += 1;
    openInFlightRef.current = null;
    resetScheduler();
    activeDbIdRef.current = null;
    setStatus('idle');
    setPersistenceMode(null);
    setDiagnostics(null);
    setSchema(null);
    setTableCounts(null);
    setLastIntegrityCheck(null);
    setEncryption(null);
    setErrorCode(null);
    setErrorMessage(null);
  }, [databaseId, resetScheduler]);

  // Terminate Worker cleanly on unmount (StrictMode safe).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      resetScheduler();
    };
  }, [resetScheduler]);

  // Optional auto-open strictly when browser supports durable OPFS (`allowMemoryFallback: false`).
  useEffect(() => {
    if (!autoOpen) return;
    if (status !== 'idle') return;
    const hasOpfs =
      typeof Worker === 'function' &&
      typeof WebAssembly === 'object' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.storage?.getDirectory === 'function';
    if (!hasOpfs) return;
    void openDatabase(false);
  }, [autoOpen, openDatabase, status]);

  return useMemo(
    () => ({
      status,
      persistenceMode,
      diagnostics,
      schema,
      tableCounts,
      lastIntegrityCheck,
      encryption,
      errorMessage,
      errorCode,
      openDatabase,
      refreshDiagnostics,
      runIntegrityCheck,
      loadTableRows,
      enableEncryption,
      unlockEncryption,
      lockEncryption,
      rotateEncryptionPassphrase,
      disableEncryption,
    }),
    [
      diagnostics,
      disableEncryption,
      enableEncryption,
      encryption,
      errorCode,
      errorMessage,
      lastIntegrityCheck,
      loadTableRows,
      lockEncryption,
      openDatabase,
      persistenceMode,
      refreshDiagnostics,
      rotateEncryptionPassphrase,
      runIntegrityCheck,
      schema,
      status,
      tableCounts,
      unlockEncryption,
    ],
  );
}
