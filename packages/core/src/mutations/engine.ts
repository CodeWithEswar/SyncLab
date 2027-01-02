import { DEFAULT_PROTOCOL_LIMITS, canonicalizeJson, measureEncodedBytes } from '@synclab/protocol';
import type { LocalRecord } from '@synclab/storage-contracts';
import { MutationEventBus } from './events.js';
import { buildImmutableOperation } from './operation-factory.js';
import { evaluateLocalMutationPolicy } from './policy.js';
import { validatePayloadAgainstSchema } from './schema-validator.js';
import type {
  FaultInjectionPoint,
  LocalMutationStore,
  MutationCommand,
  MutationContext,
  MutationError,
  MutationEvent,
  MutationPolicyContext,
  MutationResult,
  OutcomeVerification,
} from './types.js';

class InternalRejection extends Error {
  constructor(public readonly mutationError: MutationError) {
    super(mutationError.message);
  }
}

export interface ExecuteMutationOptions {
  readonly policy: MutationPolicyContext;
  /** Compare the authoritative shadow inside the transaction before rebasing. */
  readonly resolution?: { conflictId: string; serverRevision: number };
  /** Optional backpressure hook invoked before writing a new outbox entry (QUE-019). */
  readonly checkQueueCapacity?: (incomingEnvelopeBytes: number) => MutationError | null;
  /** Isolated test-only fault injection hook — never set in production. */
  readonly faultInjection?: FaultInjectionPoint;
}

/**
 * Framework-independent Atomic Local Mutation Engine (MUT-001..MUT-027).
 * Commits local record/tombstone, version history snapshot, sequence counter,
 * and immutable outbox operation inside ONE single transaction boundary.
 */
export class LocalMutationEngine {
  public readonly events = new MutationEventBus();

  constructor(private readonly store: LocalMutationStore) {}

  public async execute(
    context: MutationContext,
    command: MutationCommand,
    options: ExecuteMutationOptions,
  ): Promise<MutationResult> {
    // 1. Verify database scope matches caller context (MUT-009).
    const dbScope = this.store.getScopeContext();
    if (
      dbScope.accountId !== context.accountId ||
      dbScope.workspaceId !== context.workspaceId ||
      dbScope.projectId !== context.projectId ||
      dbScope.deviceId !== context.deviceId ||
      dbScope.isGuest !== context.isGuest
    ) {
      return {
        status: 'rejected',
        operationId: command.operationId,
        error: {
          code: 'DATABASE_SCOPE_MISMATCH',
          message: 'Mutation context does not match the active local database scope.',
        },
      };
    }

    // 2. Enforce local authorization policy reusing @synclab/permissions (MUT-010).
    const authErr = evaluateLocalMutationPolicy(command, options.policy);
    if (authErr) {
      return { status: 'rejected', operationId: command.operationId, error: authErr };
    }

    // 3. Enforce payload byte & canonical safety before opening transaction.
    if (command.type !== 'delete') {
      try {
        const canonical = canonicalizeJson(command.payload, DEFAULT_PROTOCOL_LIMITS);
        if (measureEncodedBytes(canonical) > DEFAULT_PROTOCOL_LIMITS.maxOperationBytes) {
          return {
            status: 'rejected',
            operationId: command.operationId,
            error: {
              code: 'PAYLOAD_LIMIT_EXCEEDED',
              message: `Payload exceeds maximum allowed size (${DEFAULT_PROTOCOL_LIMITS.maxOperationBytes} bytes).`,
            },
          };
        }
      } catch (err) {
        return {
          status: 'rejected',
          operationId: command.operationId,
          error: {
            code: 'MUTATION_INVALID',
            message: err instanceof Error ? err.message : 'Invalid mutation payload.',
          },
        };
      }
    }

    // 4. Pre-build immutable protocol envelope & SHA-256 fingerprint outside the DB lock (MUT-024).
    const now = new Date().toISOString();
    const snapshotRecord = this.store.getRecord(command.recordId);
    let built;
    try {
      const base =
        options.resolution && snapshotRecord
          ? { ...snapshotRecord, serverRevision: options.resolution.serverRevision }
          : snapshotRecord;
      built = await buildImmutableOperation(context, command, base, now);
    } catch (err) {
      return {
        status: 'rejected',
        operationId: command.operationId,
        error: {
          code: 'MUTATION_INVALID',
          message: err instanceof Error ? err.message : 'Unable to construct protocol envelope.',
        },
      };
    }

    // 5. Execute all state checks + writes atomically inside ONE transaction (MUT-002, MUT-003).
    const eventsToEmit: MutationEvent[] = [];
    let txResult: {
      deduplicated: boolean;
      localRevision: number;
      localSequence: number;
      record: LocalRecord;
    };

    try {
      txResult = this.store.runAtomic(
        (tx) => {
          // 5a. Duplicate operation ID protection.
          const existingOp = tx.getOutboxEntry(command.operationId);
          if (existingOp) {
            if (existingOp.fingerprint !== built.fingerprint) {
              throw new InternalRejection({
                code: 'OPERATION_ID_REUSED',
                message: 'operationId was already used with different mutation semantics.',
              });
            }
            const currentRec = tx.getRecord(command.recordId);
            if (!currentRec) {
              throw new InternalRejection({
                code: 'MUTATION_OUTCOME_UNKNOWN',
                message: 'Duplicate operation exists but target record is missing.',
              });
            }
            return {
              deduplicated: true,
              localRevision: existingOp.resultLocalRevision,
              localSequence: existingOp.localSequence,
              record: currentRec,
            };
          }

          // 5a-2. Optional backpressure enforcement before writing new outbox entry (QUE-019).
          if (options.checkQueueCapacity) {
            const capErr = options.checkQueueCapacity(measureEncodedBytes(built.canonicalEnvelope));
            if (capErr) throw new InternalRejection(capErr);
          }

          // 5b. Collection & schema check inside transaction.
          const collection = tx.getCollection(command.collectionId);
          if (!collection) {
            throw new InternalRejection({
              code: 'COLLECTION_NOT_FOUND',
              message: 'Target collection does not exist in this local database.',
            });
          }
          if (command.schemaVersion !== collection.schemaVersion) {
            throw new InternalRejection({
              code: 'SCHEMA_VERSION_UNSUPPORTED',
              message: `Expected collection schema version ${collection.schemaVersion}, got ${command.schemaVersion}.`,
            });
          }
          if (command.type !== 'delete') {
            const schemaErr = validatePayloadAgainstSchema(
              command.payload,
              collection.schemaDefinition,
            );
            if (schemaErr) throw new InternalRejection(schemaErr);
          }

          // 5c. Current record & expected localRevision check (no TOCTOU races).
          const current = tx.getRecord(command.recordId);
          let nextRecord: LocalRecord;
          let changeType: 'insert' | 'update' | 'delete';
          let eventType: 'record.created' | 'record.updated' | 'record.deleted';
          // A pulled operation belongs to the remote replica. Only locally queued
          // operations can participate in this replica's dependency graph.
          let predecessorOperationId =
            current?.lastOperationId && tx.getOutboxEntry(current.lastOperationId)
              ? current.lastOperationId
              : null;
          if (
            current &&
            (current.collectionId !== command.collectionId ||
              current.serverRevision !== snapshotRecord?.serverRevision)
          ) {
            throw new InternalRejection({
              code: 'LOCAL_REVISION_MISMATCH',
              message: 'Record scope or authoritative revision changed.',
            });
          }

          if (command.type === 'create') {
            if (current) {
              throw new InternalRejection({
                code: 'RECORD_ALREADY_EXISTS',
                message: 'A record with this identifier already exists.',
              });
            }
            nextRecord = {
              id: command.recordId,
              collectionId: command.collectionId,
              payload: command.payload,
              localRevision: 1,
              serverRevision: 0,
              schemaVersion: command.schemaVersion,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              lastOperationId: command.operationId,
            };
            changeType = 'insert';
            eventType = 'record.created';
          } else if (command.type === 'update') {
            if (!current) {
              throw new InternalRejection({
                code: 'RECORD_NOT_FOUND',
                message: 'Target record does not exist.',
              });
            }
            if (current.collectionId !== command.collectionId) {
              throw new InternalRejection({
                code: 'DATABASE_SCOPE_MISMATCH',
                message: 'Record does not belong to the specified collection.',
              });
            }
            if (current.deletedAt !== null) {
              throw new InternalRejection({
                code: 'RECORD_DELETED',
                message: 'Cannot update a tombstoned record.',
              });
            }
            if (current.localRevision !== command.expectedLocalRevision) {
              throw new InternalRejection({
                code: 'LOCAL_REVISION_MISMATCH',
                message: `Expected localRevision ${command.expectedLocalRevision}, found ${current.localRevision}.`,
              });
            }
            nextRecord = {
              ...current,
              payload: command.payload,
              localRevision: current.localRevision + 1,
              schemaVersion: command.schemaVersion,
              updatedAt: now,
              lastOperationId: command.operationId,
            };
            changeType = 'update';
            eventType = 'record.updated';
          } else {
            if (!current) {
              throw new InternalRejection({
                code: 'RECORD_NOT_FOUND',
                message: 'Target record does not exist.',
              });
            }
            if (current.collectionId !== command.collectionId) {
              throw new InternalRejection({
                code: 'DATABASE_SCOPE_MISMATCH',
                message: 'Record does not belong to the specified collection.',
              });
            }
            if (current.deletedAt !== null) {
              throw new InternalRejection({
                code: 'RECORD_DELETED',
                message: 'Record is already tombstoned.',
              });
            }
            if (current.localRevision !== command.expectedLocalRevision) {
              throw new InternalRejection({
                code: 'LOCAL_REVISION_MISMATCH',
                message: `Expected localRevision ${command.expectedLocalRevision}, found ${current.localRevision}.`,
              });
            }
            nextRecord = {
              ...current,
              localRevision: current.localRevision + 1,
              updatedAt: now,
              deletedAt: now,
              lastOperationId: command.operationId,
            };
            changeType = 'delete';
            eventType = 'record.deleted';
          }

          // 5d. Atomic writes: record + version history + monotonic sequence + immutable outbox.
          if (options.resolution) {
            const { conflictId, serverRevision } = options.resolution;
            if (
              !current ||
              command.type !== 'update' ||
              !Number.isSafeInteger(serverRevision) ||
              serverRevision < 1 ||
              !tx.resolveConcurrentUpdate?.(conflictId, current, serverRevision, now)
            ) {
              throw new InternalRejection({
                code: 'LOCAL_REVISION_MISMATCH',
                message: 'Resolution requires current evidence and one unsent or conflicted edit.',
              });
            }
            predecessorOperationId = null;
            nextRecord = { ...nextRecord, serverRevision };
          }
          const localSequence = tx.nextLocalSequence();
          tx.upsertRecord(nextRecord);
          tx.insertVersion({
            id: `${command.recordId}:v${nextRecord.localRevision}`,
            recordId: nextRecord.id,
            localRevision: nextRecord.localRevision,
            payloadSnapshot: nextRecord.payload,
            schemaVersion: nextRecord.schemaVersion,
            changeType,
            createdAt: now,
          });
          tx.insertOutbox({
            operationId: command.operationId,
            collectionId: command.collectionId,
            recordId: command.recordId,
            operationType: command.type,
            protocolVersion: built.envelope.protocolVersion,
            canonicalEnvelope: built.canonicalEnvelope,
            fingerprint: built.fingerprint,
            localSequence,
            predecessorOperationId,
            status: 'pending',
            resultLocalRevision: nextRecord.localRevision,
            createdAt: now,
          });

          eventsToEmit.push(
            {
              type: eventType,
              collectionId: command.collectionId,
              recordId: nextRecord.id,
              operationId: command.operationId,
              localRevision: nextRecord.localRevision,
            },
            {
              type: 'outbox.operation-created',
              collectionId: command.collectionId,
              recordId: nextRecord.id,
              operationId: command.operationId,
              localSequence,
            },
            {
              type: 'mutation.committed',
              collectionId: command.collectionId,
              recordId: nextRecord.id,
              operationId: command.operationId,
              localSequence,
            },
          );

          return {
            deduplicated: false,
            localRevision: nextRecord.localRevision,
            localSequence,
            record: nextRecord,
          };
        },
        options.faultInjection ? { faultInjection: options.faultInjection } : undefined,
      );
    } catch (err) {
      if (err instanceof InternalRejection) {
        return { status: 'rejected', operationId: command.operationId, error: err.mutationError };
      }
      if (options.faultInjection === 'after-commit-lost-response') {
        return {
          status: 'unknown-outcome',
          operationId: command.operationId,
          error: {
            code: 'MUTATION_OUTCOME_UNKNOWN',
            message:
              'Response was lost after commit. Verify outcome by operationId before retrying.',
          },
        };
      }
      return {
        status: 'rejected',
        operationId: command.operationId,
        error: {
          code: 'MUTATION_TRANSACTION_FAILED',
          message: 'Mutation transaction failed and was rolled back atomically.',
        },
      };
    }

    // 6. Emit reactive notifications strictly post-commit (MUT-012, MUT-022).
    if (!txResult.deduplicated) {
      for (const evt of eventsToEmit) {
        this.events.emit(evt);
      }
    }

    return {
      status: 'committed',
      operationId: command.operationId,
      recordId: command.recordId,
      localRevision: txResult.localRevision,
      localSequence: txResult.localSequence,
      fingerprint: built.fingerprint,
      syncState: 'pending-sync',
      deduplicated: txResult.deduplicated,
      committedAt: now,
      record: txResult.record,
      envelope: built.envelope,
    };
  }

  /**
   * Safely inspects durable local storage to resolve `unknown-outcome` mutations (MUT-017).
   */
  public verifyOperationOutcome(operationId: string): OutcomeVerification {
    try {
      const outbox = this.store.getOutboxEntry(operationId);
      if (!outbox) return { state: 'not-found' };
      const record = this.store.getRecord(outbox.recordId);
      return { state: 'committed', outbox, record };
    } catch {
      return { state: 'unknown' };
    }
  }
}
