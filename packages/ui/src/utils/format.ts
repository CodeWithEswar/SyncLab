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

/**
 * Formats a Date/timestamp into UTC ISO or short local clock text.
 */
export function formatTimestamp(
  value: string | number | Date,
  mode: 'time' | 'datetime' | 'iso' = 'datetime',
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid time';
  if (mode === 'iso') return date.toISOString();
  const iso = date.toISOString();
  if (mode === 'time') return iso.slice(11, 19);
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
