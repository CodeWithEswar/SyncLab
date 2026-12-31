import type { ReactNode } from 'react';
import { cn } from '../../utils/cn.js';

/**
 * Standardized inline code element across documentation and application views (CODE-002, CODE-006).
 * Wraps long identifiers safely without forcing card or viewport horizontal overflow.
 */
export function InlineCode({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <code
      data-ui-code="dark"
      className={cn(
        'rounded-[var(--radius-inline-code)] border border-[var(--code-border)] bg-[var(--code-background)] px-1.5 py-0.5 font-mono text-[0.75rem] break-words text-[var(--code-foreground)]',
        className,
      )}
    >
      {children}
    </code>
  );
}
