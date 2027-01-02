import type { WorkspaceRole } from '@synclab/permissions';
import type { OperationEnvelopeV1 } from '@synclab/protocol';
import type { JsonObject, LocalCollection, LocalRecord } from '@synclab/storage-contracts';

import type { OutboxStatus } from '../queues/contracts.js';

export type MutationErrorCode =
  | 'MUTATION_INVALID'
  | 'MUTATION_NOT_AUTHORIZED'
  | 'OFFLINE_AUTHORIZATION_EXPIRED'
  | 'DATABASE_SCOPE_MISMATCH'
  | 'COLLECTION_NOT_FOUND'
  | 'RECORD_NOT_FOUND'
  | 'RECORD_ALREADY_EXISTS'
  | 'RECORD_DELETED'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'SCHEMA_VERSION_UNSUPPORTED'
  | 'LOCAL_REVISION_MISMATCH'
  | 'OPERATION_ID_REUSED'
  | 'PAYLOAD_LIMIT_EXCEEDED'
  | 'QUEUE_CAPACITY_EXCEEDED'
  | 'MUTATION_TRANSACTION_FAILED'
  | 'OUTBOX_WRITE_FAILED'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'MUTATION_OUTCOME_UNKNOWN';

export interface MutationError {
  readonly code: MutationErrorCode;
  readonly message: string;
  readonly details?: readonly string[];
}

export interface MutationContext {
  readonly accountId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly isGuest: boolean;
}

export type OfflineAuthorizationState =
  'verified' | 'cached' | 'unknown' | 'expired' | 'revoked' | 'guest-local';

export interface MutationPolicyContext {
  readonly role: WorkspaceRole | null;
  readonly authState: OfflineAuthorizationState;
}

export type FaultInjectionPoint =
  | 'before-record'
  | 'after-record'
  | 'after-version'
  | 'before-outbox'
  | 'after-outbox'
  | 'before-commit'
  | 'after-commit-lost-response';

export interface CreateRecordCommand {
  readonly type: 'create';
  readonly operationId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly payload: JsonObject;
  readonly schemaVersion: number;
}

export interface UpdateRecordCommand {
  readonly type: 'update';
  readonly operationId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly expectedLocalRevision: number;
  readonly payload: JsonObject;
  readonly schemaVersion: number;
}

export interface DeleteRecordCommand {
  readonly type: 'delete';
  readonly operationId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly expectedLocalRevision: number;
  readonly schemaVersion: number;
}

export type MutationCommand = CreateRecordCommand | UpdateRecordCommand | DeleteRecordCommand;

export interface OutboxEntry {
  readonly operationId: string;
  readonly collectionId: string;
  readonly recordId: string;
  readonly operationType: 'create' | 'update' | 'delete';
  readonly protocolVersion: number;
  readonly canonicalEnvelope: string;
  readonly fingerprint: string;
  readonly localSequence: number;
  readonly predecessorOperationId: string | null;
  readonly status: OutboxStatus;
  readonly resultLocalRevision: number;
  readonly createdAt: string;
}

export interface RecordVersionEntry {
  readonly id: string;
  readonly recordId: string;
  readonly localRevision: number;
  readonly payloadSnapshot: JsonObject;
  readonly schemaVersion: number;
  readonly changeType: 'insert' | 'update' | 'delete';
  readonly createdAt: string;
}

export type MutationResult =
  | {
      readonly status: 'committed';
      readonly operationId: string;
      readonly recordId: string;
      readonly localRevision: number;
      readonly localSequence: number;
      readonly fingerprint: string;
      readonly syncState: 'pending-sync';
      readonly deduplicated: boolean;
      readonly committedAt: string;
      readonly record: LocalRecord;
      readonly envelope: OperationEnvelopeV1;
    }
  | {
      readonly status: 'rejected';
      readonly operationId: string;
      readonly error: MutationError;
    }
  | {
      readonly status: 'unknown-outcome';
      readonly operationId: string;
      readonly error: MutationError;
    };

export type OutcomeVerification =
  | {
      readonly state: 'committed';
      readonly outbox: OutboxEntry;
      readonly record: LocalRecord | null;
    }
  | { readonly state: 'not-found' }
  | { readonly state: 'unknown' };

export type MutationEvent =
  | {
      readonly type: 'record.created' | 'record.updated' | 'record.deleted';
      readonly collectionId: string;
      readonly recordId: string;
      readonly operationId: string;
      readonly localRevision: number;
    }
  | {
      readonly type: 'mutation.committed';
      readonly collectionId: string;
      readonly recordId: string;
      readonly operationId: string;
      readonly localSequence: number;
    }
  | {
      readonly type: 'outbox.operation-created';
      readonly collectionId: string;
      readonly recordId: string;
      readonly operationId: string;
      readonly localSequence: number;
    };

/**
 * Transaction-scoped synchronous/atomic storage primitives passed to `LocalMutationEngine`.
 * Implementations execute all reads and writes inside ONE single atomic database transaction.
 */
export interface AtomicMutationTx {
  resolveConcurrentUpdate?(
    conflictId: string,
    record: LocalRecord,
    serverRevision: number,
    now: string,
  ): boolean;
  getCollection(collectionId: string): LocalCollection | null;
  getRecord(recordId: string): LocalRecord | null;
  getOutboxEntry(operationId: string): OutboxEntry | null;
  nextLocalSequence(): number;
  upsertRecord(record: LocalRecord): void;
  insertVersion(version: RecordVersionEntry): void;
  insertOutbox(entry: OutboxEntry): void;
}

export interface LocalMutationStore {
  getScopeContext(): MutationContext;
  runAtomic<T>(
    fn: (tx: AtomicMutationTx) => T,
    options?: { readonly faultInjection?: FaultInjectionPoint },
  ): T;
  getOutboxEntry(operationId: string): OutboxEntry | null;
  getRecord(recordId: string): LocalRecord | null;
  listOutbox(): OutboxEntry[];
  listRecordHistory(recordId: string): RecordVersionEntry[];
  listRecords(collectionId: string, options?: { readonly includeDeleted?: boolean }): LocalRecord[];
}
