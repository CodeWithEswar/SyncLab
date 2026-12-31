import type { ReactNode } from 'react';
import { cn } from '@synclab/ui';
import './docs-typography.css';

export interface DocsContentProps {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

/**
 * Scoped prose wrapper ensuring every documentation article inherits consistent
 * typography, spacing, lists, tables, and media handling without leaking styles.
 */
export function DocsContent({ children, className }: DocsContentProps) {
  return <div className={cn('docs-prose', className)}>{children}</div>;
}
