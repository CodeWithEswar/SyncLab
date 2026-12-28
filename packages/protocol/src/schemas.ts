import { z } from 'zod';
import { protocolCapabilitySchema } from './capabilities.js';
import {
  batchIdSchema,
  brandedStreamIdSchema,
  collectionIdSchema,
  deviceIdSchema,
  operationIdSchema,
  projectIdSchema,
  recordIdSchema,
  requestIdSchema,
  workspaceIdSchema,
} from './identifiers.js';
import { DEFAULT_PROTOCOL_LIMITS, measureEncodedBytes, type ProtocolLimits } from './limits.js';
import { canonicalizeJson } from './serialization.js';
import { PROTOCOL_VERSION } from './versions.js';

/**
 * Decimal non-negative integer string preventing 64-bit integer precision loss
 * in JavaScript (e.g. PostgreSQL bigint revisions and sequence cursors).
 */
export const decimalRevisionSchema = z
  .string()
  .regex(/^(?:0|[1-9][0-9]*)$/, 'Revision must be a non-negative decimal integer string.')
  .max(30);

export const isoTimestampSchema = z.string().datetime({ offset: true });

export function createRecordPayloadSchema(limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS) {
  return z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
    try {
      const canonical = canonicalizeJson(value, limits);
      if (measureEncodedBytes(canonical) > limits.maxOperationBytes) {
        ctx.addIssue({
          code: 'custom',
          message: `Payload exceeds maximum encoded size (${limits.maxOperationBytes} bytes).`,
        });
      }
    } catch (err) {
      ctx.addIssue({
        code: 'custom',
        message: err instanceof Error ? err.message : 'Payload failed canonical validation.',
      });
    }
  });
}

export const recordPayloadSchema = createRecordPayloadSchema();
export type RecordPayload = Readonly<Record<string, unknown>>;

/**
 * v1 update semantics are explicitly **full replacement** (never mixed patch/merge-patch).
 */
export const mutationOperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), payload: recordPayloadSchema }).strict(),
  z.object({ type: z.literal('update'), payload: recordPayloadSchema }).strict(),
  z.object({ type: z.literal('delete') }).strict(),
]);

export type MutationOperation = z.infer<typeof mutationOperationSchema>;

export const operationEnvelopeV1Schema = z
  .object({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    operationId: operationIdSchema,
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    deviceId: deviceIdSchema,
    collectionId: collectionIdSchema,
    recordId: recordIdSchema,
    operation: mutationOperationSchema,
    baseRevision: decimalRevisionSchema.nullable(),
    schemaVersion: z.number().int().min(1).max(1000),
    createdAt: isoTimestampSchema,
  })
  .strict()
  .superRefine((env, ctx) => {
    if (env.operation.type === 'create' && env.baseRevision !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['baseRevision'],
        message: 'Create operations must specify baseRevision: null.',
      });
    }
    if (
      (env.operation.type === 'update' || env.operation.type === 'delete') &&
      env.baseRevision === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['baseRevision'],
        message: `${env.operation.type} operations require a non-null baseRevision.`,
      });
    }
  });

export type OperationEnvelopeV1 = z.infer<typeof operationEnvelopeV1Schema>;

export const handshakeRequestSchema = z
  .object({
    messageType: z.literal('handshake.request'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    deviceId: deviceIdSchema,
    workspaceId: workspaceIdSchema.optional(),
    projectId: projectIdSchema,
    supportedVersions: z.array(z.number().int().min(1).max(100)).min(1).max(16),
    capabilities: z.array(protocolCapabilitySchema).max(32),
  })
  .strict();

export type HandshakeRequest = z.infer<typeof handshakeRequestSchema>;

export const protocolLimitsSchema = z
  .object({
    maxBatchOperations: z.number().int().min(1),
    maxRequestBytes: z.number().int().min(1024),
    maxOperationBytes: z.number().int().min(256),
    maxPayloadDepth: z.number().int().min(1),
    maxObjectProperties: z.number().int().min(1),
    maxArrayLength: z.number().int().min(1),
    maxStringLength: z.number().int().min(1),
    maxPullPageSize: z.number().int().min(1),
  })
  .strict();

export const handshakeResponseSchema = z
  .object({
    messageType: z.literal('handshake.response'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    selectedVersion: z.number().int().min(1),
    capabilities: z.array(protocolCapabilitySchema),
    limits: protocolLimitsSchema,
    serverTime: isoTimestampSchema,
  })
  .strict();

export type HandshakeResponse = z.infer<typeof handshakeResponseSchema>;

export function createPushRequestV1Schema(limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS) {
  return z
    .object({
      messageType: z.literal('sync.push.request'),
      protocolVersion: z.literal(PROTOCOL_VERSION),
      requestId: requestIdSchema,
      batchId: batchIdSchema,
      workspaceId: workspaceIdSchema,
      projectId: projectIdSchema,
      deviceId: deviceIdSchema,
      operations: z.array(operationEnvelopeV1Schema).min(1).max(limits.maxBatchOperations),
      /**
       * Optional sequential offline dependency binding map:
       * `operationDependencies[operationId] = predecessorOperationId`.
       * Keeps immutable `OperationEnvelopeV1` fingerprints intact (Phase 08 compat).
       */
      operationDependencies: z.record(operationIdSchema, operationIdSchema).optional(),
    })
    .strict()
    .superRefine((req, ctx) => {
      const seenIds = new Set<string>();
      for (let i = 0; i < req.operations.length; i += 1) {
        const op = req.operations[i];
        if (!op) continue;
        if (seenIds.has(op.operationId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['operations', i, 'operationId'],
            message: `Duplicate operationId "${op.operationId}" in batch.`,
          });
        }
        seenIds.add(op.operationId);

        if (
          op.workspaceId !== req.workspaceId ||
          op.projectId !== req.projectId ||
          op.deviceId !== req.deviceId
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['operations', i],
            message: 'Operation scope does not match batch workspaceId, projectId, or deviceId.',
          });
        }
      }
      if (measureEncodedBytes(req) > limits.maxRequestBytes) {
        ctx.addIssue({
          code: 'custom',
          message: `Push request exceeds maximum encoded size (${limits.maxRequestBytes} bytes).`,
        });
      }
    });
}

export const pushRequestV1Schema = createPushRequestV1Schema();
export type PushRequestV1 = z.infer<typeof pushRequestV1Schema>;

export const operationAcknowledgementSchema = z.discriminatedUnion('status', [
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('applied'),
      resultRevision: decimalRevisionSchema,
      receiptId: z.string().uuid().optional(),
      changeLogSequence: decimalRevisionSchema.optional(),
      fingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('duplicate'),
      originalResultRevision: decimalRevisionSchema.nullable(),
      receiptId: z.string().uuid().optional(),
      changeLogSequence: decimalRevisionSchema.optional(),
      fingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('conflict'),
      conflictId: z.string().uuid(),
      serverRevision: decimalRevisionSchema,
      receiptId: z.string().uuid().optional(),
      fingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('rejected'),
      errorCode: z.string().min(1).max(64),
      message: z.string().min(1).max(240),
      receiptId: z.string().uuid().optional(),
      fingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('retryable'),
      errorCode: z.string().min(1).max(64),
      retryAfterMs: z.number().int().min(0).max(3_600_000).optional(),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('dependency_blocked'),
      predecessorOperationId: operationIdSchema,
      reason: z.string().min(1).max(240),
    })
    .strict(),
  z
    .object({
      operationId: operationIdSchema,
      status: z.literal('unknown'),
      reason: z.string().min(1).max(240),
    })
    .strict(),
]);

export type OperationAcknowledgement = z.infer<typeof operationAcknowledgementSchema>;

export const pushResponseV1Schema = z
  .object({
    messageType: z.literal('sync.push.response'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    batchId: batchIdSchema,
    results: z
      .array(operationAcknowledgementSchema)
      .min(1)
      .max(DEFAULT_PROTOCOL_LIMITS.maxBatchOperations),
  })
  .strict()
  .superRefine((res, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < res.results.length; i += 1) {
      const r = res.results[i];
      if (!r) continue;
      if (seen.has(r.operationId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['results', i, 'operationId'],
          message: `Duplicate acknowledgement for operationId "${r.operationId}".`,
        });
      }
      seen.add(r.operationId);
    }
  });

export type PushResponseV1 = z.infer<typeof pushResponseV1Schema>;

export const scopedCursorSchema = z
  .string()
  .regex(
    /^[0-9a-fA-F-]{36}:[0-9a-fA-F-]{36}:(?:0|[1-9][0-9]*)$/,
    'Cursor must be formatted as workspaceId:projectId:sequence.',
  );

export const pullRequestV1Schema = z
  .object({
    messageType: z.literal('sync.pull.request'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    deviceId: deviceIdSchema,
    streamId: brandedStreamIdSchema,
    cursor: scopedCursorSchema.nullable(),
    limit: z.number().int().min(1).max(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize),
  })
  .strict();

export type PullRequestV1 = z.infer<typeof pullRequestV1Schema>;

export const changeEnvelopeV1Schema = z
  .object({
    sequence: decimalRevisionSchema,
    collectionId: collectionIdSchema,
    recordId: recordIdSchema,
    operationId: operationIdSchema,
    changeType: z.enum(['create', 'update', 'delete']),
    recordRevision: decimalRevisionSchema,
    schemaVersion: z.number().int().min(1).max(1000),
    payload: recordPayloadSchema.nullable(),
    committedAt: isoTimestampSchema,
  })
  .strict();

export type ChangeEnvelopeV1 = z.infer<typeof changeEnvelopeV1Schema>;

export const pullResponseV1Schema = z
  .object({
    messageType: z.literal('sync.pull.response'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    streamId: brandedStreamIdSchema,
    changes: z.array(changeEnvelopeV1Schema).max(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize),
    nextCursor: scopedCursorSchema.nullable(),
    hasMore: z.boolean(),
  })
  .strict();

export type PullResponseV1 = z.infer<typeof pullResponseV1Schema>;

export const checkpointAckV1Schema = z
  .object({
    messageType: z.literal('sync.checkpoint.ack'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    deviceId: deviceIdSchema,
    streamId: brandedStreamIdSchema,
    appliedCursor: scopedCursorSchema,
  })
  .strict();

export type CheckpointAckV1 = z.infer<typeof checkpointAckV1Schema>;

export const resyncReasonSchema = z.enum([
  'CURSOR_EXPIRED',
  'STREAM_RESET',
  'SCHEMA_INCOMPATIBLE',
  'HISTORY_COMPACTED',
  'CHECKPOINT_INVALID',
  'DEVICE_REINITIALIZATION_REQUIRED',
]);

export const resyncRequiredSchema = z
  .object({
    messageType: z.literal('sync.resync.required'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    streamId: brandedStreamIdSchema,
    reason: resyncReasonSchema,
    message: z.string().min(1).max(240),
  })
  .strict();

export type ResyncRequired = z.infer<typeof resyncRequiredSchema>;

export const snapshotRecordSchema = z
  .object({
    collectionId: collectionIdSchema,
    recordId: recordIdSchema,
    recordRevision: decimalRevisionSchema,
    schemaVersion: z.number().int().min(1).max(1000),
    payload: recordPayloadSchema,
    deletedAt: isoTimestampSchema.nullable(),
    updatedAt: isoTimestampSchema,
  })
  .strict();

export type SnapshotRecord = z.infer<typeof snapshotRecordSchema>;

export const snapshotBootstrapRequestV1Schema = z
  .object({
    messageType: z.literal('sync.snapshot.request'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    deviceId: deviceIdSchema,
    streamId: brandedStreamIdSchema,
    snapshotId: z.string().uuid().optional(),
    afterRecordId: recordIdSchema.optional(),
    limit: z.number().int().min(1).max(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize),
  })
  .strict();

export type SnapshotBootstrapRequestV1 = z.infer<typeof snapshotBootstrapRequestV1Schema>;

export const snapshotManifestSchema = z
  .object({
    snapshotId: z.string().uuid(),
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    streamId: brandedStreamIdSchema,
    boundaryCursor: scopedCursorSchema,
    totalRecords: z.number().int().min(0),
    createdAt: isoTimestampSchema,
    expiresAt: isoTimestampSchema,
    complete: z.boolean(),
  })
  .strict();

export type SnapshotManifest = z.infer<typeof snapshotManifestSchema>;

export const snapshotBootstrapResponseV1Schema = z
  .object({
    messageType: z.literal('sync.snapshot.response'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    manifest: snapshotManifestSchema,
    records: z.array(snapshotRecordSchema).max(DEFAULT_PROTOCOL_LIMITS.maxPullPageSize),
    nextAfterRecordId: recordIdSchema.nullable(),
    hasMore: z.boolean(),
  })
  .strict();

export type SnapshotBootstrapResponseV1 = z.infer<typeof snapshotBootstrapResponseV1Schema>;

export function formatScopedCursor(
  workspaceId: string,
  projectId: string,
  sequence: string | bigint,
): string {
  const seqStr = typeof sequence === 'bigint' ? sequence.toString(10) : sequence;
  return `${workspaceId}:${projectId}:${seqStr}`;
}

export function parseScopedCursor(
  cursor: string,
): { readonly workspaceId: string; readonly projectId: string; readonly sequence: bigint } | null {
  const parts = cursor.split(':');
  if (parts.length !== 3) return null;
  const [workspaceId, projectId, rawSeq] = parts;
  if (!workspaceId || !projectId || !rawSeq) return null;
  if (!/^[0-9a-fA-F-]{36}$/.test(workspaceId) || !/^[0-9a-fA-F-]{36}$/.test(projectId)) {
    return null;
  }
  if (!/^(?:0|[1-9][0-9]*)$/.test(rawSeq)) return null;
  return { workspaceId, projectId, sequence: BigInt(rawSeq) };
}
