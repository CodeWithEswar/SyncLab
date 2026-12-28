import { ProtocolError } from './errors.js';
import { DEFAULT_PROTOCOL_LIMITS, type ProtocolLimits } from './limits.js';

export const DANGEROUS_OBJECT_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Deterministic RFC 8785-aligned JSON canonicalizer (PRO-016).
 *
 * Guarantees identical output across Node.js and browsers:
 *   - Sorts object keys lexicographically by UTF-16 code units recursively.
 *   - Normalizes `-0` to `0`.
 *   - Preserves array ordering and Unicode strings verbatim.
 *   - Rejects non-finite numbers, `undefined`, functions, symbols, bigints,
 *     circular references, dangerous prototype keys, and excessive depth/size.
 */
export function canonicalizeJson(
  value: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): string {
  const seen = new WeakSet<object>();

  function serializeNode(node: unknown, depth: number, path: string): string {
    if (depth > limits.maxPayloadDepth) {
      throw new ProtocolError(
        'INVALID_PAYLOAD',
        `Payload exceeds maximum nesting depth (${limits.maxPayloadDepth}).`,
        { issues: [{ path, code: 'INVALID_PAYLOAD', message: 'Maximum depth exceeded.' }] },
      );
    }

    if (node === null) return 'null';

    const t = typeof node;
    if (t === 'boolean') return node ? 'true' : 'false';

    if (t === 'number') {
      const num = node as number;
      if (!Number.isFinite(num)) {
        throw new ProtocolError('INVALID_PAYLOAD', 'Non-finite numbers are not allowed.', {
          issues: [{ path, code: 'INVALID_PAYLOAD', message: 'Expected a finite number.' }],
        });
      }
      return Object.is(num, -0) ? '0' : JSON.stringify(num);
    }

    if (t === 'string') {
      const str = node as string;
      if (str.length > limits.maxStringLength) {
        throw new ProtocolError(
          'PAYLOAD_LIMIT_EXCEEDED',
          `String exceeds maximum length (${limits.maxStringLength}).`,
          { issues: [{ path, code: 'PAYLOAD_LIMIT_EXCEEDED', message: 'String too long.' }] },
        );
      }
      return JSON.stringify(str);
    }

    if (t !== 'object') {
      throw new ProtocolError(
        'INVALID_PAYLOAD',
        `Unsupported value type "${t}" in canonical JSON payload.`,
        { issues: [{ path, code: 'INVALID_PAYLOAD', message: `Unsupported type: ${t}.` }] },
      );
    }

    const obj = node as object;
    if (seen.has(obj)) {
      throw new ProtocolError('INVALID_PAYLOAD', 'Circular references are not allowed.', {
        issues: [{ path, code: 'INVALID_PAYLOAD', message: 'Circular reference detected.' }],
      });
    }
    seen.add(obj);

    try {
      if (Array.isArray(obj)) {
        if (obj.length > limits.maxArrayLength) {
          throw new ProtocolError(
            'PAYLOAD_LIMIT_EXCEEDED',
            `Array exceeds maximum length (${limits.maxArrayLength}).`,
            { issues: [{ path, code: 'PAYLOAD_LIMIT_EXCEEDED', message: 'Array too long.' }] },
          );
        }
        const parts = obj.map((item, idx) => serializeNode(item, depth + 1, `${path}[${idx}]`));
        return `[${parts.join(',')}]`;
      }

      const keys = Object.keys(obj);
      if (keys.length > limits.maxObjectProperties) {
        throw new ProtocolError(
          'PAYLOAD_LIMIT_EXCEEDED',
          `Object exceeds maximum property count (${limits.maxObjectProperties}).`,
          {
            issues: [{ path, code: 'PAYLOAD_LIMIT_EXCEEDED', message: 'Too many properties.' }],
          },
        );
      }

      // Sort by UTF-16 code unit order per RFC 8785 Section 3.2.3.
      keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

      const record = obj as Record<string, unknown>;
      const entries: string[] = [];
      for (const key of keys) {
        if (DANGEROUS_OBJECT_KEYS.has(key)) {
          throw new ProtocolError(
            'INVALID_PAYLOAD',
            `Forbidden property key "${key}" rejected to prevent prototype pollution.`,
            {
              issues: [
                {
                  path: path ? `${path}.${key}` : key,
                  code: 'INVALID_PAYLOAD',
                  message: `Forbidden key "${key}".`,
                },
              ],
            },
          );
        }
        const propVal = record[key];
        entries.push(
          `${JSON.stringify(key)}:${serializeNode(propVal, depth + 1, path ? `${path}.${key}` : key)}`,
        );
      }
      return `{${entries.join(',')}}`;
    } finally {
      seen.delete(obj);
    }
  }

  return serializeNode(value, 0, '$');
}
