import {
  PROTOCOL_VERSION,
  type CapabilityDescriptor,
  type ProtocolCapability,
  type ProtocolErrorCatalogEntry,
  type ProtocolErrorCode,
  type ProtocolLimits,
  type ProtocolValidationResult,
  type ProtocolVersionMetadata,
} from '@synclab/protocol';
import type { ProjectOperationDetailResponse } from '../operation-studio/operations-api';
import { apiRequest } from '../workspaces/workspace-api';

export type ExampleKind =
  | 'update'
  | 'create'
  | 'delete'
  | 'handshake'
  | 'push'
  | 'pull'
  | 'checkpoint'
  | 'crdt';
export type MessageSourceMode = 'sandbox' | 'project';
export type EditorViewMode = 'fields' | 'json';

export const SYNTHETIC_IDS = {
  ws: '00000000-0000-4000-8000-0000000000a1',
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op1: '00000000-0000-4000-8000-0000000000f1',
  batch: '00000000-0000-4000-8000-000000000099',
} as const;

export const EXAMPLE_OPTIONS = [
  { value: 'update', label: 'Update operation' },
  { value: 'create', label: 'Create operation' },
  { value: 'delete', label: 'Delete operation' },
  { value: 'handshake', label: 'Handshake request' },
  { value: 'push', label: 'Push batch request' },
  { value: 'pull', label: 'Pull request' },
  { value: 'checkpoint', label: 'Checkpoint ack' },
  { value: 'crdt', label: 'CRDT merge request' },
] as const;

export function buildSyntheticExample(kind: ExampleKind): string {
  const baseOp = {
    protocolVersion: PROTOCOL_VERSION,
    operationId: SYNTHETIC_IDS.op1,
    workspaceId: SYNTHETIC_IDS.ws,
    projectId: SYNTHETIC_IDS.proj,
    deviceId: SYNTHETIC_IDS.dev,
    collectionId: SYNTHETIC_IDS.col,
    recordId: SYNTHETIC_IDS.rec,
    schemaVersion: 1,
    createdAt: '2026-12-28T07:00:00.000Z',
  };

  let obj: unknown;
  switch (kind) {
    case 'create':
      obj = {
        ...baseOp,
        operation: { type: 'create', payload: { product: 'Laptop', qty: 100 } },
        baseRevision: null,
      };
      break;
    case 'delete':
      obj = { ...baseOp, operation: { type: 'delete' }, baseRevision: '2' };
      break;
    case 'handshake':
      obj = {
        messageType: 'handshake.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-1',
        deviceId: SYNTHETIC_IDS.dev,
        projectId: SYNTHETIC_IDS.proj,
        supportedVersions: [1],
        capabilities: ['protocol-validation', 'operation-fingerprints'],
      };
      break;
    case 'push':
      obj = {
        messageType: 'sync.push.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-push',
        batchId: SYNTHETIC_IDS.batch,
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        operations: [
          {
            ...baseOp,
            operation: { type: 'update', payload: { product: 'Laptop', qty: 90 } },
            baseRevision: '1',
          },
        ],
      };
      break;
    case 'pull':
      obj = {
        messageType: 'sync.pull.request',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-pull',
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        streamId: 'default',
        cursor: null,
        limit: 50,
      };
      break;
    case 'checkpoint':
      obj = {
        messageType: 'sync.checkpoint.ack',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-ack',
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        streamId: 'default',
        appliedCursor: `${SYNTHETIC_IDS.ws}:${SYNTHETIC_IDS.proj}:1`,
      };
      break;
    case 'crdt':
      obj = {
        messageType: 'sync.crdt.merge',
        protocolVersion: PROTOCOL_VERSION,
        requestId: 'req-synthetic-crdt',
        workspaceId: SYNTHETIC_IDS.ws,
        projectId: SYNTHETIC_IDS.proj,
        deviceId: SYNTHETIC_IDS.dev,
        recordId: SYNTHETIC_IDS.rec,
        crdtType: 'g-counter',
        crdtVersion: 1,
        localState: { counts: { 'replica-a': '2' } },
        remoteState: { counts: { 'replica-b': '3' } },
        createdAt: '2026-12-28T07:00:00.000Z',
      };
      break;
    case 'update':
    default:
      obj = {
        ...baseOp,
        operation: { type: 'update', payload: { product: 'Laptop', qty: 90 } },
        baseRevision: '1',
      };
  }
  return JSON.stringify(obj, null, 2);
}

/**
 * Reconstructs a read-only sanitized protocol view from an authorized project operation.
 * Always clearly marked as sanitized (never misrepresenting a redacted payload hash as original).
 */
export function buildSanitizedOperationEnvelope(
  workspaceId: string,
  projectId: string,
  detail: ProjectOperationDetailResponse,
): string {
  const op = detail.operation;
  const payloadObj =
    detail.sanitizedPayload && typeof detail.sanitizedPayload === 'object' && !Array.isArray(detail.sanitizedPayload)
      ? detail.sanitizedPayload
      : {};

  const operation =
    op.operationType === 'delete'
      ? { type: 'delete' as const }
      : { type: op.operationType, payload: payloadObj };

  const envelope = {
    protocolVersion: op.protocolVersion,
    operationId: op.operationId,
    workspaceId,
    projectId,
    deviceId: op.deviceId ?? SYNTHETIC_IDS.dev,
    collectionId: op.collectionId,
    recordId: op.recordId,
    operation,
    baseRevision: op.baseRevision !== null ? String(op.baseRevision) : null,
    schemaVersion: 1,
    createdAt: op.receivedAt,
  };
  return JSON.stringify(envelope, null, 2);
}

export interface ServerProtocolCapabilitiesResponse {
  readonly protocolVersion: number;
  readonly supportedVersions: readonly number[];
  readonly implementedCapabilities: readonly ProtocolCapability[];
  readonly plannedCapabilities: readonly ProtocolCapability[];
  readonly registry: readonly CapabilityDescriptor[];
  readonly compatibility: readonly ProtocolVersionMetadata[];
  readonly limits: ProtocolLimits;
}

export interface ServerProtocolValidationResponse {
  readonly valid: boolean;
  readonly messageType: string | null;
  readonly protocolVersion: number | null;
  readonly encodedBytes: number;
  readonly durationMs: number;
  readonly fingerprint?: string | null;
  readonly authorized: boolean | null;
  readonly executed: false;
  readonly note: string;
  readonly errorCode?: ProtocolErrorCode;
}

export async function fetchServerProtocolCapabilities(
  apiBaseUrl: string,
  signal?: AbortSignal,
): Promise<ServerProtocolCapabilitiesResponse> {
  const url = `${apiBaseUrl.replace(/\/+$/, '')}/v1/protocol/capabilities`;
  const response = await fetch(url, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error(`Server returned HTTP ${response.status}`);
  }
  return (await response.json()) as ServerProtocolCapabilitiesResponse;
}

export function validateMessageOnServer(
  apiBaseUrl: string,
  token: string,
  message: unknown,
  signal?: AbortSignal,
): Promise<ServerProtocolValidationResponse> {
  return apiRequest<ServerProtocolValidationResponse>(apiBaseUrl, '/v1/protocol/validate', token, {
    method: 'POST',
    body: JSON.stringify(message),
    ...(signal ? { signal } : {}),
  });
}

export interface ValidationOutcomeState {
  readonly revision: number;
  readonly result: ProtocolValidationResult;
  readonly serverCheck?: ServerProtocolValidationResponse | null;
}

export function formatRetryLabel(retry: ProtocolErrorCatalogEntry['retry']): string {
  switch (retry) {
    case 'never':
      return 'Non-retryable';
    case 'retry-same-operation':
      return 'Retry same ID';
    case 'refresh-authentication':
      return 'Refresh auth';
    case 'resolve-conflict':
      return 'Resolve conflict';
    case 'upgrade-protocol':
      return 'Upgrade protocol';
    case 'resynchronize':
      return 'Resynchronize';
    case 'verify-outcome':
      return 'Verify receipt';
  }
}

export function retryDispositionTone(
  retry: ProtocolErrorCatalogEntry['retry'],
): 'danger' | 'warning' | 'info' | 'neutral' {
  switch (retry) {
    case 'retry-same-operation':
      return 'info';
    case 'verify-outcome':
    case 'refresh-authentication':
    case 'resolve-conflict':
    case 'resynchronize':
      return 'warning';
    case 'upgrade-protocol':
      return 'neutral';
    case 'never':
    default:
      return 'danger';
  }
}

export function buildErrorExampleSnippet(code: ProtocolErrorCode): string {
  switch (code) {
    case 'PROTOCOL_VERSION_UNSUPPORTED':
      return JSON.stringify({ protocolVersion: 99, operationId: SYNTHETIC_IDS.op1 }, null, 2);
    case 'INVALID_OPERATION':
      return JSON.stringify(
        {
          protocolVersion: 1,
          operation: { type: 'create', payload: { qty: 10 } },
          baseRevision: '2',
        },
        null,
        2,
      );
    case 'INVALID_PAYLOAD':
      return JSON.stringify({ ['__proto__']: { polluted: true } }, null, 2);
    case 'DUPLICATE_OPERATION_ID':
      return JSON.stringify(
        {
          messageType: 'sync.push.request',
          operations: [{ operationId: SYNTHETIC_IDS.op1 }, { operationId: SYNTHETIC_IDS.op1 }],
        },
        null,
        2,
      );
    case 'RESOURCE_SCOPE_MISMATCH':
      return JSON.stringify(
        {
          workspaceId: SYNTHETIC_IDS.ws,
          operations: [{ workspaceId: '00000000-0000-4000-8000-0000000000ff' }],
        },
        null,
        2,
      );
    default:
      return buildSyntheticExample('update');
  }
}

export function formatByteCount(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

export function utf8ByteSize(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function truncateId(value: string, head = 8, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}
