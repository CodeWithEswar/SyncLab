export const FORBIDDEN_DIFF_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Escapes a single RFC 6901 JSON Pointer token (`~` -> `~0`, `/` -> `~1`).
 */
export function escapeJsonPointerToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function unescapeJsonPointerToken(token: string): string {
  return token.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function joinJsonPointer(parent: string, token: string): string {
  if (FORBIDDEN_DIFF_KEYS.has(token)) {
    throw new Error(`Forbidden property key "${token}" rejected in JSON Pointer path.`);
  }
  const escaped = escapeJsonPointerToken(token);
  return parent === '' ? `/${escaped}` : `${parent}/${escaped}`;
}

export function parseJsonPointer(pointer: string): readonly string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) {
    throw new Error(`Invalid JSON Pointer "${pointer}": must be empty or start with "/".`);
  }
  return pointer
    .slice(1)
    .split('/')
    .map((segment) => {
      const decoded = unescapeJsonPointerToken(segment);
      if (FORBIDDEN_DIFF_KEYS.has(decoded)) {
        throw new Error(`Forbidden segment "${decoded}" rejected in JSON Pointer path.`);
      }
      return decoded;
    });
}

/**
 * Returns true if two RFC 6901 JSON Pointers are identical OR one is an ancestor of the other
 * (e.g. `/address` and `/address/city` -> structural overlap).
 */
export function pathsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  if (a === '' || b === '') return true;
  return a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}
