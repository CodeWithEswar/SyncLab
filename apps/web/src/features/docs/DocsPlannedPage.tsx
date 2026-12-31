import { useEffect } from 'react';
import { Link } from 'react-router';
import { Badge, Icon } from '@synclab/ui';
import {
  DOCS_VISIBILITY,
  getDocsNeighbors,
  getRelatedPublishedPages,
  type DocsInternalNavItem,
} from './docs-registry';
import { DocsPagination } from './DocsPagination';

export interface DocsPlannedPageProps {
  readonly page: DocsInternalNavItem;
}

/**
 * Reusable professional template for registered planned documentation destinations.
 * Applies `noindex` meta directive and never fabricates technical explanations.
 */
export function DocsPlannedPage({ page }: DocsPlannedPageProps) {
  const { prev, next } = getDocsNeighbors(page.path);
  const related = getRelatedPublishedPages(page, 4);

  useEffect(() => {
    if (!DOCS_VISIBILITY.noindexUnpublished) return undefined;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    const previous = meta.content;
    meta.content = 'noindex, nofollow';
    return () => {
      if (created && meta?.parentNode) {
        meta.parentNode.removeChild(meta);
      } else if (meta) {
        meta.content = previous;
      }
    };
  }, [page.id]);

  return (
    <article className="docs-article space-y-8">
      <header className="space-y-3 border-b border-[var(--border)] pb-5">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-xs whitespace-nowrap text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link to="/docs" className="shrink-0 hover:text-[var(--foreground)]">
            Docs
          </Link>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span className="shrink-0">{page.category}</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            {page.title}
          </span>
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
            {page.title}
          </h1>
          <Badge tone="neutral" size="sm">
            Planned
          </Badge>
        </div>

        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          {page.description}
        </p>
      </header>

      <section className="space-y-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)]">
            <Icon name="clock" size={16} />
          </span>
          <div className="min-w-0 space-y-1.5">
            <p className="text-sm font-semibold text-[var(--foreground)]">
              Documentation in progress · {page.phase}
            </p>
            <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
              This documentation page is planned and will be published after its technical content
              has been implemented and verified.
            </p>
            <p className="text-xs text-[var(--foreground-subtle)]">
              Feature status:{' '}
              <span className="font-mono font-medium text-[var(--foreground-secondary)]">
                {page.featureStatus}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Link
            to="/docs"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-button)] border border-[var(--border-strong)] bg-[var(--card)] px-3.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--interactive-outline)] hover:text-[var(--interactive-foreground)]"
          >
            <Icon name="arrowLeft" size={13} />
            Back to Introduction
          </Link>
        </div>
      </section>

      {related.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-bold tracking-[-0.015em] text-[var(--foreground)]">
            Related published documentation
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {related.map((item) => (
              <Link
                key={item.id}
                to={item.path}
                className="group flex flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-4 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center justify-between gap-2 text-sm font-semibold text-[var(--foreground)]">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Icon
                      name={item.icon}
                      size={15}
                      className="text-[var(--foreground-muted)] group-hover:text-[var(--interactive-foreground)]"
                    />
                    <span className="truncate">{item.title}</span>
                  </span>
                  <Icon name="arrowRight" size={14} className="text-[var(--foreground-muted)]" />
                </span>
                <span className="line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                  {item.description}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
