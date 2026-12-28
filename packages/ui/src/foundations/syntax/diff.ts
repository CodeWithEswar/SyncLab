export type DiffLineKind = 'context' | 'added' | 'removed';

export interface DiffLineRow {
  readonly kind: DiffLineKind;
  readonly text: string;
  readonly oldLine: number | null;
  readonly newLine: number | null;
}

export interface DiffComputation {
  readonly rows: readonly DiffLineRow[];
  readonly added: number;
  readonly removed: number;
  readonly truncated: boolean;
}

const MAX_DIFF_LINES = 600;

/**
 * Bounded line-level LCS diff generator supporting unified & split viewers (CODE-012, CODE-017).
 * Falls back cleanly if either side exceeds MAX_DIFF_LINES to protect main-thread responsiveness.
 */
export function computeLineDiff(original: string, modified: string): DiffComputation {
  const oldLines = original.split(/\r?\n/);
  const newLines = modified.split(/\r?\n/);

  if (oldLines.length > MAX_DIFF_LINES || newLines.length > MAX_DIFF_LINES) {
    const rows: DiffLineRow[] = [
      ...oldLines.slice(0, MAX_DIFF_LINES).map((text, idx) => ({
        kind: 'removed' as const,
        text,
        oldLine: idx + 1,
        newLine: null,
      })),
      ...newLines.slice(0, MAX_DIFF_LINES).map((text, idx) => ({
        kind: 'added' as const,
        text,
        oldLine: null,
        newLine: idx + 1,
      })),
    ];
    return {
      rows,
      added: Math.min(newLines.length, MAX_DIFF_LINES),
      removed: Math.min(oldLines.length, MAX_DIFF_LINES),
      truncated: true,
    };
  }

  const m = oldLines.length;
  const n = newLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    if (!row || !nextRow) continue;
    for (let j = n - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
      }
    }
  }

  const rows: DiffLineRow[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < m || j < n) {
    if (i < m && j < n && oldLines[i] === newLines[j]) {
      rows.push({ kind: 'context', text: oldLines[i] ?? '', oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (i < m && (j >= n || (dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0))) {
      rows.push({ kind: 'removed', text: oldLines[i] ?? '', oldLine: i + 1, newLine: null });
      removed += 1;
      i += 1;
    } else if (j < n) {
      rows.push({ kind: 'added', text: newLines[j] ?? '', oldLine: null, newLine: j + 1 });
      added += 1;
      j += 1;
    }
  }

  return { rows, added, removed, truncated: false };
}
