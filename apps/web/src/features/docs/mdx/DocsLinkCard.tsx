import { Link } from 'react-router';
import { Icon, cn, type SyncLabIconName } from '@synclab/ui';
import { isExternalHref, isSafeHref } from './docs-utils';

export interface DocsLinkCardProps {
  readonly title: string;
  readonly description?: string | undefined;
  readonly href: string;
  readonly icon?: SyncLabIconName | undefined;
  readonly className?: string | undefined;
}

/**
 * Compact documentation navigation card supporting internal routes and safe external links.
 */
export function DocsLinkCard({
  title,
  description,
  href,
  icon = 'book',
  className,
}: DocsLinkCardProps) {
  const safe = isSafeHref(href);
  const external = isExternalHref(href);
  const classes = cn(
    'group flex flex-col gap-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-4 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
    className,
  );

  const inner = (
    <>
      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-[var(--foreground)]">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Icon
            name={icon}
            size={15}
            className="text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--interactive-foreground)]"
          />
          <span className="truncate">{title}</span>
        </span>
        <Icon
          name={external ? 'externalLink' : 'arrowRight'}
          size={14}
          className="text-[var(--foreground-muted)] motion-safe:transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--foreground)]"
        />
      </span>
      {description ? (
        <span className="text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
          {description}
        </span>
      ) : null}
    </>
  );

  if (!safe) {
    return (
      <div className={classes} aria-disabled="true">
        {inner}
      </div>
    );
  }

  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes}>
        {inner}
      </a>
    );
  }

  return (
    <Link to={href} className={classes}>
      {inner}
    </Link>
  );
}
