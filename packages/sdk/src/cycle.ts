import { z } from 'zod';
import type {
  SdkEventMap,
  SdkStorageAdapter,
  StorageScope,
  SdkTransportAdapter,
  CollectionDefinition,
  SdkEventType,
} from './contracts.js';
import type { SyncExecutionSummary } from './client.js';
import { SdkError, toSdkError } from './errors.js';

export type Notify = <T extends SdkEventType>(type: T, payload: SdkEventMap[T]) => void;
export type Mode = 'both' | 'push' | 'pull';
export interface Cycle {
  mode: Mode;
  signal: AbortSignal;
  batchSize: number;
  maxPages: number;
  emit: Notify;
}
export interface EngineStorage extends Pick<
  SdkStorageAdapter,
  | 'adapterId'
  | 'capabilities'
  | 'initialize'
  | 'dispose'
  | 'get'
  | 'list'
  | 'applyAtomicMutation'
  | 'listPendingOperations'
  | 'pendingCount'
  | 'getCheckpoint'
  | 'listConflicts'
  | 'resolveConflictRecord'
> {
  execute(input: Cycle): Promise<SyncExecutionSummary>;
}
export function checkSignal(signal: AbortSignal) {
  if (signal.aborted)
    throw new SdkError({
      code:
        signal.reason instanceof Error && signal.reason.name === 'TimeoutError'
          ? 'REQUEST_TIMEOUT'
          : 'OPERATION_CANCELLED',
      message: 'Execution interrupted. Check durable outcomes before retrying.',
    });
}
// Release waiters even when a user-supplied transport ignores AbortSignal.
// Storage commits are deliberately awaited to preserve transaction ordering.
export async function abortable<T>(signal: AbortSignal, task: Promise<T>): Promise<T> {
  let cancel: () => void = () => undefined;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
  });
  try {
    return await Promise.race([task, interrupted]);
  } catch (error) {
    checkSignal(signal);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
const payload = z.record(z.string(), z.unknown());
const row = z.object({
  collection: z.string(),
  id: z.string().min(1).max(128),
  revision: z.number().int().positive(),
  deleted: z.boolean(),
  updatedAt: z.iso.datetime({ offset: true }),
  data: payload,
});
const page = z.object({
  changes: z.array(row).max(500),
  nextCursor: z.string().min(1).max(1024),
  hasMore: z.boolean().optional(),
});
const outcome = z.object({
  operationId: z.string(),
  status: z.enum(['acknowledged', 'conflicted', 'rejected', 'outcome_unknown']),
  authoritativeRevision: z.number().int().positive().optional(),
  conflict: z
    .object({
      conflictId: z.string(),
      collection: z.string(),
      recordId: z.string(),
      localRevision: z.number().int(),
      remoteRevision: z.number().int(),
      localPayload: payload.nullable(),
      remotePayload: payload.nullable(),
      status: z.literal('open'),
      detectedAt: z.string(),
    })
    .optional(),
});
function invalid(): never {
  throw new SdkError({
    code: 'PROTOCOL_INCOMPATIBLE',
    message: 'Invalid synchronization response.',
  });
}
export async function executeAdapterCycle({
  storage,
  transport,
  scope,
  accessToken,
  collections,
  mode,
  signal,
  batchSize,
  maxPages,
  emit,
}: Cycle & {
  storage: SdkStorageAdapter;
  transport: SdkTransportAdapter;
  scope: StorageScope;
  accessToken: string | null;
  collections: ReadonlyMap<string, CollectionDefinition>;
}): Promise<SyncExecutionSummary> {
  const summary = {
    pushedCount: 0,
    acknowledgedCount: 0,
    conflictedCount: 0,
    rejectedCount: 0,
    unknownCount: 0,
    pulledCount: 0,
  };
  const ctx = { scope, accessToken, signal };
  if (mode !== 'pull') {
    const pending = (
      await (storage.listEligibleOperations?.(batchSize) ?? storage.listPendingOperations())
    )
      .filter((op) => op.status === 'pending_sync' || op.status === 'outcome_unknown')
      .slice(0, batchSize);
    if (pending.length) {
      const receipts = new Map<string, z.infer<typeof outcome>>();
      const send = [];
      for (const op of pending) {
        checkSignal(signal);
        if (op.status === 'outcome_unknown' && transport.lookupReceipt) {
          const found = await abortable(signal, transport.lookupReceipt(op.operationId, ctx)).catch(
            () => {
              checkSignal(signal);
              throw toSdkError(null, 'NETWORK_UNAVAILABLE');
            },
          );
          if (found) {
            const checked = outcome.safeParse(found);
            if (!checked.success || checked.data.operationId !== op.operationId) invalid();
            receipts.set(op.operationId, checked.data);
            continue;
          }
        }
        send.push(op);
      }
      checkSignal(signal);
      summary.pushedCount = send.length;
      try {
        if (send.length) {
          const response = z
            .array(outcome)
            .max(send.length)
            .safeParse(await abortable(signal, transport.push(send, ctx)));
          if (!response.success) invalid();
          for (const r of response.data) {
            if (receipts.has(r.operationId) || !send.some((op) => op.operationId === r.operationId))
              invalid();
            receipts.set(r.operationId, r);
          }
        }
        for (const op of pending) {
          const r = receipts.get(op.operationId);
          if (
            r?.status === 'conflicted' &&
            (!r.conflict ||
              r.conflict.collection !== op.collection ||
              r.conflict.recordId !== op.recordId)
          )
            invalid();
        }
      } catch (e) {
        for (const op of send)
          await storage.updateOperationStatus(op.operationId, 'outcome_unknown', true);
        checkSignal(signal);
        throw toSdkError(e, 'NETWORK_UNAVAILABLE');
      }
      for (const op of pending) {
        const r = receipts.get(op.operationId);
        const status = signal.aborted ? 'outcome_unknown' : (r?.status ?? 'outcome_unknown');
        if (status === 'conflicted' && r?.conflict) await storage.recordConflict(r.conflict);
        await storage.updateOperationStatus(op.operationId, status, send.includes(op));
        if (status === 'acknowledged') summary.acknowledgedCount++;
        else if (status === 'rejected') summary.rejectedCount++;
        else if (status === 'conflicted') {
          summary.conflictedCount++;
          if (r?.conflict) emit('conflict', r.conflict);
        } else summary.unknownCount++;
        emit('operation', {
          operationId: op.operationId,
          collection: op.collection,
          recordId: op.recordId,
          status,
        });
      }
    }
  }
  checkSignal(signal);
  let checkpoint = await storage.getCheckpoint();
  if (mode !== 'push') {
    for (let i = 0; i < maxPages; i++) {
      checkSignal(signal);
      const parsed = page.safeParse(
        await abortable(signal, transport.pull(checkpoint, ctx)).catch((e) => {
          checkSignal(signal);
          throw toSdkError(e, 'NETWORK_UNAVAILABLE');
        }),
      );
      checkSignal(signal);
      if (!parsed.success) invalid();
      const { changes, nextCursor, hasMore } = parsed.data;
      if (
        changes.length > batchSize ||
        (hasMore && !changes.length) ||
        ((hasMore || changes.length) && nextCursor === checkpoint)
      )
        invalid();
      for (const change of changes) {
        const def = collections.get(change.collection);
        const validated = def?.schema.safeParse(change.data);
        if (!def || (!change.deleted && (!validated?.success || validated.data.id !== change.id)))
          throw toSdkError(null, 'SCHEMA_INCOMPATIBLE');
        change.data = change.deleted ? {} : (validated?.data ?? {});
      }
      if (storage.applyPage) await storage.applyPage(changes, nextCursor, checkpoint);
      else if (changes.length) throw toSdkError(null, 'STORAGE_CAPABILITY_MISSING');
      else await storage.setCheckpoint(nextCursor);
      checkpoint = nextCursor;
      summary.pulledCount += changes.length;
      for (const { collection, id } of changes) emit('change', { collection, recordId: id });
      if (!hasMore) break;
    }
  }
  return { ...summary, checkpoint };
}
