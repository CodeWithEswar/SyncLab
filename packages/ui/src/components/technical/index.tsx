import type { ReactNode } from 'react';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { formatByteSize, formatDuration, safeJsonStringify } from '../../utils/format.js';
import { Timestamp } from '../data-display/index.js';
import { ConnectionIndicator } from '../feedback/index.js';
import { Tooltip } from '../overlays/index.js';

export function InlineCode({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <code
      className={cn(
        'rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 font-mono text-[0.75rem] text-[var(--foreground)]',
        className,
      )}
    >
      {children}
    </code>
  );
}

export function CodeBlock({
  code,
  language,
  className,
}: {
  readonly code: string;
  readonly language?: string;
  readonly className?: string;
}) {
  const { status, copy } = useCopyToClipboard();

  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-3 py-1.5">
        <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] uppercase">
          {language ?? 'text'}
        </span>
        <button
          type="button"
          onClick={() => void copy(code)}
          aria-label={status === 'copied' ? 'Code copied' : 'Copy code'}
          className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[0.6875rem] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
        >
          <Icon
            name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
            size={12}
          />
          <span>{status === 'copied' ? 'Copied' : status === 'error' ? 'Failed' : 'Copy'}</span>
        </button>
      </div>
      {/* Safe plain-text rendering — never uses dangerouslySetInnerHTML. */}
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-[var(--foreground-secondary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function JsonPreview({
  value,
  className,
}: {
  readonly value: unknown;
  readonly className?: string;
}) {
  return (
    <CodeBlock
      code={safeJsonStringify(value, 2)}
      language="json"
      {...(className !== undefined ? { className } : {})}
    />
  );
}

export function DeviceIdentifier({
  id,
  className,
}: {
  readonly id: string;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-mono text-xs text-[var(--foreground)]',
        className,
      )}
      title={`Device: ${id}`}
    >
      <Icon name="device" size={13} className="text-[var(--foreground-muted)]" />
      <span className="truncate">{id}</span>
    </span>
  );
}

export function OperationIdentifier({
  id,
  className,
}: {
  readonly id: string;
  readonly className?: string;
}) {
  return (
    <InlineCode className={cn('text-[var(--foreground-secondary)]', className)}>{id}</InlineCode>
  );
}

export function VersionLabel({
  version,
  className,
}: {
  readonly version: string;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--sidebar)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums',
        className,
      )}
    >
      {version}
    </span>
  );
}

export function TechnicalLabel({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        'font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-muted)] uppercase',
        className,
      )}
    >
      {children}
    </span>
  );
}

export type LogLevel = 'DEBUG' | 'INFO' | 'SYNC' | 'WARN' | 'ERROR';

const LOG_LEVEL_STYLE: Readonly<Record<LogLevel, string>> = {
  DEBUG: 'text-[var(--foreground-subtle)]',
  INFO: 'text-[var(--information-foreground)]',
  SYNC: 'text-[var(--success-foreground)]',
  WARN: 'text-[var(--warning-foreground)]',
  ERROR: 'text-[var(--danger-foreground)]',
};

export function LogLevelIndicator({ level }: { readonly level: LogLevel }) {
  return (
    <span
      className={cn(
        'inline-block w-12 shrink-0 font-mono text-[0.6875rem] font-medium tracking-[0.02em]',
        LOG_LEVEL_STYLE[level],
      )}
    >
      {level}
    </span>
  );
}

export function LogEntry({
  timestamp,
  level,
  message,
  className,
}: {
  readonly timestamp: string | number | Date;
  readonly level: LogLevel;
  readonly message: string;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-[var(--border)] px-3 py-2 font-mono text-xs last:border-b-0',
        className,
      )}
    >
      <Timestamp value={timestamp} mode="time" />
      <LogLevelIndicator level={level} />
      <span className="min-w-0 flex-1 break-words text-[var(--foreground-secondary)]">
        {message}
      </span>
    </div>
  );
}

export function DurationDisplay({
  ms,
  className,
}: {
  readonly ms: number;
  readonly className?: string;
}) {
  return (
    <span className={cn('font-mono text-xs text-[var(--foreground)] tabular-nums', className)}>
      {formatDuration(ms)}
    </span>
  );
}

export function ByteSizeDisplay({
  bytes,
  className,
}: {
  readonly bytes: number;
  readonly className?: string;
}) {
  return (
    <span className={cn('font-mono text-xs text-[var(--foreground)] tabular-nums', className)}>
      {formatByteSize(bytes)}
    </span>
  );
}

export function ConnectionStatus({ connected }: { readonly connected: boolean }) {
  return <ConnectionIndicator connected={connected} />;
}

export function KeyboardShortcut({
  keys,
  className,
}: {
  readonly keys: readonly string[];
  readonly className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {keys.map((key) => (
        <kbd
          key={key}
          className="rounded-[var(--radius-xs)] border border-[var(--border-strong)] bg-[var(--background)] px-1.5 py-0.5 font-mono text-[0.6875rem] leading-none text-[var(--foreground-muted)]"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}

export function TechnicalTooltip({
  label,
  detail,
  children,
}: {
  readonly label: string;
  readonly detail: string;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip
      content={
        <div className="space-y-0.5">
          <p className="font-mono text-[0.6875rem] font-medium text-[var(--foreground)]">{label}</p>
          <p className="text-xs text-[var(--foreground-muted)]">{detail}</p>
        </div>
      }
    >
      {children}
    </Tooltip>
  );
}
