import { useMemo, useState } from 'react';
import { computeLineDiff } from '../../foundations/syntax/diff.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Badge } from '../primitives/Badge.js';
import { CopyCodeButton } from './CopyCodeButton.js';

export interface DiffBlockProps {
  readonly original: string;
  readonly modified: string;
  readonly filename?: string;
  readonly defaultView?: 'unified' | 'split';
  readonly className?: string;
}

/**
 * Accessible read-only diff viewer supporting unified & split modes, non-color +/- markers,
 * line numbers, change summary, and separate Copy Original / Copy Modified actions (CODE-012).
 */
export function DiffBlock({
  original,
  modified,
  filename = 'diff',
  defaultView = 'unified',
  className,
}: DiffBlockProps) {
  const [view, setView] = useState<'unified' | 'split'>(defaultView);
  const diff = useMemo(() => computeLineDiff(original, modified), [original, modified]);

  return (
    <div
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="convergence" size={14} className="text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {filename}
          </span>
          <Badge tone="success">+{diff.added}</Badge>
          <Badge tone="danger">−{diff.removed}</Badge>
          {diff.truncated ? <Badge tone="warning">truncated</Badge> : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div
            role="group"
            aria-label="Diff view mode"
            className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--background)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setView('unified')}
              aria-pressed={view === 'unified'}
              className={cn(
                'rounded-[2px] px-2 py-0.5 text-[0.6875rem] font-medium',
                view === 'unified'
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              Unified
            </button>
            <button
              type="button"
              onClick={() => setView('split')}
              aria-pressed={view === 'split'}
              className={cn(
                'rounded-[2px] px-2 py-0.5 text-[0.6875rem] font-medium',
                view === 'split'
                  ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              Split
            </button>
          </div>
          <CopyCodeButton value={original} label="Copy old" ariaLabel="Copy original" compact />
          <CopyCodeButton value={modified} label="Copy new" ariaLabel="Copy modified" compact />
        </div>
      </div>

      {view === 'unified' ? (
        <div className="scrollbar-premium overflow-x-auto py-2 font-mono text-[0.8125rem] leading-[1.6]">
          <div className="w-max min-w-full">
            {diff.rows.map((row, idx) => {
              const marker = row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' ';
              const bgClass =
                row.kind === 'added'
                  ? 'bg-[var(--code-added-bg)] text-[var(--code-foreground)]'
                  : row.kind === 'removed'
                    ? 'bg-[var(--code-removed-bg)] text-[var(--code-foreground)]'
                    : 'text-[var(--foreground-secondary)]';
              return (
                <div
                  key={idx}
                  data-diff-kind={row.kind}
                  className={cn('flex whitespace-pre px-3', bgClass)}
                >
                  <span
                    className="w-8 shrink-0 pr-2 text-right text-[var(--code-line-number)] tabular-nums select-none"
                    aria-hidden="true"
                  >
                    {row.oldLine ?? ''}
                  </span>
                  <span
                    className="w-8 shrink-0 pr-2 text-right text-[var(--code-line-number)] tabular-nums select-none"
                    aria-hidden="true"
                  >
                    {row.newLine ?? ''}
                  </span>
                  <span
                    className={cn(
                      'w-4 shrink-0 select-none',
                      row.kind === 'added' && 'text-[var(--success-foreground)]',
                      row.kind === 'removed' && 'text-[var(--danger-foreground)]',
                    )}
                    aria-label={row.kind}
                  >
                    {marker}
                  </span>
                  <span className="flex-1">{row.text || ' '}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid divide-y divide-[var(--code-border)] md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="scrollbar-premium min-w-0 overflow-x-auto py-2 font-mono text-xs leading-[1.6]">
            <p className="px-3 pb-1 text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
              Original
            </p>
            {diff.rows
              .filter((r) => r.kind !== 'added')
              .map((row, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'flex whitespace-pre px-3',
                    row.kind === 'removed'
                      ? 'bg-[var(--code-removed-bg)] text-[var(--code-foreground)]'
                      : 'text-[var(--foreground-secondary)]',
                  )}
                >
                  <span
                    className="w-7 shrink-0 pr-2 text-right text-[var(--code-line-number)] tabular-nums select-none"
                    aria-hidden="true"
                  >
                    {row.oldLine ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none text-[var(--danger-foreground)]">
                    {row.kind === 'removed' ? '−' : ' '}
                  </span>
                  <span>{row.text || ' '}</span>
                </div>
              ))}
          </div>
          <div className="scrollbar-premium min-w-0 overflow-x-auto py-2 font-mono text-xs leading-[1.6]">
            <p className="px-3 pb-1 text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
              Modified
            </p>
            {diff.rows
              .filter((r) => r.kind !== 'removed')
              .map((row, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'flex whitespace-pre px-3',
                    row.kind === 'added'
                      ? 'bg-[var(--code-added-bg)] text-[var(--code-foreground)]'
                      : 'text-[var(--foreground-secondary)]',
                  )}
                >
                  <span
                    className="w-7 shrink-0 pr-2 text-right text-[var(--code-line-number)] tabular-nums select-none"
                    aria-hidden="true"
                  >
                    {row.newLine ?? ''}
                  </span>
                  <span className="w-4 shrink-0 select-none text-[var(--success-foreground)]">
                    {row.kind === 'added' ? '+' : ' '}
                  </span>
                  <span>{row.text || ' '}</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
