import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_VERSION,
  generateBatchId,
  generateOperationId,
  generateRequestId,
  operationEnvelopeV1Schema,
  type OperationAcknowledgement,
  type OperationEnvelopeV1,
  type PushRequestV1,
} from '@synclab/protocol';
import type { PersistentQueueEngine } from '../queues/engine.js';
import { validatePushResponseForBatch } from './ack-validator.js';
import type {
  PushExecutionOptions,
  PushExecutionSummary,
  PushMetricsSnapshot,
  PushReconciliationStore,
  PushRequestHistoryEntry,
  PushSyncEvent,
  PushTimelineEntry,
  PushTransportAdapter,
  ReconcileOperationOutcomeInput,
  SyncErrorCategory,
  SyncLifecycleState,
} from './types.js';

export type PushSyncEventListener = (event: PushSyncEvent) => void;

export interface PushSyncEngineOptions {
  readonly queueEngine: PersistentQueueEngine;
  readonly reconciliationStore: PushReconciliationStore;
  readonly transport: PushTransportAdapter;
  readonly clock?: () => Date;
  readonly isOnline?: () => boolean;
}

/**
 * Framework-independent Push Synchronization Engine (`PUSH-001`–`PUSH-030`).
 * Coordinates the single-runner 18-stage offline-to-cloud push pipeline:
 * claim -> persist `in_flight` -> authenticated HTTP POST -> validate ack ->
 * transactional fencing-checked reconciliation -> post-commit events.
 *
 * Guarantees:
 * - Zero network requests execute inside SQLite transactions (`PUSH-021`).
 * - Uncertain/lost responses preserve `operationId` as `outcome_unknown` (`PUSH-008`, `PUSH-009`).
 * - Never advances pull synchronization checkpoints (`PUSH-026`).
 * - Never claims replica convergence (`PUSH-025`).
 */
export class PushSyncEngine {
  private readonly queueEngine: PersistentQueueEngine;
  private readonly reconciliationStore: PushReconciliationStore;
  private readonly transport: PushTransportAdapter;
  private readonly clock: () => Date;
  private readonly isOnline: () => boolean;

  private readonly listeners = new Set<PushSyncEventListener>();
  private running = false;
  private lifecycle: SyncLifecycleState = 'idle';
  private activeAbortController: AbortController | null = null;
  private history: PushRequestHistoryEntry[] = [];
  private metrics: PushMetricsSnapshot = {
    totalRuns: 0,
    totalRequests: 0,
    totalApplied: 0,
    totalDuplicates: 0,
    totalConflicts: 0,
    totalRejected: 0,
    totalUnknown: 0,
    lastRunAt: null,
    lastRequestDurationMs: null,
  };

  constructor(options: PushSyncEngineOptions) {
    this.queueEngine = options.queueEngine;
    this.reconciliationStore = options.reconciliationStore;
    this.transport = options.transport;
    this.clock = options.clock ?? (() => new Date());
    this.isOnline = options.isOnline ?? (() => true);
  }

  public subscribe(listener: PushSyncEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getLifecycleState(): SyncLifecycleState {
    return this.lifecycle;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getMetrics(): PushMetricsSnapshot {
    return this.metrics;
  }

  public getRequestHistory(): readonly PushRequestHistoryEntry[] {
    return this.history;
  }

  public cancel(): void {
    this.activeAbortController?.abort();
  }

  private emit(event: PushSyncEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public async executePush(options: PushExecutionOptions): Promise<PushExecutionSummary> {
    const runId = generateOperationId();
    const startedAt = this.clock().toISOString();
    const startedMs = performance.now();
    const timeline: PushTimelineEntry[] = [];

    const addTimeline = (stage: SyncLifecycleState, message: string, durationMs?: number) => {
      timeline.push({
        id: generateOperationId(),
        stage,
        message,
        timestamp: this.clock().toISOString(),
        ...(durationMs !== undefined ? { durationMs } : {}),
      });
    };

    // Single-runner guard per device/database scope.
    if (this.running) {
      return {
        runId,
        lifecycle: 'blocked',
        startedAt,
        completedAt: this.clock().toISOString(),
        totalDurationMs: 0,
        batchesAttempted: 0,
        operationsAttempted: 0,
        appliedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        rejectedCount: 0,
        retryableCount: 0,
        dependencyBlockedCount: 0,
        unknownCount: 0,
        staleEvidencePreservedCount: 0,
        newerLocalEditsPreservedCount: 0,
        errorCategory: null,
        errorMessage: 'A push synchronization run is already active for this device scope.',
        timeline,
      };
    }

    if (!this.isOnline()) {
      this.lifecycle = 'offline';
      addTimeline('offline', 'Transport reports offline; pending operations preserved locally.');
      return {
        runId,
        lifecycle: 'offline',
        startedAt,
        completedAt: this.clock().toISOString(),
        totalDurationMs: 0,
        batchesAttempted: 0,
        operationsAttempted: 0,
        appliedCount: 0,
        duplicateCount: 0,
        conflictCount: 0,
        rejectedCount: 0,
        retryableCount: 0,
        dependencyBlockedCount: 0,
        unknownCount: 0,
        staleEvidencePreservedCount: 0,
        newerLocalEditsPreservedCount: 0,
        errorCategory: 'transport_failed',
        errorMessage: 'Offline — pending operations preserved safely.',
        timeline,
      };
    }

    this.running = true;
    const abortController = new AbortController();
    this.activeAbortController = abortController;
    const onExternalAbort = () => abortController.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const scope = this.reconciliationStore.getScopeContext();
    let batchesAttempted = 0;
    let operationsAttempted = 0;
    let appliedCount = 0;
    let duplicateCount = 0;
    let conflictCount = 0;
    let rejectedCount = 0;
    let retryableCount = 0;
    let dependencyBlockedCount = 0;
    let unknownCount = 0;
    let staleEvidencePreservedCount = 0;
    let newerLocalEditsPreservedCount = 0;
    let errorCategory: SyncErrorCategory | null = null;
    let errorMessage: string | null = null;
    let finalLifecycle: SyncLifecycleState = 'completed';

    const maxBatches = Math.max(1, Math.min(20, options.maxBatches ?? 5));
    const maxOps = Math.max(
      1,
      Math.min(DEFAULT_PROTOCOL_LIMITS.maxBatchOperations, options.maxOperationsPerBatch ?? 50),
    );
    const maxBytes = options.maxBytesPerBatch ?? DEFAULT_PROTOCOL_LIMITS.maxRequestBytes;
    const leaseTtlMs = options.leaseTtlMs ?? 30_000;

    this.lifecycle = 'preparing';
    this.emit({ type: 'push.started', runId, scope });
    addTimeline('preparing', 'Inspecting eligible local outbox operations.');

    try {
      for (let b = 0; b < maxBatches; b += 1) {
        if (abortController.signal.aborted) {
          finalLifecycle = 'cancelled';
          addTimeline('cancelled', 'Push cancelled before claiming next batch.');
          break;
        }

        // Step 1: Atomic claim outside network boundary (PUSH-021).
        this.lifecycle = 'claiming';
        const claim = this.queueEngine.claimNextBatch({
          ownerId: options.ownerId,
          ttlMs: leaseTtlMs,
          maxOperations: maxOps,
          maxBytes,
        });

        if (claim.status === 'empty') {
          if (batchesAttempted === 0) {
            addTimeline('completed', 'No eligible outbox operations to push.');
          }
          break;
        }

        batchesAttempted += 1;
        this.emit({
          type: 'push.batch.claimed',
          runId,
          lease: claim.lease,
          count: claim.operations.length,
        });
        addTimeline(
          'claiming',
          `Claimed ${claim.operations.length} operation(s) under fencing token #${claim.lease.fencingToken}.`,
        );

        // Step 2: Persist `in_flight` intent BEFORE dispatching HTTP request (PUSH-008, PUSH-021).
        const envelopes: OperationEnvelopeV1[] = [];
        const fingerprints = new Map<string, string>();
        const dependencies: Record<string, string> = {};
        let envelopeError = false;

        for (const op of claim.operations) {
          fingerprints.set(op.operationId, op.fingerprint);
          if (op.predecessorOperationId) {
            dependencies[op.operationId] = op.predecessorOperationId;
          }

          let parsedRaw: unknown;
          try {
            parsedRaw = JSON.parse(op.canonicalEnvelope);
          } catch {
            envelopeError = true;
            this.queueEngine.transitionOperation({
              operationId: op.operationId,
              toStatus: 'rejected',
              actor: options.ownerId,
              leaseOwnerId: options.ownerId,
              fencingToken: claim.lease.fencingToken,
              errorCode: 'INVALID_LOCAL_ENVELOPE',
              errorCategory: 'validation',
              reason: 'Stored canonical envelope could not be parsed.',
            });
            rejectedCount += 1;
            continue;
          }

          const envResult = operationEnvelopeV1Schema.safeParse(parsedRaw);
          if (!envResult.success) {
            envelopeError = true;
            this.queueEngine.transitionOperation({
              operationId: op.operationId,
              toStatus: 'rejected',
              actor: options.ownerId,
              leaseOwnerId: options.ownerId,
              fencingToken: claim.lease.fencingToken,
              errorCode: 'INVALID_LOCAL_ENVELOPE',
              errorCategory: 'validation',
              reason: 'Stored envelope failed protocol validation.',
            });
            rejectedCount += 1;
            continue;
          }

          const transitioned = this.queueEngine.transitionOperation({
            operationId: op.operationId,
            toStatus: 'in_flight',
            actor: options.ownerId,
            leaseOwnerId: options.ownerId,
            fencingToken: claim.lease.fencingToken,
            reason: `Dispatching batch`,
          });
          if (!transitioned.ok) {
            errorCategory = 'local_reconciliation_failed';
            errorMessage = transitioned.error.message;
            finalLifecycle = 'failed';
            break;
          }
          envelopes.push(envResult.data);
        }

        if (envelopes.length === 0) {
          if (envelopeError) finalLifecycle = 'partially_completed';
          break;
        }

        operationsAttempted += envelopes.length;
        const batchId = generateBatchId();
        const requestId = generateRequestId();
        const request: PushRequestV1 = {
          messageType: 'sync.push.request',
          protocolVersion: PROTOCOL_VERSION,
          requestId,
          batchId,
          workspaceId: scope.workspaceId as PushRequestV1['workspaceId'],
          projectId: scope.projectId as PushRequestV1['projectId'],
          deviceId: scope.deviceId as PushRequestV1['deviceId'],
          operations: envelopes,
          ...(Object.keys(dependencies).length > 0
            ? { operationDependencies: dependencies as PushRequestV1['operationDependencies'] }
            : {}),
        };

        // Step 3: Execute authenticated HTTP transport (no DB locks held!).
        this.lifecycle = 'pushing';
        this.emit({
          type: 'push.batch.dispatched',
          runId,
          requestId,
          batchId,
          count: envelopes.length,
          encodedBytes: JSON.stringify(request).length,
        });
        addTimeline('pushing', `Sending batch (${envelopes.length} op(s)) to /v1/sync/push.`);

        const transportResult = await this.transport.push(request, {
          signal: abortController.signal,
          ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
          correlationId: requestId,
        });

        this.emit({
          type: 'push.response.received',
          runId,
          requestId,
          httpStatus: transportResult.httpStatus,
          durationMs: transportResult.durationMs,
        });

        this.metrics = {
          ...this.metrics,
          totalRequests: this.metrics.totalRequests + 1,
          lastRequestDurationMs: transportResult.durationMs,
        };

        // Step 4: Handle transport failure / uncertain outcome vs validated response.
        this.lifecycle = 'reconciling';
        const nowIso = this.clock().toISOString();

        if (!transportResult.ok || !transportResult.response) {
          const cat = transportResult.error?.category ?? 'outcome_unknown';
          const isConfirmedReject =
            cat === 'authentication_required' ||
            cat === 'authorization_denied' ||
            cat === 'validation_failed' ||
            cat === 'rate_limited';

          const fallbackStatus: OperationAcknowledgement['status'] =
            cat === 'rate_limited' ? 'retryable' : isConfirmedReject ? 'rejected' : 'unknown';

          const inputs: ReconcileOperationOutcomeInput[] = envelopes.map((env) => ({
            operationId: env.operationId,
            expectedFingerprint: fingerprints.get(env.operationId) ?? '',
            leaseOwnerId: options.ownerId,
            fencingToken: claim.lease.fencingToken,
            recordedAt: nowIso,
            ack:
              fallbackStatus === 'retryable'
                ? {
                    operationId: env.operationId,
                    status: 'retryable',
                    errorCode: transportResult.error?.code ?? 'RATE_LIMITED',
                  }
                : fallbackStatus === 'rejected'
                  ? {
                      operationId: env.operationId,
                      status: 'rejected',
                      errorCode: transportResult.error?.code ?? 'PUSH_REJECTED',
                      message: transportResult.error?.message ?? 'Push request was rejected.',
                    }
                  : {
                      operationId: env.operationId,
                      status: 'unknown',
                      reason: transportResult.error?.message ?? 'Delivery outcome unknown.',
                    },
          }));

          const reconciled = this.reconciliationStore.recordReceiptAndReconcile(inputs);
          for (const r of reconciled) {
            if (r.staleWorkerPreservedEvidence) staleEvidencePreservedCount += 1;
            if (fallbackStatus === 'retryable') retryableCount += 1;
            else if (fallbackStatus === 'rejected') rejectedCount += 1;
            else unknownCount += 1;
          }

          if (fallbackStatus === 'unknown') {
            for (const env of envelopes) {
              this.emit({
                type: 'push.outcome.unknown',
                runId,
                operationId: env.operationId,
                status: 'unknown',
              });
            }
          }

          this.history = [
            {
              requestId,
              batchId,
              method: 'POST' as const,
              path: '/v1/sync/push',
              operationCount: envelopes.length,
              encodedRequestBytes: transportResult.encodedRequestBytes,
              httpStatus: transportResult.httpStatus,
              durationMs: transportResult.durationMs,
              timestamp: nowIso,
              outcome: fallbackStatus === 'unknown' ? ('unknown' as const) : ('error' as const),
              errorCategory: cat,
            },
            ...this.history,
          ].slice(0, 50);

          errorCategory = cat;
          errorMessage = transportResult.error?.message ?? 'Push request failed.';
          finalLifecycle = abortController.signal.aborted
            ? 'cancelled'
            : cat === 'authentication_required' || cat === 'authorization_denied'
              ? 'blocked'
              : 'failed';
          addTimeline(finalLifecycle, errorMessage, transportResult.durationMs);
          break;
        }

        // Validate response envelope strictly against request (PUSH-012..PUSH-014).
        const validation = validatePushResponseForBatch(
          request,
          transportResult.response,
          fingerprints,
        );
        if (!validation.valid) {
          const inputs: ReconcileOperationOutcomeInput[] = envelopes.map((env) => ({
            operationId: env.operationId,
            expectedFingerprint: fingerprints.get(env.operationId) ?? '',
            leaseOwnerId: options.ownerId,
            fencingToken: claim.lease.fencingToken,
            recordedAt: nowIso,
            ack: {
              operationId: env.operationId,
              status: 'unknown',
              reason: validation.reason,
            },
          }));
          this.reconciliationStore.recordReceiptAndReconcile(inputs);
          unknownCount += envelopes.length;
          errorCategory = 'response_invalid';
          errorMessage = validation.reason;
          finalLifecycle = 'failed';
          this.history = [
            {
              requestId,
              batchId,
              method: 'POST' as const,
              path: '/v1/sync/push',
              operationCount: envelopes.length,
              encodedRequestBytes: transportResult.encodedRequestBytes,
              httpStatus: transportResult.httpStatus,
              durationMs: transportResult.durationMs,
              timestamp: nowIso,
              outcome: 'unknown' as const,
              errorCategory: 'response_invalid' as const,
            },
            ...this.history,
          ].slice(0, 50);
          addTimeline(
            'failed',
            `Invalid response: ${validation.reason}`,
            transportResult.durationMs,
          );
          break;
        }

        // Reconcile every operation individually; missing results stay `outcome_unknown`.
        const inputs: ReconcileOperationOutcomeInput[] = envelopes.map((env) => {
          const ack = validation.byOperationId.get(env.operationId) ?? {
            operationId: env.operationId,
            status: 'unknown' as const,
            reason: 'Server omitted operation outcome from batch response.',
          };
          return {
            operationId: env.operationId,
            expectedFingerprint: fingerprints.get(env.operationId) ?? '',
            leaseOwnerId: options.ownerId,
            fencingToken: claim.lease.fencingToken,
            ack,
            recordedAt: nowIso,
          };
        });

        const reconciled = this.reconciliationStore.recordReceiptAndReconcile(inputs);
        let batchApplied = 0;
        let batchUnknown = 0;

        inputs.forEach((input, idx) => {
          const outcome = reconciled[idx];
          if (outcome?.staleWorkerPreservedEvidence) staleEvidencePreservedCount += 1;
          if (outcome?.preservedNewerLocalEdit) newerLocalEditsPreservedCount += 1;

          switch (input.ack.status) {
            case 'applied':
              appliedCount += 1;
              batchApplied += 1;
              this.emit({
                type: 'push.operation.acknowledged',
                runId,
                operationId: input.operationId,
                status: 'applied',
              });
              break;
            case 'duplicate':
              duplicateCount += 1;
              batchApplied += 1;
              this.emit({
                type: 'push.operation.acknowledged',
                runId,
                operationId: input.operationId,
                status: 'duplicate',
              });
              break;
            case 'conflict':
              conflictCount += 1;
              this.emit({
                type: 'push.operation.conflicted',
                runId,
                operationId: input.operationId,
                status: 'conflict',
              });
              break;
            case 'rejected':
              rejectedCount += 1;
              this.emit({
                type: 'push.operation.rejected',
                runId,
                operationId: input.operationId,
                status: 'rejected',
              });
              break;
            case 'retryable':
              retryableCount += 1;
              break;
            case 'dependency_blocked':
              dependencyBlockedCount += 1;
              break;
            case 'unknown':
              unknownCount += 1;
              batchUnknown += 1;
              this.emit({
                type: 'push.outcome.unknown',
                runId,
                operationId: input.operationId,
                status: 'unknown',
              });
              break;
          }
        });

        const isPartial =
          conflictCount + rejectedCount + retryableCount + dependencyBlockedCount + unknownCount >
          0;
        this.history = [
          {
            requestId,
            batchId,
            method: 'POST' as const,
            path: '/v1/sync/push',
            operationCount: envelopes.length,
            encodedRequestBytes: transportResult.encodedRequestBytes,
            httpStatus: transportResult.httpStatus,
            durationMs: transportResult.durationMs,
            timestamp: nowIso,
            outcome: isPartial ? ('partial' as const) : ('ok' as const),
            errorCategory: null,
          },
          ...this.history,
        ].slice(0, 50);

        this.emit({
          type: 'push.batch.reconciled',
          runId,
          batchId,
          appliedCount: batchApplied,
          unknownCount: batchUnknown,
        });
        addTimeline(
          'reconciling',
          `Reconciled batch (${batchApplied} ok, ${batchUnknown} unknown).`,
          transportResult.durationMs,
        );

        if (isPartial) {
          finalLifecycle = 'partially_completed';
        }
      }
    } catch (err) {
      errorCategory = 'local_reconciliation_failed';
      errorMessage = err instanceof Error ? err.message : 'Unexpected push execution failure.';
      finalLifecycle = 'failed';
      addTimeline('failed', errorMessage);
    } finally {
      options.signal?.removeEventListener('abort', onExternalAbort);
      this.activeAbortController = null;
      this.running = false;
    }

    const completedAt = this.clock().toISOString();
    const totalDurationMs = Math.round((performance.now() - startedMs) * 100) / 100;
    this.lifecycle = finalLifecycle;

    this.metrics = {
      ...this.metrics,
      totalRuns: this.metrics.totalRuns + 1,
      totalApplied: this.metrics.totalApplied + appliedCount,
      totalDuplicates: this.metrics.totalDuplicates + duplicateCount,
      totalConflicts: this.metrics.totalConflicts + conflictCount,
      totalRejected: this.metrics.totalRejected + rejectedCount,
      totalUnknown: this.metrics.totalUnknown + unknownCount,
      lastRunAt: completedAt,
    };

    const summary: PushExecutionSummary = {
      runId,
      lifecycle: finalLifecycle,
      startedAt,
      completedAt,
      totalDurationMs,
      batchesAttempted,
      operationsAttempted,
      appliedCount,
      duplicateCount,
      conflictCount,
      rejectedCount,
      retryableCount,
      dependencyBlockedCount,
      unknownCount,
      staleEvidencePreservedCount,
      newerLocalEditsPreservedCount,
      errorCategory,
      errorMessage,
      timeline,
    };

    this.emit({
      type:
        finalLifecycle === 'cancelled'
          ? 'push.cancelled'
          : finalLifecycle === 'failed' || finalLifecycle === 'blocked'
            ? 'push.failed'
            : 'push.completed',
      runId,
      summary,
    });

    return summary;
  }
}
