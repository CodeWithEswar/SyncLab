export type SystemStateKind =
  | 'initializing'
  | 'auth-initializing'
  | 'route-loading'
  | 'data-fetching'
  | 'revalidating'
  | 'synchronizing'
  | 'offline'
  | 'empty'
  | 'no-results'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'missing-resource'
  | 'render-error'
  | 'api-error'
  | 'storage-error'
  | 'recovery-required'
  | 'service-unavailable'
  | 'maintenance'
  | 'rate-limited'
  | 'session-expired';

export type SystemStateScope =
  'document' | 'content' | 'page' | 'panel' | 'card' | 'table' | 'inline';

export interface SanitizedErrorDiagnostic {
  readonly category: string;
  readonly message: string;
  readonly referenceId?: string;
  readonly route?: string;
  readonly appVersion?: string;
  readonly correlationId?: string;
  readonly recoveryHint?: string;
  readonly statusCode?: number;
}
