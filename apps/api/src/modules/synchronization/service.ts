import { randomUUID } from 'node:crypto';
import type {
  AuthoritativeReceiptRow,
  ChangeLogEntryRow,
  PostgresPullRepository,
  PostgresPushProcessor,
  ProcessOperationInput,
  PullChangesResult,
  SnapshotPageResult,
} from '@synclab/postgres-adapter';
import {
  formatScopedCursor,
  type ChangeEnvelopeV1,
  type OperationAcknowledgement,
  type SnapshotManifest,
  type SnapshotRecord,
} from '@synclab/protocol';

export interface SyncPushService {
  isActiveDevice(workspaceId: string, projectId: string, deviceId: string): Promise<boolean>;
  processOperation(input: ProcessOperationInput): Promise<OperationAcknowledgement>;
  listReceipts(
    workspaceId: string,
    projectId: string,
    limit?: number,
  ): Promise<readonly AuthoritativeReceiptRow[]>;
  listChangeLog(
    workspaceId: string,
    projectId: string,
    afterSequence?: string,
    limit?: number,
  ): Promise<readonly ChangeLogEntryRow[]>;
  pullChanges(
    workspaceId: string,
    projectId: string,
    afterSequence: bigint,
    limit: number,
  ): Promise<PullChangesResult>;
  readSnapshotPage(
    workspaceId: string,
    projectId: string,
    streamId: string,
    actorId: string,
    snapshotId: string | undefined,
    afterRecordId: string | undefined,
    limit: number,
  ): Promise<SnapshotPageResult | null>;
  acknowledgeCheckpoint(
    workspaceId: string,
    projectId: string,
    deviceId: string,
    streamId: string,
    sequence: bigint,
  ): Promise<void>;
}

export class PostgresSyncPushService implements SyncPushService {
  constructor(
    private readonly processor: PostgresPushProcessor,
    private readonly pullRepo: PostgresPullRepository,
  ) {}

  public isActiveDevice(workspaceId: string, projectId: string, deviceId: string) {
    return this.pullRepo.isActiveDevice(workspaceId, projectId, deviceId);
  }

  public processOperation(input: ProcessOperationInput): Promise<OperationAcknowledgement> {
    return this.processor.processOperation(input);
  }

  public listReceipts(
    workspaceId: string,
    projectId: string,
    limit?: number,
  ): Promise<readonly AuthoritativeReceiptRow[]> {
    return this.processor.listReceipts(workspaceId, projectId, limit);
  }

  public listChangeLog(
    workspaceId: string,
    projectId: string,
    afterSequence?: string,
    limit?: number,
  ): Promise<readonly ChangeLogEntryRow[]> {
    return this.processor.listChangeLog(workspaceId, projectId, afterSequence, limit);
  }

  public pullChanges(
    workspaceId: string,
    projectId: string,
    afterSequence: bigint,
    limit: number,
  ): Promise<PullChangesResult> {
    return this.pullRepo.pullChanges(workspaceId, projectId, afterSequence, limit);
  }

  public readSnapshotPage(
    workspaceId: string,
    projectId: string,
    streamId: string,
    actorId: string,
    snapshotId: string | undefined,
    afterRecordId: string | undefined,
    limit: number,
  ): Promise<SnapshotPageResult | null> {
    return this.pullRepo.readSnapshotPage(
      workspaceId,
      projectId,
      streamId,
      actorId,
      snapshotId,
      afterRecordId,
      limit,
    );
  }

  public acknowledgeCheckpoint(
    workspaceId: string,
    projectId: string,
    deviceId: string,
    streamId: string,
    sequence: bigint,
  ): Promise<void> {
    return this.pullRepo.acknowledgeCheckpoint(
      workspaceId,
      projectId,
      deviceId,
      streamId,
      sequence,
    );
  }
}

interface MemRecord {
  workspaceId: string;
  projectId: string;
  collectionId: string;
  recordId: string;
  payload: Record<string, unknown>;
  revision: bigint;
  deletedAt: string | null;
}

/**
 * Isolated in-memory transactional push service strictly for Fastify API unit/E2E
 * verification when PostgreSQL is unavailable. NEVER wired automatically in production.
 */
export class InMemorySyncPushService implements SyncPushService {
  // The isolated test double has no device registry.
  public async isActiveDevice() {
    return true;
  }
  private readonly records = new Map<string, MemRecord>();
  private readonly receipts = new Map<string, AuthoritativeReceiptRow>();
  private readonly changeLogs = new Map<string, ChangeLogEntryRow[]>();
  private readonly sequences = new Map<string, bigint>();
  private readonly minRetained = new Map<string, bigint>();
  private readonly checkpoints = new Map<string, bigint>();
  public faultBeforeCommit: ((operationId: string) => boolean) | null = null;

  public setMinRetainedSequence(workspaceId: string, projectId: string, minSeq: bigint): void {
    this.minRetained.set(this.projectKey(workspaceId, projectId), minSeq);
  }

  private recordKey(ws: string, proj: string, col: string, rec: string): string {
    return `${ws}:${proj}:${col}:${rec}`;
  }

  private receiptKey(ws: string, proj: string, op: string): string {
    return `${ws}:${proj}:${op}`;
  }

  private projectKey(ws: string, proj: string): string {
    return `${ws}:${proj}`;
  }

  public async processOperation(input: ProcessOperationInput): Promise<OperationAcknowledgement> {
    const { actorId, envelope, fingerprint, dependsOnOperationId } = input;
    const { workspaceId, projectId, collectionId, recordId, operationId, deviceId } = envelope;

    const rKey = this.receiptKey(workspaceId, projectId, operationId);
    const existingReceipt = this.receipts.get(rKey);
    if (existingReceipt) {
      if (existingReceipt.operationFingerprint !== fingerprint) {
        return {
          operationId,
          status: 'rejected',
          errorCode: 'OPERATION_ID_REUSED',
          message: 'operationId was already committed with different immutable content.',
          receiptId: existingReceipt.id,
        };
      }
      if (existingReceipt.outcome === 'applied') {
        return {
          operationId,
          status: 'duplicate',
          originalResultRevision: existingReceipt.resultingRevision,
          receiptId: existingReceipt.id,
          ...(existingReceipt.changeLogSequence
            ? { changeLogSequence: existingReceipt.changeLogSequence }
            : {}),
          fingerprint,
        };
      }
      if (existingReceipt.outcome === 'conflict') {
        return {
          operationId,
          status: 'conflict',
          conflictId: existingReceipt.conflictId ?? existingReceipt.id,
          serverRevision: existingReceipt.resultingRevision ?? '1',
          receiptId: existingReceipt.id,
          fingerprint,
        };
      }
      return {
        operationId,
        status: 'rejected',
        errorCode: existingReceipt.errorCode ?? 'OPERATION_REJECTED',
        message: 'Operation was previously rejected authoritatively.',
        receiptId: existingReceipt.id,
        fingerprint,
      };
    }

    let effectiveBase: bigint | null =
      envelope.baseRevision !== null ? BigInt(envelope.baseRevision) : null;

    if (dependsOnOperationId) {
      const pred = this.receipts.get(this.receiptKey(workspaceId, projectId, dependsOnOperationId));
      if (!pred || pred.outcome !== 'applied') {
        return {
          operationId,
          status: 'dependency_blocked',
          predecessorOperationId: dependsOnOperationId as OperationAcknowledgement['operationId'],
          reason: 'Predecessor operation has not been applied authoritatively.',
        };
      }
      if (pred.collectionId !== collectionId || pred.recordId !== recordId) {
        return {
          operationId,
          status: 'rejected',
          errorCode: 'DEPENDENCY_SCOPE_MISMATCH',
          message: 'Predecessor targets a different resource.',
        };
      }
      if (effectiveBase === null && pred.resultingRevision) {
        effectiveBase = BigInt(pred.resultingRevision);
      }
    }

    if (this.faultBeforeCommit?.(operationId)) {
      return {
        operationId,
        status: 'retryable',
        errorCode: 'INJECTED_TX_FAILURE',
        retryAfterMs: 500,
      };
    }

    const recKey = this.recordKey(workspaceId, projectId, collectionId, recordId);
    const current = this.records.get(recKey) ?? null;
    const nowIso = new Date().toISOString();
    const receiptId = randomUUID();

    if (envelope.operation.type === 'create') {
      if (current) {
        const conflictId = randomUUID();
        this.receipts.set(rKey, {
          id: receiptId,
          workspaceId,
          projectId,
          operationId,
          deviceId,
          actorId,
          collectionId,
          recordId,
          operationFingerprint: fingerprint,
          outcome: 'conflict',
          resultingRevision: current.revision.toString(10),
          changeLogSequence: null,
          conflictId,
          errorCode: null,
          committedAt: nowIso,
        });
        return {
          operationId,
          status: 'conflict',
          conflictId,
          serverRevision: current.revision.toString(10),
          receiptId,
          fingerprint,
        };
      }

      const pKey = this.projectKey(workspaceId, projectId);
      const nextSeq = (this.sequences.get(pKey) ?? 0n) + 1n;
      this.sequences.set(pKey, nextSeq);

      const nextRec: MemRecord = {
        workspaceId,
        projectId,
        collectionId,
        recordId,
        payload: { ...envelope.operation.payload },
        revision: 1n,
        deletedAt: null,
      };
      this.records.set(recKey, nextRec);

      const logs = this.changeLogs.get(pKey) ?? [];
      logs.push({
        workspaceId,
        projectId,
        sequence: nextSeq.toString(10),
        collectionId,
        recordId,
        operationId,
        operationFingerprint: fingerprint,
        changeType: 'insert',
        recordRevision: '1',
        schemaVersion: envelope.schemaVersion,
        payload: { ...envelope.operation.payload },
        committedAt: nowIso,
      });
      this.changeLogs.set(pKey, logs);

      this.receipts.set(rKey, {
        id: receiptId,
        workspaceId,
        projectId,
        operationId,
        deviceId,
        actorId,
        collectionId,
        recordId,
        operationFingerprint: fingerprint,
        outcome: 'applied',
        resultingRevision: '1',
        changeLogSequence: nextSeq.toString(10),
        conflictId: null,
        errorCode: null,
        committedAt: nowIso,
      });

      return {
        operationId,
        status: 'applied',
        resultRevision: '1',
        receiptId,
        changeLogSequence: nextSeq.toString(10),
        fingerprint,
      };
    }

    if (!current) {
      return {
        operationId,
        status: 'rejected',
        errorCode: 'RECORD_NOT_FOUND',
        message: 'Target record does not exist.',
      };
    }

    if ((effectiveBase !== null && effectiveBase !== current.revision) || current.deletedAt) {
      const conflictId = randomUUID();
      this.receipts.set(rKey, {
        id: receiptId,
        workspaceId,
        projectId,
        operationId,
        deviceId,
        actorId,
        collectionId,
        recordId,
        operationFingerprint: fingerprint,
        outcome: 'conflict',
        resultingRevision: current.revision.toString(10),
        changeLogSequence: null,
        conflictId,
        errorCode: null,
        committedAt: nowIso,
      });
      return {
        operationId,
        status: 'conflict',
        conflictId,
        serverRevision: current.revision.toString(10),
        receiptId,
        fingerprint,
      };
    }

    const nextRev = current.revision + 1n;
    const isDelete = envelope.operation.type === 'delete';
    const nextPayload =
      envelope.operation.type === 'update' ? { ...envelope.operation.payload } : current.payload;
    this.records.set(recKey, {
      ...current,
      payload: nextPayload,
      revision: nextRev,
      deletedAt: isDelete ? nowIso : null,
    });

    const pKey = this.projectKey(workspaceId, projectId);
    const nextSeq = (this.sequences.get(pKey) ?? 0n) + 1n;
    this.sequences.set(pKey, nextSeq);
    const logs = this.changeLogs.get(pKey) ?? [];
    logs.push({
      workspaceId,
      projectId,
      sequence: nextSeq.toString(10),
      collectionId,
      recordId,
      operationId,
      operationFingerprint: fingerprint,
      changeType: isDelete ? 'delete' : 'update',
      recordRevision: nextRev.toString(10),
      schemaVersion: envelope.schemaVersion,
      payload: nextPayload,
      committedAt: nowIso,
    });
    this.changeLogs.set(pKey, logs);

    this.receipts.set(rKey, {
      id: receiptId,
      workspaceId,
      projectId,
      operationId,
      deviceId,
      actorId,
      collectionId,
      recordId,
      operationFingerprint: fingerprint,
      outcome: 'applied',
      resultingRevision: nextRev.toString(10),
      changeLogSequence: nextSeq.toString(10),
      conflictId: null,
      errorCode: null,
      committedAt: nowIso,
    });

    return {
      operationId,
      status: 'applied',
      resultRevision: nextRev.toString(10),
      receiptId,
      changeLogSequence: nextSeq.toString(10),
      fingerprint,
    };
  }

  public async listReceipts(
    workspaceId: string,
    projectId: string,
    limit = 50,
  ): Promise<readonly AuthoritativeReceiptRow[]> {
    return [...this.receipts.values()]
      .filter((r) => r.workspaceId === workspaceId && r.projectId === projectId)
      .sort((a, b) => b.committedAt.localeCompare(a.committedAt))
      .slice(0, Math.max(1, Math.min(200, limit)));
  }

  public async listChangeLog(
    workspaceId: string,
    projectId: string,
    afterSequence = '0',
    limit = 50,
  ): Promise<readonly ChangeLogEntryRow[]> {
    const after = /^\d+$/.test(afterSequence) ? BigInt(afterSequence) : 0n;
    const logs = this.changeLogs.get(this.projectKey(workspaceId, projectId)) ?? [];
    return logs
      .filter((l) => BigInt(l.sequence) > after)
      .slice(0, Math.max(1, Math.min(200, limit)));
  }

  public async pullChanges(
    workspaceId: string,
    projectId: string,
    afterSequence: bigint,
    limit: number,
  ): Promise<PullChangesResult> {
    const pKey = this.projectKey(workspaceId, projectId);
    const highWater = this.sequences.get(pKey) ?? 0n;
    const minRetained = this.minRetained.get(pKey) ?? 0n;
    if (afterSequence > highWater) {
      return {
        status: 'resync_required',
        reason: 'CHECKPOINT_INVALID',
        changes: [],
        nextCursor: null,
        hasMore: false,
      };
    }
    if (minRetained > 0n && afterSequence < minRetained) {
      return {
        status: 'resync_required',
        reason: 'CURSOR_EXPIRED',
        changes: [],
        nextCursor: null,
        hasMore: false,
      };
    }
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const logs = (this.changeLogs.get(pKey) ?? []).filter(
      (l) => BigInt(l.sequence) > afterSequence,
    );
    const hasMore = logs.length > safeLimit;
    const slice = hasMore ? logs.slice(0, safeLimit) : logs;
    const changes: ChangeEnvelopeV1[] = slice.map((l) => ({
      sequence: l.sequence,
      collectionId: l.collectionId as ChangeEnvelopeV1['collectionId'],
      recordId: l.recordId as ChangeEnvelopeV1['recordId'],
      operationId: (l.operationId ?? randomUUID()) as ChangeEnvelopeV1['operationId'],
      changeType:
        l.changeType === 'insert' ? 'create' : l.changeType === 'delete' ? 'delete' : 'update',
      recordRevision: l.recordRevision,
      schemaVersion: l.schemaVersion,
      payload: l.changeType === 'delete' ? null : l.payload,
      committedAt: l.committedAt,
    }));
    const lastSeq =
      changes.length > 0
        ? (changes[changes.length - 1]?.sequence ?? afterSequence.toString(10))
        : highWater.toString(10);
    return {
      status: 'ok',
      changes,
      nextCursor: formatScopedCursor(workspaceId, projectId, lastSeq),
      hasMore,
    };
  }

  public async readSnapshotPage(
    workspaceId: string,
    projectId: string,
    streamId: string,
    _actorId: string,
    snapshotId: string | undefined,
    afterRecordId: string | undefined,
    limit: number,
  ): Promise<SnapshotPageResult | null> {
    const pKey = this.projectKey(workspaceId, projectId);
    const boundary = (this.sequences.get(pKey) ?? 0n).toString(10);
    const allRecs = [...this.records.values()]
      .filter((r) => r.workspaceId === workspaceId && r.projectId === projectId)
      .sort((a, b) => (a.recordId < b.recordId ? -1 : a.recordId > b.recordId ? 1 : 0));
    const filtered = afterRecordId ? allRecs.filter((r) => r.recordId > afterRecordId) : allRecs;
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const hasMore = filtered.length > safeLimit;
    const slice = hasMore ? filtered.slice(0, safeLimit) : filtered;
    const nowIso = new Date().toISOString();
    const records: SnapshotRecord[] = slice.map((r) => ({
      collectionId: r.collectionId as SnapshotRecord['collectionId'],
      recordId: r.recordId as SnapshotRecord['recordId'],
      recordRevision: r.revision.toString(10),
      schemaVersion: 1,
      payload: r.payload,
      deletedAt: r.deletedAt,
      updatedAt: nowIso,
    }));
    const manifest: SnapshotManifest = {
      snapshotId: snapshotId ?? randomUUID(),
      workspaceId: workspaceId as SnapshotManifest['workspaceId'],
      projectId: projectId as SnapshotManifest['projectId'],
      streamId: streamId as SnapshotManifest['streamId'],
      boundaryCursor: formatScopedCursor(workspaceId, projectId, boundary),
      totalRecords: allRecs.length,
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      complete: true,
    };
    return {
      manifest,
      records,
      nextAfterRecordId:
        hasMore && records.length > 0 ? (records[records.length - 1]?.recordId ?? null) : null,
      hasMore,
    };
  }

  public async acknowledgeCheckpoint(
    workspaceId: string,
    projectId: string,
    deviceId: string,
    streamId: string,
    sequence: bigint,
  ): Promise<void> {
    const key = `${workspaceId}:${projectId}:${deviceId}:${streamId}`;
    const prev = this.checkpoints.get(key) ?? 0n;
    if (sequence > prev) this.checkpoints.set(key, sequence);
  }
}
