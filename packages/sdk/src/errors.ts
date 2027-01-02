import { SDK_PACKAGE } from './generated.js';
export const SDK_VERSION = SDK_PACKAGE.version;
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
  readonly category: string;
  readonly retryable: boolean;
  readonly recommendedAction: string;
}

export const SDK_ERROR_METADATA: Readonly<Record<SdkErrorCode, SdkErrorMeta>> = {
  CONFIGURATION_INVALID: {
    category: 'configuration',
    retryable: false,
    recommendedAction: 'Fix invalid client configuration fields before calling createSyncClient().',
  },
  CLIENT_NOT_INITIALIZED: {
    category: 'lifecycle',
    retryable: false,
    recommendedAction: 'Call await client.initialize() before using collections or sync.',
  },
  CLIENT_DISPOSED: {
    category: 'lifecycle',
    retryable: false,
    recommendedAction: 'Create a new SyncClient instance; disposed clients cannot be reused.',
  },
  AUTHENTICATION_REQUIRED: {
    category: 'authentication',
    retryable: false,
    recommendedAction: 'Sign in or refresh the access token via your AuthProvider.',
  },
  AUTHORIZATION_DENIED: {
    category: 'authorization',
    retryable: false,
    recommendedAction: 'Verify workspace membership and RBAC permissions for this scope.',
  },
  STORAGE_UNAVAILABLE: {
    category: 'storage',
    retryable: true,
    recommendedAction: 'Verify local storage availability and retry initialization.',
  },
  STORAGE_CAPABILITY_MISSING: {
    category: 'capability',
    retryable: false,
    recommendedAction: 'Provide a storage adapter declaring all required capabilities.',
  },
  STORAGE_INTEGRITY_FAILURE: {
    category: 'storage',
    retryable: false,
    recommendedAction: 'Inspect local storage health and run recovery diagnostics.',
  },
  VALIDATION_FAILED: {
    category: 'validation',
    retryable: false,
    recommendedAction: 'Ensure the record payload satisfies the collection schema.',
  },
  REVISION_CONFLICT: {
    category: 'conflict',
    retryable: false,
    recommendedAction: 'Re-read the latest revision or submit a conflict resolution plan.',
  },
  NETWORK_UNAVAILABLE: {
    category: 'transport',
    retryable: true,
    recommendedAction: 'Keep mutations queued locally and sync when connectivity returns.',
  },
  REQUEST_TIMEOUT: {
    category: 'transport',
    retryable: true,
    recommendedAction: 'Reconcile pending receipt before retrying mutations.',
  },
  OUTCOME_UNKNOWN: {
    category: 'recovery',
    retryable: false,
    recommendedAction:
      'Preserve the original operationId and query receipt status; never resubmit as a new mutation.',
  },
  PROTOCOL_INCOMPATIBLE: {
    category: 'protocol',
    retryable: false,
    recommendedAction: 'Upgrade the SDK or API gateway to a compatible sync protocol version.',
  },
  SCHEMA_INCOMPATIBLE: {
    category: 'protocol',
    retryable: false,
    recommendedAction: 'Apply a compatible collection schema migration before syncing.',
  },
  RESOURCE_LIMIT_EXCEEDED: {
    category: 'resource',
    retryable: false,
    recommendedAction: 'Reduce batch size, payload size, or active query limit.',
  },
  OPERATION_CANCELLED: {
    category: 'lifecycle',
    retryable: false,
    recommendedAction:
      'Verify whether a local commit already completed; cancellation never implies server rollback.',
  },
  PLUGIN_INITIALIZATION_FAILED: {
    category: 'plugin',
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
  public readonly category: string;
  public readonly retryable: boolean;
  public readonly recommendedAction: string;
  public readonly correlationId: string | null;
  public readonly safeDetails: Readonly<Record<string, string | number | boolean | null>>;

  constructor(options: SdkErrorOptions) {
    super(options.message);
    this.name = 'SdkError';
    this.code = options.code;
    const meta = SDK_ERROR_METADATA[options.code];
    this.category = meta.category;
    this.retryable = meta.retryable;
    this.recommendedAction = meta.recommendedAction;
    this.correlationId =
      options.correlationId &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(options.correlationId)
        ? options.correlationId
        : null;
    const count = options.safeDetails?.['issueCount'];
    this.safeDetails = Object.freeze(
      typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
        ? { issueCount: count }
        : {},
    );
  }

  public toJSON(): Readonly<Record<string, unknown>> {
    return {
      schemaVersion: this.schemaVersion,
      name: this.name,
      code: this.code,
      category: this.category,
      message: this.recommendedAction,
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
  return new SdkError({
    code: fallbackCode,
    message: SDK_ERROR_METADATA[fallbackCode].recommendedAction,
  });
}
