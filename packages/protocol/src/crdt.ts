import { z } from 'zod';
import {
  deviceIdSchema,
  operationIdSchema,
  projectIdSchema,
  recordIdSchema,
  requestIdSchema,
  workspaceIdSchema,
} from './identifiers.js';
import { createRecordPayloadSchema, isoTimestampSchema } from './schemas.js';
import { PROTOCOL_VERSION } from './versions.js';

export const CRDT_WIRE_TYPES = [
  'g-counter',
  'pn-counter',
  'g-set',
  'or-set',
  'lww-register',
  'crdt-map',
] as const;

export type CrdtWireType = (typeof CRDT_WIRE_TYPES)[number];

export const crdtWireTypeSchema = z.enum(CRDT_WIRE_TYPES);

/**
 * Additive, versioned CRDT merge request wire contract (`sync.crdt.merge`).
 * Preserves existing CRUD `operationEnvelopeV1Schema` fingerprints untouched (`PRO-016`, `PRO-021`).
 */
export const crdtMergeRequestV1Schema = z
  .object({
    messageType: z.literal('sync.crdt.merge'),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    requestId: requestIdSchema,
    operationId: operationIdSchema.optional(),
    workspaceId: workspaceIdSchema,
    projectId: projectIdSchema,
    deviceId: deviceIdSchema,
    recordId: recordIdSchema,
    crdtType: crdtWireTypeSchema,
    crdtVersion: z.literal(1),
    localState: createRecordPayloadSchema(),
    remoteState: createRecordPayloadSchema(),
    createdAt: isoTimestampSchema,
  })
  .strict();

export type CrdtMergeRequestV1 = z.infer<typeof crdtMergeRequestV1Schema>;
