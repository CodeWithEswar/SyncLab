import { resolve, sep } from 'node:path';
import { FORBIDDEN_CONFIG_KEYS } from './contracts.js';

/**
 * Strips ANSI/CSI, OSC, carriage-return spoofing, and unsafe control characters (`CLI-020`).
 * Uses an O(n) character-code scanner to avoid control-regex literals and ReDoS risks.
 */
export function sanitizeTerminalText(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const code = input.charCodeAt(i);
    if (code === 0x1b) {
      const next = input.charCodeAt(i + 1);
      // OSC sequence: ESC ] ... (BEL | ESC \)
      if (next === 0x5d) {
        i += 2;
        while (i < input.length) {
          const c = input.charCodeAt(i);
          if (c === 0x07) {
            i += 1;
            break;
          }
          if (c === 0x1b && input.charCodeAt(i + 1) === 0x5c) {
            i += 2;
            break;
          }
          i += 1;
        }
        continue;
      }
      // CSI sequence: ESC [ ... final byte 0x40..0x7e
      if (next === 0x5b) {
        i += 2;
        while (i < input.length) {
          const c = input.charCodeAt(i);
          i += 1;
          if (c >= 0x40 && c <= 0x7e) break;
        }
        continue;
      }
      i += 1;
      continue;
    }
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f ||
      code === 0x0d
    ) {
      i += 1;
      continue;
    }
    out += input[i] ?? '';
    i += 1;
  }
  return out;
}

/**
 * Validates and resolves a project scaffolding destination inside `rootDir` (`CLI-016`, `CLI-017`).
 * Blocks path traversal (`..`), null bytes, absolute path escapes, and unsafe project names.
 */
export function safeResolveDestination(rootDir: string, targetName: string): string {
  if (typeof targetName !== 'string' || targetName.includes('\0')) {
    throw new Error('Destination name contains forbidden null bytes.');
  }
  const trimmed = targetName.trim();
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(trimmed)) {
    throw new Error('Project name must match ^[a-z0-9][a-z0-9_-]{1,63}$.');
  }
  const absRoot = resolve(rootDir);
  const absTarget = resolve(absRoot, trimmed);
  const prefix = absRoot.endsWith(sep) ? absRoot : `${absRoot}${sep}`;
  if (!absTarget.startsWith(prefix)) {
    throw new Error('Destination escapes authorized root directory.');
  }
  return absTarget;
}

/**
 * Safe POSIX single-quote escaping for command previews and completion scripts.
 */
export function quotePosixArg(arg: string): string {
  if (/^[a-zA-Z0-9._:/=-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, "'\\''")}'`;
}

/**
 * Safe PowerShell single-quote escaping for command previews and completion scripts.
 */
export function quotePowerShellArg(arg: string): string {
  if (/^[a-zA-Z0-9._:/=-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, "''")}'`;
}

const SENSITIVE_KEY_PATTERN = /(token|secret|password|key|cookie|auth|credential)/i;

/**
 * Checks recursively for prototype-pollution keys inside parsed JSON configs (`CLI-018`).
 */
export function hasPrototypePollutionKey(input: unknown, depth = 0): boolean {
  if (depth > 10 || typeof input !== 'object' || input === null) return false;
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_CONFIG_KEYS.has(key)) return true;
    const val = (input as Record<string, unknown>)[key];
    if (typeof val === 'object' && val !== null && hasPrototypePollutionKey(val, depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Recursively redacts sensitive field values before terminal/JSON display (`CLI-008`).
 */
export function redactConfigObject(input: unknown, depth = 0): unknown {
  if (depth > 10 || input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map((item) => redactConfigObject(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_CONFIG_KEYS.has(k)) continue;
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactConfigObject(v, depth + 1);
    }
  }
  return out;
}

/**
 * BigInt-safe JSON serialization converting BigInt values to decimal strings (`CLI-005`).
 */
export function safeJsonStringify(value: unknown, pretty = true): string {
  return JSON.stringify(
    value,
    (_key, val: unknown) => (typeof val === 'bigint' ? val.toString() : val),
    pretty ? 2 : undefined,
  );
}
