import {
  DEFAULT_PROTOCOL_LIMITS,
  measureEncodedBytes,
  pullResponseV1Schema,
  pushResponseV1Schema,
  resyncRequiredSchema,
  snapshotBootstrapResponseV1Schema,
  type PullRequestV1,
  type PushRequestV1,
  type SnapshotBootstrapRequestV1,
} from '@synclab/protocol';
import type {
  PullTransportAdapter,
  PullTransportResult,
  SnapshotTransportResult,
} from './pull/types.js';
import type { PushTransportAdapter, PushTransportResult, SyncErrorCategory } from './types.js';

export interface HttpSyncTransportOptions {
  readonly baseUrl: string;
  readonly getAccessToken: () => Promise<string | null>;
  readonly requireHttps?: boolean;
  readonly maxResponseBytes?: number;
  readonly defaultTimeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

// Enforce limits while reading the decoded stream, even without Content-Length.
export async function readBoundedResponse(
  response: Response,
  limit: number,
): Promise<string | null> {
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new RangeError('Invalid response limit.');
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0,
    text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      total += chunk.value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function classifyHttpStatus(status: number): SyncErrorCategory {
  if (status === 401) return 'authentication_required';
  if (status === 403) return 'authorization_denied';
  if (status === 429) return 'rate_limited';
  if (status === 400 || status === 422) return 'validation_failed';
  if (status >= 500) return 'server_unavailable';
  return 'transport_failed';
}

function validateApiBaseUrl(rawUrl: string, requireHttps: boolean): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Sync API base URL must use http:// or https://.');
  }
  if (
    requireHttps &&
    parsed.protocol !== 'https:' &&
    parsed.hostname !== 'localhost' &&
    parsed.hostname !== '127.0.0.1'
  ) {
    throw new Error('Production Sync API base URL must use HTTPS.');
  }
  return rawUrl.replace(/\/+$/, '');
}

/**
 * Framework-independent HTTP transport executing authenticated `POST /v1/sync/push` requests.
 * - Never retries POST requests automatically (`PUSH-008`, `PUSH-011`).
 * - Never logs or leaks bearer tokens in URLs, errors, or diagnostics.
 * - Caps response size and validates the response envelope at runtime.
 */
export class HttpSyncTransport implements PushTransportAdapter, PullTransportAdapter {
  private readonly baseUrl: string;
  private readonly getAccessToken: () => Promise<string | null>;
  private readonly maxResponseBytes: number;
  private readonly defaultTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpSyncTransportOptions) {
    this.baseUrl = validateApiBaseUrl(options.baseUrl, options.requireHttps ?? true);
    this.getAccessToken = options.getAccessToken;
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_PROTOCOL_LIMITS.maxRequestBytes;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 15_000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  public async push(
    request: PushRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<PushTransportResult> {
    const requestId = options?.correlationId ?? request.requestId;
    const body = JSON.stringify(request);
    const encodedRequestBytes = measureEncodedBytes(body);
    const started = performance.now();

    if (encodedRequestBytes > DEFAULT_PROTOCOL_LIMITS.maxRequestBytes) {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        batchId: request.batchId,
        encodedRequestBytes,
        durationMs: 0,
        error: {
          kind: 'http_error',
          category: 'validation_failed',
          code: 'PAYLOAD_LIMIT_EXCEEDED',
          message: 'Serialized push batch exceeds maximum request byte limit.',
        },
      };
    }

    const token = await this.getAccessToken();
    if (!token) {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        batchId: request.batchId,
        encodedRequestBytes,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        error: {
          kind: 'http_error',
          category: 'authentication_required',
          code: 'AUTH_REQUIRED',
          message: 'Sign in required before pushing synchronization changes.',
        },
      };
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = Math.max(100, Math.min(60_000, options?.timeoutMs ?? this.defaultTimeoutMs));
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        return {
          ok: false,
          httpStatus: null,
          requestId,
          batchId: request.batchId,
          encodedRequestBytes,
          durationMs: 0,
          error: {
            kind: 'aborted',
            category: 'outcome_unknown',
            code: 'REQUEST_ABORTED',
            message: 'Push request was cancelled before dispatch.',
          },
        };
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/v1/sync/push`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          'x-request-id': requestId,
        },
        body,
        signal: controller.signal,
      });

      const text = await readBoundedResponse(response, this.maxResponseBytes);
      const durationMs = Math.round((performance.now() - started) * 100) / 100;

      if (text === null) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          batchId: request.batchId,
          encodedRequestBytes,
          durationMs,
          error: {
            kind: 'response_too_large',
            category: 'response_invalid',
            code: 'RESPONSE_TOO_LARGE',
            message: 'Server push response exceeded configured byte limit.',
          },
        };
      }

      if (!response.ok) {
        let code = `HTTP_${response.status}`;
        let message = `Synchronization API returned HTTP ${response.status}.`;
        try {
          const parsedErr = JSON.parse(text) as { error?: { code?: unknown; message?: unknown } };
          if (typeof parsedErr?.error?.code === 'string') code = parsedErr.error.code;
          if (typeof parsedErr?.error?.message === 'string') message = parsedErr.error.message;
        } catch {
          // Keep safe generic HTTP message
        }
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          batchId: request.batchId,
          encodedRequestBytes,
          durationMs,
          error: {
            kind: 'http_error',
            category: classifyHttpStatus(response.status),
            code,
            message,
          },
        };
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(text);
      } catch {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          batchId: request.batchId,
          encodedRequestBytes,
          durationMs,
          error: {
            kind: 'response_invalid',
            category: 'response_invalid',
            code: 'RESPONSE_INVALID_JSON',
            message: 'Push response was not valid JSON; operation outcomes remain unknown.',
          },
        };
      }

      const validated = pushResponseV1Schema.safeParse(rawJson);
      if (!validated.success) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          batchId: request.batchId,
          encodedRequestBytes,
          durationMs,
          error: {
            kind: 'response_invalid',
            category: 'response_invalid',
            code: 'RESPONSE_SCHEMA_INVALID',
            message: 'Push response failed protocol schema validation.',
          },
        };
      }

      return {
        ok: true,
        httpStatus: response.status,
        requestId,
        batchId: request.batchId,
        encodedRequestBytes,
        durationMs,
        response: validated.data,
      };
    } catch {
      const durationMs = Math.round((performance.now() - started) * 100) / 100;
      return {
        ok: false,
        httpStatus: null,
        requestId,
        batchId: request.batchId,
        encodedRequestBytes,
        durationMs,
        error: {
          kind: timedOut ? 'timeout' : options?.signal?.aborted ? 'aborted' : 'network',
          category: 'outcome_unknown',
          code: timedOut
            ? 'REQUEST_TIMEOUT'
            : options?.signal?.aborted
              ? 'REQUEST_ABORTED'
              : 'NETWORK_ERROR',
          message: timedOut
            ? 'Push request timed out; authoritative outcome is unknown.'
            : options?.signal?.aborted
              ? 'Push request was aborted; authoritative outcome is unknown.'
              : 'Network interruption during push; authoritative outcome is unknown.',
        },
      };
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  public async pull(
    request: PullRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<PullTransportResult> {
    const requestId = options?.correlationId ?? request.requestId;
    const started = performance.now();
    const token = await this.getAccessToken();
    if (!token) {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        durationMs: 0,
        error: {
          category: 'authentication_required',
          code: 'AUTH_REQUIRED',
          message: 'Sign in required before pulling remote changes.',
        },
      };
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/v1/sync/pull`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          'x-request-id': requestId,
        },
        body: JSON.stringify(request),
        ...(options?.signal ? { signal: options.signal } : {}),
      });
      const text = await readBoundedResponse(response, this.maxResponseBytes);
      const durationMs = Math.round((performance.now() - started) * 100) / 100;
      if (text === null) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: 'response_invalid',
            code: 'RESPONSE_TOO_LARGE',
            message: 'Pull response exceeded configured byte limit.',
          },
        };
      }
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: 'response_invalid',
            code: 'RESPONSE_INVALID_JSON',
            message: 'Pull response was not valid JSON.',
          },
        };
      }
      if (response.status === 409 || response.status === 410) {
        const resync = resyncRequiredSchema.safeParse(raw);
        if (resync.success) {
          return {
            ok: false,
            httpStatus: response.status,
            requestId,
            durationMs,
            resyncRequired: resync.data,
          };
        }
      }
      if (!response.ok) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: classifyHttpStatus(response.status),
            code: `HTTP_${response.status}`,
            message: `Pull API returned HTTP ${response.status}.`,
          },
        };
      }
      const parsed = pullResponseV1Schema.safeParse(raw);
      if (!parsed.success) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: 'response_invalid',
            code: 'RESPONSE_SCHEMA_INVALID',
            message: 'Pull response failed protocol schema validation.',
          },
        };
      }
      return {
        ok: true,
        httpStatus: response.status,
        requestId,
        durationMs,
        response: parsed.data,
      };
    } catch {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        error: {
          category: 'transport_failed',
          code: 'NETWORK_ERROR',
          message: 'Network error during pull request.',
        },
      };
    }
  }

  public async bootstrap(
    request: SnapshotBootstrapRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<SnapshotTransportResult> {
    const requestId = options?.correlationId ?? request.requestId;
    const started = performance.now();
    const token = await this.getAccessToken();
    if (!token) {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        durationMs: 0,
        error: {
          category: 'authentication_required',
          code: 'AUTH_REQUIRED',
          message: 'Sign in required before bootstrapping snapshot.',
        },
      };
    }
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/v1/sync/bootstrap`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          'x-request-id': requestId,
        },
        body: JSON.stringify(request),
        ...(options?.signal ? { signal: options.signal } : {}),
      });
      const text = await readBoundedResponse(response, this.maxResponseBytes);
      const durationMs = Math.round((performance.now() - started) * 100) / 100;
      if (text === null)
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: 'response_invalid',
            code: 'RESPONSE_TOO_LARGE',
            message: 'Bootstrap response exceeded configured byte limit.',
          },
        };
      if (!response.ok) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: classifyHttpStatus(response.status),
            code: `HTTP_${response.status}`,
            message: `Bootstrap API returned HTTP ${response.status}.`,
          },
        };
      }
      const parsed = snapshotBootstrapResponseV1Schema.safeParse(JSON.parse(text));
      if (!parsed.success) {
        return {
          ok: false,
          httpStatus: response.status,
          requestId,
          durationMs,
          error: {
            category: 'response_invalid',
            code: 'RESPONSE_SCHEMA_INVALID',
            message: 'Snapshot response failed protocol schema validation.',
          },
        };
      }
      return {
        ok: true,
        httpStatus: response.status,
        requestId,
        durationMs,
        response: parsed.data,
      };
    } catch {
      return {
        ok: false,
        httpStatus: null,
        requestId,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        error: {
          category: 'transport_failed',
          code: 'NETWORK_ERROR',
          message: 'Network error during snapshot bootstrap.',
        },
      };
    }
  }
}
