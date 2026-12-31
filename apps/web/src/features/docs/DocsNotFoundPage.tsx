import { Link, useLocation } from 'react-router';
import { Icon } from '@synclab/ui';

/**
 * Dedicated not-found view for invalid `/docs/*` URLs (never redirects blindly to Introduction).
 */
export function DocsNotFoundPage() {
  const { pathname } = useLocation();

  return (
    <article className="docs-article space-y-6">
      <header className="space-y-3 border-b border-[var(--border)] pb-5">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-nowrap items-center gap-1.5 text-xs whitespace-nowrap text-[var(--foreground-muted)]"
        >
          <Link to="/docs" className="hover:text-[var(--foreground)]">
            Docs
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-medium text-[var(--foreground)]">
            Not found
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Documentation page not found
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-[var(--foreground-muted)]">
          No registered documentation route matches{' '}
          <code className="rounded-[var(--radius-inline-code)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-xs text-[var(--foreground)]">
            {pathname}
          </code>
          .
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        <Link
          to="/docs"
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-button)] bg-[var(--primary)] px-4 text-xs font-semibold text-[var(--primary-foreground)] transition-colors hover:bg-[var(--primary-hover)]"
        >
          <Icon name="arrowLeft" size={14} />
          Back to Introduction
        </Link>
        <Link
          to="/docs/getting-started/quickstart"
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-button)] border border-[var(--border-strong)] px-4 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
        >
          Quickstart
        </Link>
      </div>
    </article>
  );
}
