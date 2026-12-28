export type TextDiffOpKind = 'equal' | 'insert' | 'delete';

export interface TextDiffLine {
  readonly kind: TextDiffOpKind;
  readonly text: string;
  readonly oldLine: number | null; // 1-indexed
  readonly newLine: number | null; // 1-indexed
}

export interface TextDiffOptions {
  readonly maxLines?: number;
  readonly maxEditDistance?: number;
}

export interface TextDiffResult {
  readonly algorithm: 'myers-line-diff';
  readonly lines: readonly TextDiffLine[];
  readonly addedCount: number;
  readonly removedCount: number;
  readonly equalCount: number;
  readonly truncated: boolean;
  readonly truncationReason: string | null;
}

export const DEFAULT_TEXT_DIFF_LIMITS = {
  maxLines: 2_000,
  maxEditDistance: 1_000,
} as const;

function splitNormalizedLines(text: string): readonly string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

/**
 * Bounded Myers shortest-edit-script line diff (`O((N + M) * D)` worst case).
 * Never hangs main thread on huge documents; explicitly flags `truncated: true`
 * rather than silently dropping evidence (`INS-009`, `INS-028`).
 * Visual diff only — NOT a collaborative text CRDT or automatic merge engine.
 */
export function computeLineDiff(
  oldText: string,
  newText: string,
  options: TextDiffOptions = {},
): TextDiffResult {
  const maxLines = Math.max(1, options.maxLines ?? DEFAULT_TEXT_DIFF_LIMITS.maxLines);
  const maxEditDistance = Math.max(
    1,
    options.maxEditDistance ?? DEFAULT_TEXT_DIFF_LIMITS.maxEditDistance,
  );

  const a = splitNormalizedLines(oldText);
  const b = splitNormalizedLines(newText);

  if (a.length > maxLines || b.length > maxLines) {
    return {
      algorithm: 'myers-line-diff',
      lines: [],
      addedCount: 0,
      removedCount: 0,
      equalCount: 0,
      truncated: true,
      truncationReason: `Input exceeds maxLines bound (${a.length} / ${b.length} > ${maxLines}).`,
    };
  }

  const n = a.length;
  const m = b.length;
  const maxD = Math.min(n + m, maxEditDistance);
  const offset = maxD;
  const v = new Int32Array(2 * maxD + 1);
  const trace: Int32Array[] = [];

  let foundD = -1;
  for (let d = 0; d <= maxD; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0;
      } else {
        x = (v[offset + k - 1] ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break;
      }
    }
    if (foundD >= 0) break;
  }

  if (foundD < 0) {
    return {
      algorithm: 'myers-line-diff',
      lines: [],
      addedCount: 0,
      removedCount: 0,
      equalCount: 0,
      truncated: true,
      truncationReason: `Edit distance exceeded maxEditDistance bound (${maxEditDistance}).`,
    };
  }

  const reversed: TextDiffLine[] = [];
  let x = n;
  let y = m;

  for (let d = foundD; d > 0; d -= 1) {
    const snap = trace[d];
    if (!snap) break;
    const k = x - y;
    const goDown =
      k === -d || (k !== d && (snap[offset + k - 1] ?? 0) < (snap[offset + k + 1] ?? 0));
    const prevK = goDown ? k + 1 : k - 1;
    const prevX = snap[offset + prevK] ?? 0;
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      reversed.push({
        kind: 'equal',
        text: a[x - 1] ?? '',
        oldLine: x,
        newLine: y,
      });
      x -= 1;
      y -= 1;
    }

    if (goDown) {
      reversed.push({
        kind: 'insert',
        text: b[y - 1] ?? '',
        oldLine: null,
        newLine: y,
      });
      y -= 1;
    } else {
      reversed.push({
        kind: 'delete',
        text: a[x - 1] ?? '',
        oldLine: x,
        newLine: null,
      });
      x -= 1;
    }
  }

  while (x > 0 && y > 0) {
    reversed.push({
      kind: 'equal',
      text: a[x - 1] ?? '',
      oldLine: x,
      newLine: y,
    });
    x -= 1;
    y -= 1;
  }

  const lines = reversed.reverse();
  let addedCount = 0;
  let removedCount = 0;
  let equalCount = 0;
  for (const line of lines) {
    if (line.kind === 'insert') addedCount += 1;
    else if (line.kind === 'delete') removedCount += 1;
    else equalCount += 1;
  }

  return {
    algorithm: 'myers-line-diff',
    lines,
    addedCount,
    removedCount,
    equalCount,
    truncated: false,
    truncationReason: null,
  };
}

/**
 * Reconstructs the target text strictly from non-truncated diff hunks (used for PBT verification).
 */
export function reconstructTargetText(diff: TextDiffResult): string {
  if (diff.truncated) {
    throw new Error('Cannot reconstruct target text from a truncated diff.');
  }
  const kept: string[] = [];
  for (const line of diff.lines) {
    if (line.kind !== 'delete') {
      kept.push(line.text);
    }
  }
  return kept.join('\n');
}
