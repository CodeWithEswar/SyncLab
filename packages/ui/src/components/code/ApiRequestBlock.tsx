import { Badge } from '../primitives/Badge.js';
import { JsonViewer } from './JsonViewer.js';
import { cn } from '../../utils/cn.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRequestBlockProps {
  readonly method: HttpMethod;
  readonly endpoint: string;
  readonly status?: number;
  readonly durationMs?: number;
  readonly correlationId?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly requestBody?: unknown;
  readonly responseBody?: unknown;
  readonly illustrative?: boolean;
  readonly className?: string;
}

const METHOD_TONE = {
  GET: 'info',
  POST: 'success',
  PUT: 'warning',
  PATCH: 'warning',
  DELETE: 'danger',
} as const;

/**
 * Reusable HTTP request/response evidence panel with automatic header/body redaction (CODE-011).
 */
export function ApiRequestBlock({
  method,
  endpoint,
  status,
  durationMs,
  correlationId,
  headers,
  requestBody,
  responseBody,
  illustrative = false,
  className,
}: ApiRequestBlockProps) {
  return (
    <div
      data-ui-code="dark"
      className={cn(
        'min-w-0 space-y-3 overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-header)] p-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone={METHOD_TONE[method]} size="sm" className="shrink-0 whitespace-nowrap">
            {method}
          </Badge>
          <code className="break-all font-mono text-xs font-medium text-[var(--foreground)]">
            {endpoint}
          </code>
          {illustrative ? (
            <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
              Example
            </Badge>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono text-[0.6875rem] tabular-nums">
          {status !== undefined ? (
            <Badge
              tone={
                status >= 200 && status < 300 ? 'success' : status >= 400 ? 'danger' : 'warning'
              }
              size="sm"
              className="shrink-0 whitespace-nowrap"
            >
              HTTP {status}
            </Badge>
          ) : null}
          {durationMs !== undefined ? (
            <span className="whitespace-nowrap text-[var(--foreground-muted)]">
              {durationMs.toFixed(1)} ms
            </span>
          ) : null}
        </div>
      </div>

      {correlationId ? (
        <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
          correlation_id:{' '}
          <span className="text-[var(--foreground-secondary)]">{correlationId}</span>
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {headers ? (
          <JsonViewer title="Headers" value={headers} redactSecrets maxHeight={200} />
        ) : null}
        {requestBody !== undefined ? (
          <JsonViewer title="Request body" value={requestBody} redactSecrets maxHeight={240} />
        ) : null}
      </div>

      {responseBody !== undefined ? (
        <JsonViewer title="Response body" value={responseBody} redactSecrets maxHeight={260} />
      ) : null}
    </div>
  );
}
