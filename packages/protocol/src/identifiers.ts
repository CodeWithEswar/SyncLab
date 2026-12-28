import { z } from 'zod';

declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type OperationId = Brand<string, 'OperationId'>;
export type RequestId = Brand<string, 'RequestId'>;
export type BatchId = Brand<string, 'BatchId'>;
export type DeviceId = Brand<string, 'DeviceId'>;
export type WorkspaceId = Brand<string, 'WorkspaceId'>;
export type ProjectId = Brand<string, 'ProjectId'>;
export type CollectionId = Brand<string, 'CollectionId'>;
export type RecordId = Brand<string, 'RecordId'>;
export type StreamId = Brand<string, 'StreamId'>;
export type CorrelationId = Brand<string, 'CorrelationId'>;

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const uuidIdSchema = z.string().uuid();
export const streamIdSchema = z.string().trim().min(1).max(80).regex(SAFE_ID_REGEX);
export const correlationIdSchema = z.string().trim().min(8).max(128).regex(SAFE_ID_REGEX);

export const operationIdSchema = uuidIdSchema.transform((v) => v as OperationId);
export const requestIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(SAFE_ID_REGEX)
  .transform((v) => v as RequestId);
export const batchIdSchema = uuidIdSchema.transform((v) => v as BatchId);
export const deviceIdSchema = uuidIdSchema.transform((v) => v as DeviceId);
export const workspaceIdSchema = uuidIdSchema.transform((v) => v as WorkspaceId);
export const projectIdSchema = uuidIdSchema.transform((v) => v as ProjectId);
export const collectionIdSchema = uuidIdSchema.transform((v) => v as CollectionId);
export const recordIdSchema = uuidIdSchema.transform((v) => v as RecordId);
export const brandedStreamIdSchema = streamIdSchema.transform((v) => v as StreamId);
export const brandedCorrelationIdSchema = correlationIdSchema.transform((v) => v as CorrelationId);

/** Generates a CSPRNG UUIDv4 operation identifier using standard Web Crypto. */
export function generateOperationId(): OperationId {
  return globalThis.crypto.randomUUID() as OperationId;
}

export function generateRequestId(): RequestId {
  return globalThis.crypto.randomUUID() as RequestId;
}

export function generateBatchId(): BatchId {
  return globalThis.crypto.randomUUID() as BatchId;
}
