import { FORBIDDEN_DIFF_KEYS, joinJsonPointer } from './field-path.js';

export type FieldChangeKind = 'added' | 'removed' | 'modified' | 'unchanged' | 'type_changed';

export type JsonValueKind =
  'missing' | 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object';

export interface FieldDifference {
  readonly path: string;
  readonly changeKind: FieldChangeKind;
  readonly beforePresent: boolean;
  readonly afterPresent: boolean;
  readonly beforeValue: unknown;
  readonly afterValue: unknown;
  readonly beforeType: JsonValueKind;
  readonly afterType: JsonValueKind;
}

export interface StructuralDiffOptions {
  readonly maxDepth?: number;
  readonly maxEntries?: number;
  readonly includeUnchanged?: boolean;
}

export const DEFAULT_DIFF_OPTIONS: Required<StructuralDiffOptions> = {
  maxDepth: 16,
  maxEntries: 500,
  includeUnchanged: false,
};

export function classifyJsonValue(value: unknown, present = true): JsonValueKind {
  if (!present || value === undefined) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'boolean' || t === 'number' || t === 'string' || t === 'object') return t;
  throw new Error(`Unsupported value type "${t}" in structural diff.`);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Deep structural equality safe against prototype keys and depth exhaustion.
 * Arrays are compared element-by-element in order (conservative whole-array semantics).
 */
export function deepStructuralEqual(
  a: unknown,
  b: unknown,
  maxDepth = DEFAULT_DIFF_OPTIONS.maxDepth,
): boolean {
  const stack: { x: unknown; y: unknown; depth: number }[] = [{ x: a, y: b, depth: 0 }];

  while (stack.length > 0) {
    const item = stack.pop();
    if (!item) break;
    const { x, y, depth } = item;

    if (depth > maxDepth) {
      throw new Error(`Structural comparison exceeded maxDepth (${maxDepth}).`);
    }
    if (Object.is(x, y)) continue;
    if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') {
      return false;
    }

    const xArr = Array.isArray(x);
    const yArr = Array.isArray(y);
    if (xArr !== yArr) return false;

    if (xArr && yArr) {
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) {
        stack.push({ x: x[i], y: y[i], depth: depth + 1 });
      }
      continue;
    }

    const rx = x as Record<string, unknown>;
    const ry = y as Record<string, unknown>;
    const xKeys = Object.keys(rx);
    const yKeys = Object.keys(ry);
    if (xKeys.length !== yKeys.length) return false;

    for (const k of xKeys) {
      if (FORBIDDEN_DIFF_KEYS.has(k)) {
        throw new Error(`Forbidden prototype key "${k}" rejected during comparison.`);
      }
      if (!Object.prototype.hasOwnProperty.call(ry, k)) return false;
      stack.push({ x: rx[k], y: ry[k], depth: depth + 1 });
    }
  }
  return true;
}

/**
 * Iterative, depth-bounded structural JSON diff producing canonical RFC 6901 paths.
 * Distinguishes missing properties from explicit `null` values (`CON-012`, `CON-028`).
 * Arrays use conservative whole-array replacement semantics (no unsafe index identity guessing).
 */
export function computeStructuralDiff(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
  options: StructuralDiffOptions = {},
): readonly FieldDifference[] {
  const opts = { ...DEFAULT_DIFF_OPTIONS, ...options };
  const diffs: FieldDifference[] = [];

  const stack: {
    path: string;
    left: Record<string, unknown>;
    right: Record<string, unknown>;
    depth: number;
  }[] = [{ path: '', left: before, right: after, depth: 0 }];

  while (stack.length > 0) {
    const frame = stack.pop();
    if (!frame) break;
    if (frame.depth > opts.maxDepth) {
      throw new Error(`Structural diff exceeded maxDepth (${opts.maxDepth}).`);
    }

    const allKeys = Array.from(
      new Set([...Object.keys(frame.left), ...Object.keys(frame.right)]),
    ).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

    for (const key of allKeys) {
      if (FORBIDDEN_DIFF_KEYS.has(key)) {
        throw new Error(`Forbidden prototype key "${key}" rejected in structural diff.`);
      }
      const nextPath = joinJsonPointer(frame.path, key);
      const hasLeft =
        Object.prototype.hasOwnProperty.call(frame.left, key) && frame.left[key] !== undefined;
      const hasRight =
        Object.prototype.hasOwnProperty.call(frame.right, key) && frame.right[key] !== undefined;
      const lv = hasLeft ? frame.left[key] : undefined;
      const rv = hasRight ? frame.right[key] : undefined;
      const lt = classifyJsonValue(lv, hasLeft);
      const rt = classifyJsonValue(rv, hasRight);

      if (diffs.length >= opts.maxEntries) {
        throw new Error(`Structural diff exceeded maxEntries (${opts.maxEntries}).`);
      }

      if (!hasLeft && hasRight) {
        diffs.push({
          path: nextPath,
          changeKind: 'added',
          beforePresent: false,
          afterPresent: true,
          beforeValue: undefined,
          afterValue: rv,
          beforeType: 'missing',
          afterType: rt,
        });
        continue;
      }
      if (hasLeft && !hasRight) {
        diffs.push({
          path: nextPath,
          changeKind: 'removed',
          beforePresent: true,
          afterPresent: false,
          beforeValue: lv,
          afterValue: undefined,
          beforeType: lt,
          afterType: 'missing',
        });
        continue;
      }
      if (lt !== rt) {
        diffs.push({
          path: nextPath,
          changeKind: 'type_changed',
          beforePresent: true,
          afterPresent: true,
          beforeValue: lv,
          afterValue: rv,
          beforeType: lt,
          afterType: rt,
        });
        continue;
      }
      if (isPlainObject(lv) && isPlainObject(rv)) {
        stack.push({ path: nextPath, left: lv, right: rv, depth: frame.depth + 1 });
        continue;
      }
      if (deepStructuralEqual(lv, rv, opts.maxDepth)) {
        if (opts.includeUnchanged) {
          diffs.push({
            path: nextPath,
            changeKind: 'unchanged',
            beforePresent: true,
            afterPresent: true,
            beforeValue: lv,
            afterValue: rv,
            beforeType: lt,
            afterType: rt,
          });
        }
      } else {
        diffs.push({
          path: nextPath,
          changeKind: 'modified',
          beforePresent: true,
          afterPresent: true,
          beforeValue: lv,
          afterValue: rv,
          beforeType: lt,
          afterType: rt,
        });
      }
    }
  }

  return diffs.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
