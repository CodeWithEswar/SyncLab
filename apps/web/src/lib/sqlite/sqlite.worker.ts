import { z } from 'zod';
import {
  LocalStorageError,
  localDatabaseScopeSchema,
  serializeLocalStorageError,
  workerRequestSchema,
  type WorkerResponse,
} from '@synclab/storage-contracts';
import { BrowserSqliteSession } from '@synclab/sqlite-adapter/browser';

const openPayloadSchema = z
  .object({
    allowMemoryFallback: z.boolean().default(false),
    scope: localDatabaseScopeSchema.optional(),
  })
  .strict();

const listTableRowsPayloadSchema = z
  .object({
    tableName: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
    limit: z.number().int().min(1).max(200).default(25),
    offset: z.number().int().min(0).default(0),
  })
  .strict();

const verifyIntegrityPayloadSchema = z
  .object({
    mode: z.enum(['quick', 'full']).default('quick'),
  })
  .strict();

const passphrasePayloadSchema = z
  .object({
    passphrase: z.string().min(1).max(256),
  })
  .strict();

const rotatePassphrasePayloadSchema = z
  .object({
    currentPassphrase: z.string().min(1).max(256),
    newPassphrase: z.string().min(10).max(256),
  })
  .strict();

let activeSession: BrowserSqliteSession | null = null;
let releaseLockFn: (() => void) | null = null;

function post(response: WorkerResponse): void {
  self.postMessage(response);
}

function closeActiveSession(): void {
  try {
    activeSession?.close();
  } catch {
    // Ignore close errors while tearing down.
  } finally {
    activeSession = null;
    releaseLockFn?.();
    releaseLockFn = null;
  }
}

async function acquireSessionLock(databaseId: string): Promise<() => void> {
  if (typeof navigator === 'undefined' || !navigator.locks?.request) {
    return () => undefined;
  }
  return new Promise<() => void>((resolve, reject) => {
    void navigator.locks.request(
      `synclab-db-write:${databaseId}`,
      { mode: 'exclusive', ifAvailable: true },
      (lock) => {
        if (!lock) {
          reject(
            new LocalStorageError(
              'DATABASE_LOCK_UNAVAILABLE',
              'This database is currently open for writing in another tab.',
            ),
          );
          return Promise.resolve();
        }
        return new Promise<void>((release) => {
          resolve(release);
        });
      },
    );
  });
}

async function handleAction(databaseId: string, action: string, rawPayload: unknown) {
  switch (action) {
    case 'open': {
      const payload = openPayloadSchema.parse(rawPayload ?? {});
      if (activeSession && activeSession.databaseId === databaseId) {
        return {
          persistenceMode: activeSession.persistenceMode,
          poolUtilActive: activeSession.poolUtilActive,
          diagnostics: activeSession.getDiagnostics(),
          schema: activeSession.inspectSchema(),
        };
      }
      closeActiveSession();
      const release = await acquireSessionLock(databaseId);
      try {
        const session = await BrowserSqliteSession.open({
          databaseId,
          allowMemoryFallback: payload.allowMemoryFallback,
          ...(payload.scope ? { scope: payload.scope } : {}),
        });
        activeSession = session;
        releaseLockFn = release;
        return {
          persistenceMode: session.persistenceMode,
          poolUtilActive: session.poolUtilActive,
          diagnostics: session.getDiagnostics(),
          schema: session.inspectSchema(),
        };
      } catch (err) {
        release();
        throw err;
      }
    }
    case 'close': {
      closeActiveSession();
      return { closed: true };
    }
    case 'getDiagnostics': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      return activeSession.getDiagnostics();
    }
    case 'inspectSchema': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      return activeSession.inspectSchema();
    }
    case 'getTableCounts': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      return activeSession.getTableCounts();
    }
    case 'listTableRows': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = listTableRowsPayloadSchema.parse(rawPayload);
      return activeSession.listTableRowsDecrypted(
        payload.tableName,
        payload.limit,
        payload.offset,
      );
    }
    case 'getEncryptionStatus': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      return activeSession.getEncryptionStatus();
    }
    case 'enableEncryption': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = passphrasePayloadSchema.parse(rawPayload);
      return activeSession.enableEncryption(payload.passphrase);
    }
    case 'unlockEncryption': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = passphrasePayloadSchema.parse(rawPayload);
      return activeSession.unlockEncryption(payload.passphrase);
    }
    case 'lockEncryption': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      return activeSession.lockEncryption();
    }
    case 'rotateEncryptionPassphrase': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = rotatePassphrasePayloadSchema.parse(rawPayload);
      return activeSession.rotateEncryptionPassphrase(
        payload.currentPassphrase,
        payload.newPassphrase,
      );
    }
    case 'disableEncryption': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = passphrasePayloadSchema.parse(rawPayload);
      return activeSession.disableEncryption(payload.passphrase);
    }
    case 'verifyIntegrity': {
      if (!activeSession || activeSession.databaseId !== databaseId) {
        throw new LocalStorageError('DATABASE_NOT_READY', 'Database session is not open.');
      }
      const payload = verifyIntegrityPayloadSchema.parse(rawPayload ?? {});
      return activeSession.verifyIntegrity(payload.mode);
    }
    default:
      throw new LocalStorageError(
        'DATABASE_NOT_READY',
        `Unsupported browser worker action: ${action}`,
      );
  }
}

self.onmessage = async (event: MessageEvent<unknown>) => {
  const parsed = workerRequestSchema.safeParse(event.data);
  if (!parsed.success) {
    const reqId =
      typeof event.data === 'object' && event.data !== null && 'requestId' in event.data
        ? String((event.data as { requestId: unknown }).requestId)
        : 'unknown';
    post({
      requestId: reqId,
      success: false,
      error: {
        code: 'DATABASE_SCOPE_MISMATCH',
        disposition: 'non-retryable',
        message: 'Invalid worker protocol request.',
      },
    });
    return;
  }

  const req = parsed.data;
  try {
    const data = await handleAction(req.databaseId, req.action, req.payload);
    post({ requestId: req.requestId, success: true, data });
  } catch (err) {
    post({
      requestId: req.requestId,
      success: false,
      error: serializeLocalStorageError(err),
    });
  }
};
