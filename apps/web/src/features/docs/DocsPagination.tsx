import { Link } from 'react-router';
import { Icon } from '@synclab/ui';
import type { DocsArticle } from './docs-registry';

export interface DocsPaginationProps {
  readonly prev: Pick<DocsArticle, 'path' | 'title' | 'category'> | null;
  readonly next: Pick<DocsArticle, 'path' | 'title' | 'category'> | null;
}

/**
 * Reusable Previous / Next article navigation footer with directional affordances.
 */
export function DocsPagination({ prev, next }: DocsPaginationProps) {
  if (!prev && !next) return null;

  return (
    <nav
      aria-label="Article pagination"
      className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-6 sm:grid-cols-2"
    >
      {prev ? (
        <Link
          to={prev.path}
          className="group flex min-w-0 items-center gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] transition-colors group-hover:border-[var(--border-strong)] group-hover:text-[var(--foreground)]">
            <Icon
              name="arrowLeft"
              size={15}
              className="motion-safe:transition-transform motion-safe:duration-150 group-hover:-translate-x-0.5"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
              <span>Previous</span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                ·
              </span>
              <span className="truncate">{prev.category}</span>
            </span>
            <span className="mt-0.5 block truncate text-sm font-semibold text-[var(--foreground)]">
              {prev.title}
            </span>
          </span>
        </Link>
      ) : (
        <div className="hidden sm:block" aria-hidden="true" />
      )}

      {next ? (
        <Link
          to={next.path}
          className="group flex min-w-0 items-center justify-end gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] px-4 py-3.5 text-right transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-end gap-1.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
              <span className="truncate">{next.category}</span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                ·
              </span>
              <span>Next</span>
            </span>
            <span className="mt-0.5 block truncate text-sm font-semibold text-[var(--foreground)]">
              {next.title}
            </span>
          </span>
          <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] transition-colors group-hover:border-[var(--border-strong)] group-hover:text-[var(--foreground)]">
            <Icon
              name="arrowRight"
              size={15}
              className="motion-safe:transition-transform motion-safe:duration-150 group-hover:translate-x-0.5"
            />
          </span>
        </Link>
      ) : null}
    </nav>
  );
}
