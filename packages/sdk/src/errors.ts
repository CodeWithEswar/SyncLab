export const SDK_VERSION = '0.1.0-alpha.1' as const;
export const SDK_ERROR_SCHEMA_VERSION = 1 as const;

export const SDK_ERROR_CODES = [
  'CONFIGURATION_INVALID',
  'CLIENT_NOT_INITIALIZED',
  'CLIENT_DISPOSED',
  'AUTHENTICATION_REQUIRED',
  'AUTHORIZATION_DENIED',
  'STORAGE_UNAVAILABLE',
  'STORAGE_CAPABILITY_MISSING',
  'STORAGE_INTEGRITY_FAILURE',
  'VALIDATION_FAILED',
  'REVISION_CONFLICT',
  'NETWORK_UNAVAILABLE',
  'REQUEST_TIMEOUT',
  'OUTCOME_UNKNOWN',
  'PROTOCOL_INCOMPATIBLE',
  'SCHEMA_INCOMPATIBLE',
  'RESOURCE_LIMIT_EXCEEDED',
  'OPERATION_CANCELLED',
  'PLUGIN_INITIALIZATION_FAILED',
] as const;

export type SdkErrorCode = (typeof SDK_ERROR_CODES)[number];

export interface SdkErrorMeta {
  readonly retryable: boolean;
  readonly recommendedAction: string;
}

export const SDK_ERROR_METADATA: Readonly<Record<SdkErrorCode, SdkErrorMeta>> = {
  CONFIGURATION_INVALID: {
    retryable: false,
    recommendedAction: 'Fix invalid client configuration fields before calling createSyncClient().',
  },
  CLIENT_NOT_INITIALIZED: {
    retryable: false,
    recommendedAction: 'Call await client.initialize() before using collections or sync.',
  },
  CLIENT_DISPOSED: {
    retryable: false,
    recommendedAction: 'Create a new SyncClient instance; disposed clients cannot be reused.',
  },
  AUTHENTICATION_REQUIRED: {
    retryable: false,
    recommendedAction: 'Sign in or refresh the access token via your AuthProvider.',
  },
  AUTHORIZATION_DENIED: {
    retryable: false,
    recommendedAction: 'Verify workspace membership and RBAC permissions for this scope.',
  },
  STORAGE_UNAVAILABLE: {
    retryable: true,
    recommendedAction: 'Verify local storage availability and retry initialization.',
  },
  STORAGE_CAPABILITY_MISSING: {
    retryable: false,
    recommendedAction: 'Provide a storage adapter declaring all required capabilities.',
  },
  STORAGE_INTEGRITY_FAILURE: {
    retryable: false,
    recommendedAction: 'Inspect local storage health and run recovery diagnostics.',
  },
  VALIDATION_FAILED: {
    retryable: false,
    recommendedAction: 'Ensure the record payload satisfies the collection schema.',
  },
  REVISION_CONFLICT: {
    retryable: false,
    recommendedAction: 'Re-read the latest revision or submit a conflict resolution plan.',
  },
  NETWORK_UNAVAILABLE: {
    retryable: true,
    recommendedAction: 'Keep mutations queued locally and sync when connectivity returns.',
  },
  REQUEST_TIMEOUT: {
    retryable: true,
    recommendedAction: 'Reconcile pending receipt before retrying mutations.',
  },
  OUTCOME_UNKNOWN: {
    retryable: false,
    recommendedAction:
      'Preserve the original operationId and query receipt status; never resubmit as a new mutation.',
  },
  PROTOCOL_INCOMPATIBLE: {
    retryable: false,
    recommendedAction: 'Upgrade the SDK or API gateway to a compatible sync protocol version.',
  },
  SCHEMA_INCOMPATIBLE: {
    retryable: false,
    recommendedAction: 'Apply a compatible collection schema migration before syncing.',
  },
  RESOURCE_LIMIT_EXCEEDED: {
    retryable: false,
    recommendedAction: 'Reduce batch size, payload size, or active query limit.',
  },
  OPERATION_CANCELLED: {
    retryable: false,
    recommendedAction:
      'Verify whether a local commit already completed; cancellation never implies server rollback.',
  },
  PLUGIN_INITIALIZATION_FAILED: {
    retryable: false,
    recommendedAction: 'Inspect plugin dependencies, version compatibility, and setup errors.',
  },
};

export interface SdkErrorOptions {
  readonly code: SdkErrorCode;
  readonly message: string;
  readonly correlationId?: string;
  readonly safeDetails?: Readonly<Record<string, string | number | boolean | null>>;
}

/**
 * Structured, versioned public SDK error (`SDK-016`, `SDK-019`).
 * Never exposes SQL statements, credentials, or raw server stack traces.
 */
export class SdkError extends Error {
  public readonly schemaVersion = SDK_ERROR_SCHEMA_VERSION;
  public readonly code: SdkErrorCode;
  public readonly retryable: boolean;
  public readonly recommendedAction: string;
  public readonly correlationId: string | null;
  public readonly safeDetails: Readonly<Record<string, string | number | boolean | null>>;

  constructor(options: SdkErrorOptions) {
    super(options.message);
    this.name = 'SdkError';
    this.code = options.code;
    const meta = SDK_ERROR_METADATA[options.code];
    this.retryable = meta.retryable;
    this.recommendedAction = meta.recommendedAction;
    this.correlationId = options.correlationId ?? null;
    this.safeDetails = options.safeDetails ?? {};
  }

  public toJSON(): Readonly<Record<string, unknown>> {
    return {
      schemaVersion: this.schemaVersion,
      name: this.name,
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      recommendedAction: this.recommendedAction,
      correlationId: this.correlationId,
      safeDetails: this.safeDetails,
    };
  }
}

export function isSdkError(error: unknown): error is SdkError {
  return error instanceof SdkError;
}

export function toSdkError(
  error: unknown,
  fallbackCode: SdkErrorCode = 'STORAGE_UNAVAILABLE',
): SdkError {
  if (error instanceof SdkError) return error;
  const message =
    error instanceof Error && error.message.trim().length > 0
      ? error.message.slice(0, 240)
      : 'Unexpected SDK error.';
  return new SdkError({ code: fallbackCode, message });
}
