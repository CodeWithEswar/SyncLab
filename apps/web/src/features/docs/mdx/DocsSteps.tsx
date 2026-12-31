import type { ReactNode } from 'react';
import { cn } from '@synclab/ui';

/**
 * Semantic sequential step list using pure CSS connector lines (zero custom SVGs).
 */
export function DocsSteps({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <ol
      className={cn(
        'docs-steps my-6 ml-2.5 list-none space-y-5 border-l border-[var(--border)] pl-6 [counter-reset:docs-step]',
        className,
      )}
    >
      {children}
    </ol>
  );
}

export function DocsStep({
  title,
  children,
  className,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <li
      className={cn(
        'relative pl-0 [counter-increment:docs-step] before:absolute before:-left-[2.3rem] before:top-0.5 before:grid before:size-6 before:place-items-center before:rounded-full before:border before:border-[var(--border-strong)] before:bg-[var(--card)] before:font-mono before:text-[0.6875rem] before:font-semibold before:text-[var(--foreground)] before:content-[counter(docs-step)]',
        className,
      )}
    >
      <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
      <div className="mt-1.5 space-y-2 text-sm leading-relaxed text-[var(--foreground-secondary)]">
        {children}
      </div>
    </li>
  );
}
