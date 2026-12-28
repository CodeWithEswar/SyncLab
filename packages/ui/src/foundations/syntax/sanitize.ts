/**
 * Security sanitization helpers for untrusted technical output (CODE-010, CODE-011).
 */

// Strips ANSI CSI/OSC/escape sequences without relying on raw control characters in ESLint rules.
const ANSI_PATTERN = new RegExp(
  `${String.fromCharCode(0x1b)}(?:\\[[0-9;?]*[ -/]*[@-~]|\\][^${String.fromCharCode(0x07)}]*(?:${String.fromCharCode(0x07)}|${String.fromCharCode(0x1b)}\\\\)|[@-Z\\\\-_])`,
  'g',
);

export function stripAnsi(input: string): string {
  return input.replace(ANSI_PATTERN, '');
}

/**
 * Produces a safe single-segment filename for client-side source downloads.
 */
export function sanitizeDownloadFilename(
  filename: string | undefined,
  fallbackExt: string,
): string {
  const safeExt = fallbackExt.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'txt';
  if (!filename) return `snippet.${safeExt}`;
  const base = filename
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/^\.+/, '')
    .replace(/-+/g, '-')
    .slice(0, 80);
  if (!base || base === '-') return `snippet.${safeExt}`;
  return base;
}

const SENSITIVE_KEY_PATTERN =
  /^(authorization|proxy-authorization|cookie|set-cookie|password|passwd|secret|api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|client[-_]?secret|private[-_]?key|service[-_]?role|bearer|token)$/i;

const SECRET_PREFIXES = ['sb_secret_', 'GOCSPX-', 'ghp_', 'sbp_', 'sk_live_'] as const;

export const REDACTED_MARKER = '[REDACTED]' as const;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.trim());
}

export function isSensitiveStringValue(value: string): boolean {
  if (/^bearer\s+\S+/i.test(value.trim())) return true;
  return SECRET_PREFIXES.some((prefix) => value.includes(prefix));
}

/**
 * Recursively redacts sensitive keys and known token formats from JSON-compatible values.
 * Applies depth limiting to prevent stack exhaustion on pathological inputs.
 */
export function redactSensitiveValue(value: unknown, maxDepth = 12, depth = 0): unknown {
  if (depth >= maxDepth) return '[MAX_DEPTH]';
  if (typeof value === 'string') {
    return isSensitiveStringValue(value) ? REDACTED_MARKER : value;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item, maxDepth, depth + 1));
  }
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = isSensitiveKey(key)
      ? REDACTED_MARKER
      : redactSensitiveValue(entry, maxDepth, depth + 1);
  }
  return output;
}

/**
 * Escapes a JSON object key or array index into RFC 6901 JSON Pointer format.
 */
export function toJsonPointer(segments: readonly (string | number)[]): string {
  if (segments.length === 0) return '';
  return segments
    .map((seg) => `/${String(seg).replaceAll('~', '~0').replaceAll('/', '~1')}`)
    .join('');
}
