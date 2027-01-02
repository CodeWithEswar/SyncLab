/**
 * Formats a duration in milliseconds into a concise technical string.
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1) return `${(ms * 1000).toFixed(0)} µs`;
  if (ms < 1000) return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

/**
 * Formats a byte count into base-1024 human-readable technical units.
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'] as const;
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const unit = units[unitIndex] ?? 'TB';
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(2)} ${unit}`;
}

export type TimestampMode = 'time' | 'datetime' | 'iso' | 'date' | 'local' | 'relative';

/**
 * Formats a Date/timestamp into local clock/date text, relative text, or explicit UTC/ISO text.
 */
export function formatTimestamp(
  value: string | number | Date,
  mode: TimestampMode = 'datetime',
  nowMs: number = Date.now(),
): string {
  const date = value instanceof Date ? value : new Date(value);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return 'Invalid time';
  if (mode === 'iso') return date.toISOString();
  if (mode === 'time') {
    return date.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  if (mode === 'date') {
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  if (mode === 'local') {
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (mode === 'relative') {
    const diffSec = Math.round((nowMs - ts) / 1000);
    if (diffSec >= 0 && diffSec < 45) return 'Just now';
    if (diffSec >= 45 && diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`;
    if (diffSec >= 3600 && diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec >= 86_400 && diffSec < 86_400 * 7) return `${Math.floor(diffSec / 86_400)}d ago`;
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

/**
 * Safely serializes unknown values as pretty-printed JSON without throwing
 * on circular references or BigInt values.
 */
export function safeJsonStringify(value: unknown, space = 2): string {
  const seen = new WeakSet<object>();
  try {
    return (
      JSON.stringify(
        value,
        (_key, current: unknown) => {
          if (typeof current === 'bigint') return current.toString();
          if (typeof current === 'object' && current !== null) {
            if (seen.has(current)) return '[Circular]';
            seen.add(current);
          }
          return current;
        },
        space,
      ) ?? 'null'
    );
  } catch {
    return '[Unserializable value]';
  }
}
