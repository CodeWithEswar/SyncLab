export type ProtocolErrorCode =
  | 'PROTOCOL_VERSION_UNSUPPORTED'
  | 'MESSAGE_TYPE_UNSUPPORTED'
  | 'INVALID_MESSAGE'
  | 'INVALID_IDENTIFIER'
  | 'INVALID_OPERATION'
  | 'INVALID_PAYLOAD'
  | 'INVALID_REVISION'
  | 'INVALID_CURSOR'
  | 'INVALID_CHECKPOINT'
  | 'BATCH_LIMIT_EXCEEDED'
  | 'PAYLOAD_LIMIT_EXCEEDED'
  | 'DUPLICATE_OPERATION_ID'
  | 'RESOURCE_SCOPE_MISMATCH'
  | 'SCHEMA_VERSION_UNSUPPORTED'
  | 'AUTHENTICATION_REQUIRED'
  | 'AUTHORIZATION_DENIED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'OPERATION_OUTCOME_UNKNOWN'
  | 'RESYNC_REQUIRED'
  | 'INTERNAL_PROTOCOL_ERROR';

export type RetryDisposition =
  | 'never'
  | 'retry-same-operation'
  | 'refresh-authentication'
  | 'resolve-conflict'
  | 'upgrade-protocol'
  | 'resynchronize'
  | 'verify-outcome';

export interface ProtocolErrorCatalogEntry {
  readonly code: ProtocolErrorCode;
  readonly retry: RetryDisposition;
  readonly summary: string;
}

export const PROTOCOL_ERROR_CATALOG: Readonly<
  Record<ProtocolErrorCode, ProtocolErrorCatalogEntry>
> = {
  PROTOCOL_VERSION_UNSUPPORTED: {
    code: 'PROTOCOL_VERSION_UNSUPPORTED',
    retry: 'upgrade-protocol',
    summary: 'No mutually supported protocol version exists.',
  },
  MESSAGE_TYPE_UNSUPPORTED: {
    code: 'MESSAGE_TYPE_UNSUPPORTED',
    retry: 'never',
    summary: 'The supplied message type is not recognized by this protocol version.',
  },
  INVALID_MESSAGE: {
    code: 'INVALID_MESSAGE',
    retry: 'never',
    summary: 'Message envelope failed schema or structural validation.',
  },
  INVALID_IDENTIFIER: {
    code: 'INVALID_IDENTIFIER',
    retry: 'never',
    summary: 'One or more identifiers failed format validation.',
  },
  INVALID_OPERATION: {
    code: 'INVALID_OPERATION',
    retry: 'never',
    summary: 'Operation fields violate mutation semantics (e.g., create with baseRevision).',
  },
  INVALID_PAYLOAD: {
    code: 'INVALID_PAYLOAD',
    retry: 'never',
    summary: 'Payload contains unsupported values, excessive depth, or forbidden keys.',
  },
  INVALID_REVISION: {
    code: 'INVALID_REVISION',
    retry: 'never',
    summary: 'Revision must be a non-negative decimal integer string.',
  },
  INVALID_CURSOR: {
    code: 'INVALID_CURSOR',
    retry: 'resynchronize',
    summary: 'Cursor format or scope is invalid.',
  },
  INVALID_CHECKPOINT: {
    code: 'INVALID_CHECKPOINT',
    retry: 'never',
    summary: 'Checkpoint cursor violates stream progress rules.',
  },
  BATCH_LIMIT_EXCEEDED: {
    code: 'BATCH_LIMIT_EXCEEDED',
    retry: 'never',
    summary: 'Batch exceeds maximum operation count.',
  },
  PAYLOAD_LIMIT_EXCEEDED: {
    code: 'PAYLOAD_LIMIT_EXCEEDED',
    retry: 'never',
    summary: 'UTF-8 encoded request or operation exceeds configured byte limit.',
  },
  DUPLICATE_OPERATION_ID: {
    code: 'DUPLICATE_OPERATION_ID',
    retry: 'never',
    summary: 'Duplicate operationId appeared within the same batch.',
  },
  RESOURCE_SCOPE_MISMATCH: {
    code: 'RESOURCE_SCOPE_MISMATCH',
    retry: 'never',
    summary: 'Nested operations do not match the declared workspace, project, or device scope.',
  },
  SCHEMA_VERSION_UNSUPPORTED: {
    code: 'SCHEMA_VERSION_UNSUPPORTED',
    retry: 'upgrade-protocol',
    summary: 'Collection schema version is unsupported.',
  },
  AUTHENTICATION_REQUIRED: {
    code: 'AUTHENTICATION_REQUIRED',
    retry: 'refresh-authentication',
    summary: 'A valid verified identity token is required.',
  },
  AUTHORIZATION_DENIED: {
    code: 'AUTHORIZATION_DENIED',
    retry: 'never',
    summary: 'Authenticated identity is not permitted to access this resource.',
  },
  CAPABILITY_UNSUPPORTED: {
    code: 'CAPABILITY_UNSUPPORTED',
    retry: 'never',
    summary: 'Requested synchronization capability is not yet implemented by the server.',
  },
  RATE_LIMITED: {
    code: 'RATE_LIMITED',
    retry: 'retry-same-operation',
    summary: 'Request rate limit exceeded; retry later with the same operation ID.',
  },
  SERVICE_UNAVAILABLE: {
    code: 'SERVICE_UNAVAILABLE',
    retry: 'retry-same-operation',
    summary: 'Service temporarily unavailable without committing mutations.',
  },
  OPERATION_OUTCOME_UNKNOWN: {
    code: 'OPERATION_OUTCOME_UNKNOWN',
    retry: 'verify-outcome',
    summary: 'Cannot confirm whether the operation committed; verify receipt before retrying.',
  },
  RESYNC_REQUIRED: {
    code: 'RESYNC_REQUIRED',
    retry: 'resynchronize',
    summary: 'Client cursor is outside retained history; full resynchronization required.',
  },
  INTERNAL_PROTOCOL_ERROR: {
    code: 'INTERNAL_PROTOCOL_ERROR',
    retry: 'verify-outcome',
    summary: 'Unexpected internal error while handling protocol message.',
  },
};

export interface ProtocolValidationIssue {
  readonly path: string;
  readonly code: ProtocolErrorCode;
  readonly message: string;
}

export class ProtocolError extends Error {
  public readonly code: ProtocolErrorCode;
  public readonly retry: RetryDisposition;
  public readonly issues: readonly ProtocolValidationIssue[];
  public readonly correlationId: string | undefined;

  constructor(
    code: ProtocolErrorCode,
    message: string,
    options?: {
      readonly issues?: readonly ProtocolValidationIssue[];
      readonly correlationId?: string;
      readonly cause?: unknown;
    },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProtocolError';
    this.code = code;
    this.retry = PROTOCOL_ERROR_CATALOG[code].retry;
    this.issues = options?.issues ?? [];
    this.correlationId = options?.correlationId;
  }
}
